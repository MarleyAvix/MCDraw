// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { detectDocumentType, documentTypes, getDocumentType } from '../documentType'
import { useDocumentStore } from '../documentStore'
import { registerDocuments } from '../../documents'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  registerDocuments()
})

describe('registre des types de document', () => {
  it('enregistre le MCD en premier (type ouvert par défaut) puis le sitemap, la carte mentale, l’API REST et le diagramme de séquence', () => {
    expect(documentTypes().map((t) => t.id)).toEqual(['mcd', 'sitemap', 'mindmap', 'api', 'sequence', 'state', 'classes', 'architecture'])
    expect(getDocumentType('inconnu')).toBeUndefined()
  })

  it('chaque type est cohérent : vues, identifiants uniques, une vue éditable', () => {
    for (const t of documentTypes()) {
      expect(t.views.length).toBeGreaterThan(0)
      expect(t.views.some((v) => v.editable)).toBe(true)
      for (const list of [t.views, t.panels, t.modals, t.actions, t.headerActions]) {
        const ids = list.map((x) => x.id)
        expect(new Set(ids).size).toBe(ids.length)
      }
      const flows = t.views.map((v) => v.flowId)
      expect(new Set(flows).size).toBe(flows.length)
      for (const a of t.actions) for (const v of a.views ?? []) expect(t.views.map((x) => x.id)).toContain(v)
      for (const ex of t.examples) expect(t.exampleGroups.map((g) => g.category)).toContain(ex.category)
    }
  })

  it('le nom des types ne se confond pas avec celui des vues (onglets accessibles distincts)', () => {
    const types = documentTypes()
    const views = types.flatMap((t) => t.views.map((v) => v.label.toLowerCase()))
    for (const t of types) expect(views).not.toContain(t.label.toLowerCase())
  })

  it.each([
    ['mcd', 'mcd', { entities: [], relations: [], links: [] }],
    ['sitemap', 'tree', { pages: [] }],
    ['mindmap', 'map', { nodes: [] }],
    ['api', 'routes', { info: {}, resources: [], endpoints: [] }],
    ['sequence', 'diagram', { participants: [], items: [] }],
    ['state', 'diagram', { states: [], transitions: [] }],
    ['classes', 'diagram', { classes: [], relations: [] }],
    ['architecture', 'diagram', { zones: [], nodes: [], links: [] }],
  ])('%s : l’API de document est complète', async (id, viewId, empty) => {
    const doc = getDocumentType(id)!.useDocument()
    expect(doc.view.value).toBe(viewId)
    expect(doc.searchIndex(viewId).length).toBeGreaterThan(0) // un exemple est chargé au premier lancement
    doc.reset()
    await nextTick() // l'historique enregistre au tick suivant
    expect(doc.schema.value).toEqual(empty)
    expect(() => doc.importRaw('pas un schéma')).toThrow()
    doc.selectAll()
    expect(doc.selection.value).toEqual([])
    expect(doc.searchIndex(viewId)).toEqual([])
    doc.undo()
    expect(doc.schema.value).not.toEqual(empty) // l'historique est branché
    doc.redo()
    expect(doc.schema.value).toEqual(empty)
  })
})

