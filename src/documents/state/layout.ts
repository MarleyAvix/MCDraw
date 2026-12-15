/**
 * Mise en page d'un diagramme d'états : chaque conteneur (la racine, puis chaque état composite) est disposé à part par
 * dagre, de l'intérieur vers l'extérieur ; un composite entre ensuite dans son parent comme une boîte de taille fixe.
 * Pur et déterministe (la largeur du texte est estimée au nombre de caractères) : le composant n'a plus qu'à dessiner.
 */
import dagre from '@dagrejs/dagre'
import { PSEUDO, isComposite, stateLabel, transitionLabel, type Container, type Direction, type StateDocument, type StateKind, type StateNode, type Transition } from './model'

export const CHAR_W = 6.6
const NAME_W = 7.4
export const LINE_H = 15
const PAD = 16
const MARGIN = 28
const START_D = 18
const END_D = 24
const CHOICE_D = 30
const BAR = [84, 8] as const
const TITLE_H = 36

const wrap = (text: string, max: number): string[] => {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (line && (line + ' ' + word).length > max) {
        out.push(line)
        line = word
      } else line = line ? `${line} ${word}` : word
    }
    out.push(line)
  }
  return out
}

export interface Pt {
  x: number
  y: number
}

/** Un état dessiné : coordonnées absolues dans le diagramme. */
export interface LState {
  /** Identifiant de sélection : `s:` + nom. */
  id: string
  name: string
  kind: StateKind
  composite: boolean
  /** Profondeur d'imbrication (0 = racine). */
  depth: number
  x: number
  y: number
  w: number
  h: number
  /** Lignes du nom (le libellé, coupé s'il est long). */
  title: string[]
  /** Hauteur de l'en-tête (nom) ; l'intérieur d'un composite ou les actions commencent juste dessous. */
  headerH: number
  actions: string[]
  note: string[]
}
export interface LPseudo {
  id: string
  type: 'start' | 'end'
  /** Nom du composite qui contient ce point ; vide à la racine. */
  owner: string
  x: number
  y: number
  w: number
  h: number
}
export interface LEdge {
  id: string
  from: string
  to: string
  /** Tracé lissé et pointe de flèche (points d'un polygone). */
  d: string
  head: string
  lines: string[]
  /** Centre et taille de l'étiquette. */
  lx: number
  ly: number
  lw: number
  lh: number
  self: boolean
}
export interface Layout {
  states: LState[]
  pseudos: LPseudo[]
  edges: LEdge[]
  title?: string
  titleY: number
  width: number
  height: number
}

// --- Dimensions d'un état ----------------------------------------------------------

interface Local {
  w: number
  h: number
  /** Hauteur du bloc du nom. */
  headerH: number
  /** Où commence l'intérieur d'un composite : sous le nom, les actions et la note. */
  innerTop: number
  title: string[]
  actions: string[]
  note: string[]
  inner?: Inner
}

function measure(s: StateNode, dir: Direction): Local {
  if (s.kind === 'choice') return { w: CHOICE_D, h: CHOICE_D, headerH: 0, innerTop: 0, title: [], actions: [], note: [] }
  if (s.kind === 'fork' || s.kind === 'join') return { w: dir === 'LR' ? BAR[1] : BAR[0], h: dir === 'LR' ? BAR[0] : BAR[1], headerH: 0, innerTop: 0, title: [], actions: [], note: [] }
  const title = wrap(stateLabel(s), 26)
  const actions = (s.actions ?? []).flatMap((a) => wrap(a, 34))
  const note = s.note ? wrap(s.note, 34) : []
  const headerH = title.length * LINE_H + 16
  const textW = Math.max(...title.map((l) => l.length * NAME_W + 30), ...actions.map((l) => l.length * CHAR_W + 22), ...note.map((l) => l.length * CHAR_W + 22), 96)
  const actionsH = actions.length ? actions.length * LINE_H + 10 : 0
  const noteH = note.length ? note.length * LINE_H + 10 : 0
  if (!isComposite(s)) return { w: textW, h: headerH + actionsH + noteH, headerH, innerTop: headerH + actionsH + noteH, title, actions, note }
  const inner = layoutContainer(s, dir)
  const body = inner.nodes.length || inner.pseudos.length ? inner : undefined
  const innerW = body ? body.w : 90
  const innerH = body ? body.h : 30
  return { w: Math.max(textW, innerW + 2 * PAD), h: headerH + actionsH + noteH + innerH + 2 * PAD, headerH, innerTop: headerH + actionsH + noteH, title, actions, note, inner: body }
}

