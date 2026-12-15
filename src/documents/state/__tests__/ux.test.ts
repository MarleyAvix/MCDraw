// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { layoutState } from '../layout'
import { PSEUDO, sanitizeState } from '../model'
import { useStateStore } from '../stateStore'
import { mergeState, parseStateText } from '../text'

let seq = 0
const mkId = () => `t-${++seq}`

beforeEach(() => {
  seq = 0
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('diagramme d’états : flèches droites, déplacement des nœuds et état de départ', () => {
  it('active et désactive les flèches droites dans le modèle et le layout', () => {
    const store = useStateStore()
    store.load(parseStateText('[*] --> A\nA --> B : go', mkId).doc)

    expect(store.doc.edgeStyle).toBeUndefined()
    store.toggleEdgeStyle()
    expect(store.doc.edgeStyle).toBe('straight')

    const straightLayout = layoutState(store.doc)
    expect(straightLayout.edges.every((e) => !e.d.includes(' C'))).toBe(true)
    for (const edge of straightLayout.edges) {
      const pts = [...edge.d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }))
      for (let i = 1; i < pts.length; i++) {
        const isOrtho = Math.abs(pts[i].x - pts[i - 1].x) < 0.01 || Math.abs(pts[i].y - pts[i - 1].y) < 0.01
        expect(isOrtho).toBe(true)
      }
    }

    const sanitized = sanitizeState(JSON.parse(JSON.stringify(store.doc)), () => 'x')
    expect(sanitized.edgeStyle).toBe('straight')

    store.toggleEdgeStyle()
    expect(store.doc.edgeStyle).toBeUndefined()
  })

  it('déplace les nœuds (états et point de départ), conserve les décalages et réinitialise', () => {
    const store = useStateStore()
    store.load(parseStateText('[*] --> A\nA --> B : go', mkId).doc)

    const beforeA = store.layout.states.find((s) => s.name === 'A')!
    const beforeStart = store.layout.pseudos.find((p) => p.type === 'start')!
    expect(store.hasCustomOffsets).toBe(false)

    store.moveNodeOffset('s:A', 60, 25)
    store.moveNodeOffset('start:', 20, 10)
    expect(store.hasCustomOffsets).toBe(true)

    const afterA = store.layout.states.find((s) => s.name === 'A')!
    const afterStart = store.layout.pseudos.find((p) => p.type === 'start')!
    expect(afterA.x).toBe(beforeA.x + 60)
    expect(afterA.y).toBe(beforeA.y + 25)
    expect(afterStart.x).toBe(beforeStart.x + 20)

    // mergeState conserve les décalages et edgeStyle
    store.toggleEdgeStyle()
    const merged = mergeState(store.doc, parseStateText('[*] --> A\nA --> B : go\nB --> C : next', mkId).doc)
    expect(merged.edgeStyle).toBe('straight')
    expect(merged.states.find((s) => s.name === 'A')?.dx).toBe(60)
    expect(merged.pseudoOffsets?.['start:']).toEqual({ dx: 20, dy: 10 })

    store.resetLayoutOffsets()
    expect(store.hasCustomOffsets).toBe(false)
    expect(store.layout.states.find((s) => s.name === 'A')!.x).toBe(beforeA.x)
  })

  it('permet de définir ou retirer un état comme état de départ', () => {
    const store = useStateStore()
    store.load(parseStateText('state A\nstate B\nA --> B', mkId).doc)
    expect(store.doc.transitions.some((t) => t.from === PSEUDO)).toBe(false)

    store.setState('A', { name: 'A', kind: 'state', isInitial: true })
    expect(store.doc.transitions.some((t) => t.from === PSEUDO && t.to === 'A')).toBe(true)

    store.setState('A', { name: 'A', kind: 'state', isInitial: false })
    expect(store.doc.transitions.some((t) => t.from === PSEUDO && t.to === 'A')).toBe(false)
  })
})