describe('détection du type d’un fichier importé', () => {
  const mcd = { entities: [], relations: [], links: [] }
  const plan = { pages: [] }
  const carte = { nodes: [] }
  const rest = { info: {}, resources: [], endpoints: [] }
  const seq = { participants: [], items: [] }
  const etats = { states: [], transitions: [] }
  const classes = { classes: [], relations: [] }
  const arch = { zones: [], nodes: [], links: [] }

  it('chaque type reconnaît ses données et pas celles des autres', () => {
    expect(getDocumentType('mcd')!.accepts(mcd)).toBe(true)
    expect(getDocumentType('mcd')!.accepts(plan)).toBe(false)
    expect(getDocumentType('sitemap')!.accepts(plan)).toBe(true)
    expect(getDocumentType('sitemap')!.accepts(mcd)).toBe(false)
    expect(getDocumentType('mindmap')!.accepts(carte)).toBe(true)
    for (const other of [mcd, plan, rest]) expect(getDocumentType('mindmap')!.accepts(other)).toBe(false)
    for (const id of ['mcd', 'sitemap']) expect(getDocumentType(id)!.accepts(carte)).toBe(false)
    expect(getDocumentType('api')!.accepts(rest)).toBe(true)
    for (const other of [mcd, plan, carte]) expect(getDocumentType('api')!.accepts(other)).toBe(false)
    for (const id of ['mcd', 'sitemap', 'mindmap']) expect(getDocumentType(id)!.accepts(rest)).toBe(false)
    expect(getDocumentType('sequence')!.accepts(seq)).toBe(true)
    for (const other of [mcd, plan, carte, rest]) expect(getDocumentType('sequence')!.accepts(other)).toBe(false)
    for (const id of ['mcd', 'sitemap', 'mindmap', 'api']) expect(getDocumentType(id)!.accepts(seq)).toBe(false)
    expect(getDocumentType('state')!.accepts(etats)).toBe(true)
    for (const other of [mcd, plan, carte, rest, seq, classes]) expect(getDocumentType('state')!.accepts(other)).toBe(false)
    for (const id of ['mcd', 'sitemap', 'mindmap', 'api', 'sequence', 'classes']) expect(getDocumentType(id)!.accepts(etats)).toBe(false)
    expect(getDocumentType('classes')!.accepts(classes)).toBe(true)
    for (const other of [mcd, plan, carte, rest, seq, etats, arch]) expect(getDocumentType('classes')!.accepts(other)).toBe(false)
    for (const id of ['mcd', 'sitemap', 'mindmap', 'api', 'sequence', 'state', 'architecture']) expect(getDocumentType(id)!.accepts(classes)).toBe(false)
    expect(getDocumentType('architecture')!.accepts(arch)).toBe(true)
    for (const other of [mcd, plan, carte, rest, seq, etats, classes]) expect(getDocumentType('architecture')!.accepts(other)).toBe(false)
    for (const id of ['mcd', 'sitemap', 'mindmap', 'api', 'sequence', 'state', 'classes']) expect(getDocumentType(id)!.accepts(arch)).toBe(false)
  })

  it('refuse ce qui n’a pas la forme d’un objet', () => {
    for (const bad of [null, undefined, 'texte', 42, [], { pages: 'non' }, { nodes: 'non' }, { endpoints: 'non' }, { participants: 'non', items: [] }, { states: 'non', transitions: [] }]) {
      for (const t of documentTypes()) expect(t.accepts(bad)).toBe(false)
    }
  })

  it('detectDocumentType trouve le bon type, ou aucun', () => {
    expect(detectDocumentType(plan, 'mcd')?.id).toBe('sitemap')
    expect(detectDocumentType(mcd, 'sitemap')?.id).toBe('mcd')
    expect(detectDocumentType(carte, 'mcd')?.id).toBe('mindmap')
    expect(detectDocumentType(rest, 'mcd')?.id).toBe('api')
    expect(detectDocumentType(seq, 'mcd')?.id).toBe('sequence')
    expect(detectDocumentType(etats, 'mcd')?.id).toBe('state')
    expect(detectDocumentType(classes, 'mcd')?.id).toBe('classes')
    expect(detectDocumentType(arch, 'mcd')?.id).toBe('architecture')
    expect(detectDocumentType({ autre: 1 })).toBeUndefined()
  })
})

describe('documentStore', () => {
  it('ouvre le premier type par défaut et ignore un identifiant inconnu', () => {
    const s = useDocumentStore()
    expect(s.activeId).toBe('mcd')
    s.select('inconnu')
    expect(s.activeId).toBe('mcd')
    expect(s.active?.id).toBe('mcd')
  })

  it('retombe sur le premier type si la valeur mémorisée est périmée', () => {
    localStorage.setItem('mcdraw:document-type', 'disparu')
    setActivePinia(createPinia())
    expect(useDocumentStore().activeId).toBe('mcd')
  })
})
