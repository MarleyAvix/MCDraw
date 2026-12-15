import dagre from '@dagrejs/dagre'
import type { ArchDocument, ArchNode, ArchZone } from './model'

const NODE_W = 210
const NODE_H = 96
const ZONE_PAD_X = 32
const ZONE_PAD_TOP = 48
const ZONE_PAD_BOTTOM = 28
const NODE_GAP_X = 130
const NODE_GAP_Y = 85

/** Calcule les positions manquantes (sans écraser les positions déjà posées à la main). */
export function ensureLayout(doc: ArchDocument): ArchDocument {
  const zones = doc.zones.map((z) => ({ ...z }))
  const nodes = doc.nodes.map((n) => ({ ...n }))
  const zoneById = new Map(zones.map((z) => [z.id, z]))

  const depthOf = (id: string): number => {
    let depth = 0
    let cur = zoneById.get(id)?.parentZoneId
    const seen = new Set<string>([id])
    while (cur && !seen.has(cur)) {
      seen.add(cur)
      depth++
      cur = zoneById.get(cur)?.parentZoneId
    }
    return depth
  }

  // Traiter les zones des plus profondes aux racines pour que chaque parent englobe ses enfants
  const byDepthDesc = [...zones].sort((a, b) => depthOf(b.id) - depthOf(a.id))
  for (const z of byDepthDesc) {
    const members = nodes.filter((n) => n.zoneId === z.id)
    const unplaced = members.filter((n) => n.x === undefined || n.y === undefined)
    if (unplaced.length) {
      const cols = Math.max(1, Math.min(2, Math.ceil(Math.sqrt(members.length))))
      members.forEach((n, idx) => {
        if (n.x === undefined || n.y === undefined) {
          const col = idx % cols
          const row = Math.floor(idx / cols)
          n.x = z.x + ZONE_PAD_X + col * (NODE_W + NODE_GAP_X)
          n.y = z.y + ZONE_PAD_TOP + row * (NODE_H + NODE_GAP_Y)
        }
      })
    }
    const children = zones.filter((c) => c.parentZoneId === z.id)
    if (members.length || children.length) {
      const maxX = Math.max(
        ...members.map((n) => (n.x ?? z.x) + NODE_W),
        ...children.map((c) => c.x + c.width),
      )
      const maxY = Math.max(
        ...members.map((n) => (n.y ?? z.y) + NODE_H),
        ...children.map((c) => c.y + c.height),
      )
      z.width = Math.max(z.width, maxX - z.x + ZONE_PAD_X)
      z.height = Math.max(z.height, maxY - z.y + ZONE_PAD_BOTTOM)
    }
  }

  const rootZones = zones.filter((z) => !z.parentZoneId)
  const nextZoneX = rootZones.length ? Math.max(...rootZones.map((z) => z.x + z.width + 96)) : 40

  // 2. Placer les nœuds hors zone via Dagre s'il en manque
  const unzonedMissing = nodes.filter((n) => !n.zoneId && (n.x === undefined || n.y === undefined))
  if (unzonedMissing.length) {
    const g = new dagre.graphlib.Graph()
    g.setGraph({ rankdir: 'LR', nodesep: 50, ranksep: 90 })
    g.setDefaultEdgeLabel(() => ({}))
    for (const n of nodes) g.setNode(n.id, { width: NODE_W, height: NODE_H })
    for (const l of doc.links) g.setEdge(l.from, l.to)
    dagre.layout(g)

    const offsetX = zones.length ? nextZoneX : 40
    for (const n of unzonedMissing) {
      const pos = g.node(n.id)
      n.x = Math.round(offsetX + (pos?.x ?? 100) - NODE_W / 2)
      n.y = Math.round(40 + (pos?.y ?? 100) - NODE_H / 2)
    }
  }

  return { ...doc, zones, nodes }
}

/** Réorganise proprement toutes les zones et machines automatiquement. */
export function autoLayoutDoc(doc: ArchDocument): ArchDocument {
  const zones: ArchZone[] = doc.zones.map((z) => ({ ...z }))
  const nodes: ArchNode[] = doc.nodes.map((n) => ({ ...n, x: undefined, y: undefined }))

  // Ordonner les zones de gauche à droite selon l'ordre logique : client -> cloud -> dmz -> server -> host -> custom
  const order: Record<string, number> = { client: 0, cloud: 1, dmz: 2, server: 3, host: 4, custom: 5 }
  const sortZones = (list: ArchZone[]) => [...list].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9))

  const layoutZone = (z: ArchZone, startX: number, startY: number) => {
    z.x = startX
    z.y = startY
    let innerY = startY + ZONE_PAD_TOP
    let maxRight = startX + 260

    const children = sortZones(zones.filter((c) => c.parentZoneId === z.id))
    let childX = startX + ZONE_PAD_X
    let maxChildBottom = innerY
    for (const child of children) {
      layoutZone(child, childX, innerY)
      childX += child.width + 32
      maxRight = Math.max(maxRight, child.x + child.width + ZONE_PAD_X)
      maxChildBottom = Math.max(maxChildBottom, child.y + child.height)
    }
    if (children.length) innerY = maxChildBottom + 24

    const members = nodes.filter((n) => n.zoneId === z.id)
    if (members.length) {
      const cols = Math.max(1, Math.min(2, Math.ceil(Math.sqrt(members.length))))
      const rows = Math.ceil(members.length / cols)
      members.forEach((n, idx) => {
        const col = idx % cols
        const row = Math.floor(idx / cols)
        n.x = startX + ZONE_PAD_X + col * (NODE_W + NODE_GAP_X)
        n.y = innerY + row * (NODE_H + NODE_GAP_Y)
      })
      maxRight = Math.max(maxRight, startX + ZONE_PAD_X * 2 + cols * NODE_W + Math.max(0, cols - 1) * NODE_GAP_X)
      innerY += rows * NODE_H + Math.max(0, rows - 1) * NODE_GAP_Y
    }

    z.width = Math.max(260, maxRight - startX)
    z.height = Math.max(200, innerY - startY + ZONE_PAD_BOTTOM)
  }

  let curX = 40
  const baseY = 60
  for (const z of sortZones(zones.filter((x) => !x.parentZoneId))) {
    layoutZone(z, curX, baseY)
    curX += z.width + 96
  }

  return ensureLayout({ ...doc, zones, nodes })
}