// --- Conteneur ---------------------------------------------------------------------

interface CNode {
  state: StateNode
  local: Local
  x: number
  y: number
}
interface CPseudo {
  type: 'start' | 'end'
  x: number
  y: number
  w: number
  h: number
}
interface CEdge {
  t: Transition
  points: Pt[]
  lines: string[]
  lx: number
  ly: number
  lw: number
  lh: number
  self: boolean
}
interface Inner {
  w: number
  h: number
  nodes: CNode[]
  pseudos: CPseudo[]
  edges: CEdge[]
}

const START = '\u0000start'
const END = '\u0000end'

/** Dispose les enfants d'un conteneur ; les coordonnées sont relatives au coin haut-gauche de son contenu. */
function layoutContainer(c: Container, dir: Direction): Inner {
  const nodes: CNode[] = c.states.map((state) => ({ state, local: measure(state, dir), x: 0, y: 0 }))
  const g = new dagre.graphlib.Graph({ multigraph: true })
  g.setGraph({ rankdir: dir, nodesep: 46, ranksep: 58, edgesep: 24, marginx: 0, marginy: 0 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const n of nodes) g.setNode(n.state.name, { width: n.local.w, height: n.local.h })
  const usesStart = c.transitions.some((t) => t.from === PSEUDO)
  const usesEnd = c.transitions.some((t) => t.to === PSEUDO)
  if (usesStart) g.setNode(START, { width: START_D, height: START_D })
  if (usesEnd) g.setNode(END, { width: END_D, height: END_D })

  const edges: CEdge[] = c.transitions.map((t) => {
    const lines = wrap(transitionLabel(t), 26)
    const lw = lines.some(Boolean) ? Math.max(...lines.map((l) => l.length)) * CHAR_W + 12 : 0
    const lh = lines.some(Boolean) ? lines.length * LINE_H + 4 : 0
    g.setEdge(t.from === PSEUDO ? START : t.from, t.to === PSEUDO ? END : t.to, { width: lw, height: lh, labelpos: 'c' }, t.id)
    return { t, points: [], lines: lines.some(Boolean) ? lines : [], lx: 0, ly: 0, lw, lh, self: t.from === t.to }
  })
  dagre.layout(g)

  for (const n of nodes) {
    const p = g.node(n.state.name)
    n.x = p.x - n.local.w / 2
    n.y = p.y - n.local.h / 2
  }
  const pseudos: CPseudo[] = []
  if (usesStart) {
    const p = g.node(START)
    pseudos.push({ type: 'start', x: p.x - START_D / 2, y: p.y - START_D / 2, w: START_D, h: START_D })
  }
  if (usesEnd) {
    const p = g.node(END)
    pseudos.push({ type: 'end', x: p.x - END_D / 2, y: p.y - END_D / 2, w: END_D, h: END_D })
  }
  for (const e of edges) {
    const ge = g.edge(e.t.from === PSEUDO ? START : e.t.from, e.t.to === PSEUDO ? END : e.t.to, e.t.id) as { points?: Pt[]; x?: number; y?: number }
    e.points = (ge.points ?? []).map((p) => ({ x: p.x, y: p.y }))
    e.lx = ge.x ?? 0
    e.ly = ge.y ?? 0
  }
  return normalize({ w: 0, h: 0, nodes, pseudos, edges })
}

/** Cadre de la fenêtre : tout ce qui est dessiné (boîtes, tracés, étiquettes), recalé sur l'origine. */
function normalize(inner: Inner): Inner {
  const xs: number[] = []
  const ys: number[] = []
  const box = (x: number, y: number, w: number, h: number) => (xs.push(x, x + w), ys.push(y, y + h))
  for (const n of inner.nodes) box(n.x, n.y, n.local.w, n.local.h)
  for (const p of inner.pseudos) box(p.x, p.y, p.w, p.h)
  for (const e of inner.edges) {
    if (e.self) {
      const n = inner.nodes.find((q) => q.state.name === e.t.from)
      if (n) box(n.x + n.local.w, n.y, 40 + e.lw, n.local.h)
    } else for (const p of e.points) box(p.x, p.y, 0, 0)
    if (e.lw) box(e.lx - e.lw / 2, e.ly - e.lh / 2, e.lw, e.lh)
  }
  const dx = xs.length ? -Math.min(...xs) : 0
  const dy = ys.length ? -Math.min(...ys) : 0
  for (const n of inner.nodes) ((n.x += dx), (n.y += dy))
  for (const p of inner.pseudos) ((p.x += dx), (p.y += dy))
  for (const e of inner.edges) {
    e.points = e.points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
    e.lx += dx
    e.ly += dy
  }
  return { ...inner, w: xs.length ? Math.max(...xs) + dx : 0, h: ys.length ? Math.max(...ys) + dy : 0 }
}

// --- Tracé des transitions ---------------------------------------------------------

/** Courbe lisse (Catmull-Rom → Bézier) qui passe par tous les points. */
function smooth(pts: Pt[]): string {
  if (pts.length < 2) return ''
  if (pts.length === 2) return `M${pts[0].x},${pts[0].y} L${pts[1].x},${pts[1].y}`
  let d = `M${pts[0].x},${pts[0].y}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[i + 2] ?? p2
    d += ` C${p1.x + (p2.x - p0.x) / 6},${p1.y + (p2.y - p0.y) / 6} ${p2.x - (p3.x - p1.x) / 6},${p2.y - (p3.y - p1.y) / 6} ${p2.x},${p2.y}`
  }
  return d
}

/** Ligne droite (ou brisée) passant par tous les points. */
function straight(pts: Pt[]): string {
  if (pts.length < 2) return ''
  return `M${pts[0].x},${pts[0].y}` + pts.slice(1).map((p) => ` L${p.x},${p.y}`).join('')
}

/** Chemin orthogonal (angles droits à 90°) entre deux boîtes, avec séparation des arêtes parallèles. */
function orthogonalPoints(
  fromBox: { x: number; y: number; w: number; h: number },
  toBox: { x: number; y: number; w: number; h: number },
  offset: number,
): { points: Pt[]; lx: number; ly: number } {
  const c1 = { x: fromBox.x + fromBox.w / 2, y: fromBox.y + fromBox.h / 2 }
  const c2 = { x: toBox.x + toBox.w / 2, y: toBox.y + toBox.h / 2 }
  const dx = c2.x - c1.x
  const dy = c2.y - c1.y
  const clamp = (v: number, half: number) => Math.max(-(half - 8), Math.min(half - 8, v))

  if (Math.abs(dy) >= Math.abs(dx)) {
    const down = dy >= 0
    const y1 = down ? fromBox.y + fromBox.h : fromBox.y
    const y2 = down ? toBox.y : toBox.y + toBox.h
    const x1 = c1.x + clamp(offset, fromBox.w / 2)
    const x2 = c2.x + clamp(offset, toBox.w / 2)
    if (Math.abs(x1 - x2) < 1) {
      return { points: [{ x: x1, y: y1 }, { x: x2, y: y2 }], lx: x1, ly: (y1 + y2) / 2 }
    }
    const midY = (y1 + y2) / 2 + offset * 0.6
    return {
      points: [{ x: x1, y: y1 }, { x: x1, y: midY }, { x: x2, y: midY }, { x: x2, y: y2 }],
      lx: (x1 + x2) / 2,
      ly: midY,
    }
  }

  const right = dx >= 0
  const x1 = right ? fromBox.x + fromBox.w : fromBox.x
  const x2 = right ? toBox.x : toBox.x + toBox.w
  const y1 = c1.y + clamp(offset, fromBox.h / 2)
  const y2 = c2.y + clamp(offset, toBox.h / 2)
  if (Math.abs(y1 - y2) < 1) {
    return { points: [{ x: x1, y: y1 }, { x: x2, y: y2 }], lx: (x1 + x2) / 2, ly: y1 }
  }
  const midX = (x1 + x2) / 2 + offset * 0.6
  return {
    points: [{ x: x1, y: y1 }, { x: midX, y: y1 }, { x: midX, y: y2 }, { x: x2, y: y2 }],
    lx: midX,
    ly: (y1 + y2) / 2,
  }
}

/** Point d'intersection entre le rayon partant du centre de `box` vers `toward` et le bord de `box`. */
function boxBorderPoint(box: { x: number; y: number; w: number; h: number }, toward: Pt): Pt {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const dx = toward.x - cx
  const dy = toward.y - cy
  if (!dx && !dy) return { x: cx, y: cy }
  const sx = dx ? (box.w / 2) / Math.abs(dx) : Infinity
  const sy = dy ? (box.h / 2) / Math.abs(dy) : Infinity
  const t = Math.min(sx, sy)
  return { x: cx + dx * t, y: cy + dy * t }
}

/** Pointe de flèche posée au bout du dernier segment. */
function arrowHead(pts: Pt[]): string {
  const b = pts[pts.length - 1]
  let a = pts[pts.length - 2] ?? b
  // Un dernier segment minuscule donne une direction instable : on remonte au point précédent.
  for (let i = pts.length - 2; i >= 0 && Math.hypot(b.x - pts[i].x, b.y - pts[i].y) < 6; i--) a = pts[i - 1] ?? pts[i]
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const ux = (b.x - a.x) / len
  const uy = (b.y - a.y) / len
  const bx = b.x - ux * 10
  const by = b.y - uy * 10
  return `${b.x},${b.y} ${bx - uy * 5},${by + ux * 5} ${bx + uy * 5},${by - ux * 5}`
}

// --- Mise à plat -------------------------------------------------------------------

export function layoutState(doc: StateDocument): Layout {
  const dir: Direction = doc.direction ?? 'TB'
  const isStraight = doc.edgeStyle === 'straight'
  const root = layoutContainer(doc, dir)
  const top = doc.title ? TITLE_H : 0
  const out: Layout = { states: [], pseudos: [], edges: [], ...(doc.title ? { title: doc.title } : {}), titleY: MARGIN + 6, width: 0, height: 0 }

  const place = (inner: Inner, ox: number, oy: number, depth: number, owner: string) => {
    const boxByKey = new Map<string, { x: number; y: number; w: number; h: number; moved: boolean }>()

    for (const n of inner.nodes) {
      const s = n.state
      const dx = s.dx ?? 0
      const dy = s.dy ?? 0
      const x = ox + n.x + dx
      const y = oy + n.y + dy
      out.states.push({
        id: `s:${s.name}`, name: s.name, kind: s.kind, composite: isComposite(s), depth, x, y, w: n.local.w, h: n.local.h,
        title: n.local.title, headerH: n.local.headerH, actions: n.local.actions, note: n.local.note,
      })
      boxByKey.set(s.name, { x, y, w: n.local.w, h: n.local.h, moved: dx !== 0 || dy !== 0 })
      if (n.local.inner) place(n.local.inner, x + PAD + (n.local.w - 2 * PAD - n.local.inner.w) / 2, y + n.local.innerTop + PAD, depth + 1, s.name)
    }

    inner.pseudos.forEach((p) => {
      const pid = `${p.type}:${owner}`
      const po = doc.pseudoOffsets?.[pid]
      const dx = po?.dx ?? 0
      const dy = po?.dy ?? 0
      const x = ox + p.x + dx
      const y = oy + p.y + dy
      out.pseudos.push({ id: pid, type: p.type, owner, x, y, w: p.w, h: p.h })
      boxByKey.set(p.type === 'start' ? START : END, { x, y, w: p.w, h: p.h, moved: dx !== 0 || dy !== 0 })
    })

    // Grouper les arêtes non-boucles entre mêmes paires pour décaler les arêtes parallèles
    const pairGroups = new Map<string, string[]>()
    for (const e of inner.edges) {
      if (e.self) continue
      const k = [e.t.from === PSEUDO ? START : e.t.from, e.t.to === PSEUDO ? END : e.t.to].sort().join('::')
      pairGroups.set(k, [...(pairGroups.get(k) ?? []), e.t.id])
    }

    for (const e of inner.edges) {
      const fromKey = e.t.from === PSEUDO ? START : e.t.from
      const toKey = e.t.to === PSEUDO ? END : e.t.to
      const fromBox = boxByKey.get(fromKey)
      const toBox = boxByKey.get(toKey)
      let points = e.points.map((p) => ({ x: ox + p.x, y: oy + p.y }))
      let lx = ox + e.lx
      let ly = oy + e.ly
      if (e.self && fromBox) {
        // Boucle à droite de l'état : ni dagre ni les étiquettes ne la gênent, la place est déjà réservée.
        const cx = fromBox.x + fromBox.w
        const cy = fromBox.y + fromBox.h / 2
        points = isStraight
          ? [{ x: cx, y: cy - 10 }, { x: cx + 28, y: cy - 10 }, { x: cx + 28, y: cy + 10 }, { x: cx, y: cy + 10 }]
          : [{ x: cx, y: cy - 9 }, { x: cx + 26, y: cy - 16 }, { x: cx + 26, y: cy + 16 }, { x: cx, y: cy + 9 }]
        lx = cx + 32 + e.lw / 2
        ly = cy
      } else if (fromBox && toBox && (isStraight || fromBox.moved || toBox.moved)) {
        const pair = pairGroups.get([fromKey, toKey].sort().join('::')) ?? [e.t.id]
        const idx = pair.indexOf(e.t.id)
        const count = pair.length
        const sign = fromKey <= toKey ? 1 : -1
        const offset = count > 1 ? (idx - (count - 1) / 2) * 26 * sign : 0
        if (isStraight) {
          const ortho = orthogonalPoints(fromBox, toBox, offset)
          points = ortho.points
          lx = ortho.lx
          ly = ortho.ly
        } else {
          const c1 = { x: fromBox.x + fromBox.w / 2, y: fromBox.y + fromBox.h / 2 }
          const c2 = { x: toBox.x + toBox.w / 2, y: toBox.y + toBox.h / 2 }
          const dx = c2.x - c1.x
          const dy = c2.y - c1.y
          const len = Math.hypot(dx, dy) || 1
          const mid = { x: (c1.x + c2.x) / 2 - (dy / len) * offset, y: (c1.y + c2.y) / 2 + (dx / len) * offset }
          const p1 = boxBorderPoint(fromBox, count > 1 ? mid : c2)
          const p2 = boxBorderPoint(toBox, count > 1 ? mid : c1)
          points = count > 1 ? [p1, mid, p2] : [p1, p2]
          lx = mid.x
          ly = mid.y
        }
      }
      if (points.length < 2) continue
      const d = isStraight ? straight(points) : smooth(points)
      out.edges.push({
        id: e.t.id, from: e.t.from, to: e.t.to, d, head: arrowHead(points), lines: e.lines, lx, ly, lw: e.lw, lh: e.lh, self: e.self,
      })
    }
  }
  place(root, MARGIN, MARGIN + top, 0, '')

  // Recadrer si un nœud déplacé à la main déborde à gauche ou en haut
  let minX = MARGIN
  let minY = MARGIN + top
  for (const s of out.states) ((minX = Math.min(minX, s.x)), (minY = Math.min(minY, s.y)))
  for (const p of out.pseudos) ((minX = Math.min(minX, p.x)), (minY = Math.min(minY, p.y)))
  const fixX = MARGIN - minX
  const fixY = MARGIN + top - minY
  if (fixX > 0 || fixY > 0) {
    for (const s of out.states) ((s.x += fixX), (s.y += fixY))
    for (const p of out.pseudos) ((p.x += fixX), (p.y += fixY))
    for (const e of out.edges) {
      e.d = shiftPathXY(e.d, fixX, fixY)
      e.head = shiftPairs(e.head, fixX, fixY)
      e.lx += fixX
      e.ly += fixY
    }
  }

  // Cadre final : tout ce qui dépasse (étiquettes de boucles, titre) est inclus.
  let maxX = 0
  let maxY = 0
  for (const s of out.states) ((maxX = Math.max(maxX, s.x + s.w)), (maxY = Math.max(maxY, s.y + s.h)))
  for (const p of out.pseudos) ((maxX = Math.max(maxX, p.x + p.w)), (maxY = Math.max(maxY, p.y + p.h)))
  for (const e of out.edges) ((maxX = Math.max(maxX, e.lx + e.lw / 2)), (maxY = Math.max(maxY, e.ly + e.lh / 2)))
  out.width = Math.max(maxX + MARGIN, doc.title ? doc.title.length * 9.6 + 2 * MARGIN : 0)
  out.height = maxY + MARGIN
  if (doc.title) {
    // Le titre est centré sur la largeur ; si le diagramme est plus étroit, tout est centré sous lui.
    const content = maxX + MARGIN
    const shift = (out.width - content) / 2
    if (shift > 0) {
      for (const s of out.states) s.x += shift
      for (const p of out.pseudos) p.x += shift
      for (const e of out.edges) {
        e.d = shiftPathXY(e.d, shift, 0)
        e.head = shiftPairs(e.head, shift, 0)
        e.lx += shift
      }
    }
  }
  return out
}

const shiftPairs = (pts: string, dx: number, dy: number) =>
  pts.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, x: string, y: string) => `${Number(x) + dx},${Number(y) + dy}`)
const shiftPathXY = (d: string, dx: number, dy: number) => shiftPairs(d, dx, dy)

/** Centre d'un élément (`s:Nom` ou identifiant de transition) pour y recentrer la vue. */
export function locate(layout: Layout, id: string): Pt | null {
  const s = layout.states.find((q) => q.id === id)
  if (s) return { x: s.x + s.w / 2, y: s.y + s.h / 2 }
  const e = layout.edges.find((q) => q.id === id)
  if (e) return { x: e.lx, y: e.ly }
  return null
}
