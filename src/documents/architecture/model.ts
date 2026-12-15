/**
 * Modèle d'un schéma d'architecture réseau / système :
 * des zones (DMZ, Serveur, Client…), des machines (avec logo, image secondaire, IP, ports, services)
 * et des flux de trafic (entrant, sortant, bidirectionnel).
 */

export type ZoneKind = 'dmz' | 'server' | 'host' | 'client' | 'cloud' | 'custom'
export const ZONE_KINDS: ZoneKind[] = ['dmz', 'server', 'host', 'client', 'cloud', 'custom']
export const ZONE_LABEL: Record<ZoneKind, string> = {
  dmz: 'DMZ',
  server: 'Serveur',
  host: 'Hôte / Hyperviseur',
  client: 'Client',
  cloud: 'Cloud / Externe',
  custom: 'Autre zone',
}

export type NodeIcon = 'server' | 'vm' | 'pc' | 'router' | 'firewall' | 'cloud' | 'mobile' | 'container' | 'switch'
export const NODE_ICONS: NodeIcon[] = ['server', 'vm', 'pc', 'router', 'firewall', 'cloud', 'mobile', 'container', 'switch']
export const NODE_ICON_LABEL: Record<NodeIcon, string> = {
  server: 'Serveur',
  vm: 'Machine virtuelle',
  pc: 'Poste / PC',
  router: 'Routeur',
  firewall: 'Pare-feu',
  cloud: 'Cloud',
  mobile: 'Mobile',
  container: 'Conteneur',
  switch: 'Switch',
}

export type NodeBadge = 'none' | 'database' | 'file' | 'internet' | 'lock' | 'cache' | 'queue'
export const NODE_BADGES: NodeBadge[] = ['none', 'database', 'file', 'internet', 'lock', 'cache', 'queue']
export const NODE_BADGE_LABEL: Record<NodeBadge, string> = {
  none: 'Aucun',
  database: 'Base de données',
  file: 'Fichiers / Stockage',
  internet: 'Internet',
  lock: 'Sécurité / Auth',
  cache: 'Cache',
  queue: 'File de messages',
}

export type LinkDirection = 'outbound' | 'inbound' | 'bidirectional'
export const LINK_DIRECTIONS: LinkDirection[] = ['outbound', 'inbound', 'bidirectional']
export const LINK_DIRECTION_LABEL: Record<LinkDirection, string> = {
  outbound: 'Sortant (→)',
  inbound: 'Entrant (←)',
  bidirectional: 'Bidirectionnel (↔)',
}

export interface ArchZone {
  id: string
  name: string
  kind: ZoneKind
  parentZoneId?: string
  ip?: string
  os?: string
  notes?: string
  /** Couleur personnalisée de la carte (#RRGGBB). */
  color?: string
  x: number
  y: number
  width: number
  height: number
}

export interface ArchNode {
  id: string
  name: string
  zoneId?: string
  icon: NodeIcon
  badge?: NodeBadge
  ip?: string
  ports?: string
  os?: string
  services?: string[]
  notes?: string
  /** Couleur personnalisée de la carte (#RRGGBB). */
  color?: string
  x?: number
  y?: number
}

export interface ArchLink {
  id: string
  from: string
  to: string
  direction: LinkDirection
  protocol?: string
  port?: string
  label?: string
  dashed?: boolean
}

export interface ArchDocument {
  title?: string
  zones: ArchZone[]
  nodes: ArchNode[]
  links: ArchLink[]
}

export interface ParseError {
  line: number
  message: string
}

export const emptyArchitecture = (): ArchDocument => ({ zones: [], nodes: [], links: [] })

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const asStr = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const asColor = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : undefined)
const asNum = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

export function uid(prefix = 'a'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

export function sanitizeArchitecture(raw: unknown): ArchDocument {
  if (!isRecord(raw) || !Array.isArray(raw.nodes) || !Array.isArray(raw.links)) {
    throw new Error('Schéma d’architecture invalide : champs nodes et links requis.')
  }
  const zones: ArchZone[] = Array.isArray(raw.zones)
    ? raw.zones.filter(isRecord).map((z, i) => ({
        id: asStr(z.id) ?? `z-${i + 1}`,
        name: asStr(z.name) ?? `Zone ${i + 1}`,
        kind: ZONE_KINDS.includes(z.kind as ZoneKind) ? (z.kind as ZoneKind) : 'custom',
        parentZoneId: asStr(z.parentZoneId),
        ip: asStr(z.ip),
        os: asStr(z.os),
        notes: asStr(z.notes),
        color: asColor(z.color),
        x: asNum(z.x, 40 + i * 340),
        y: asNum(z.y, 40),
        width: Math.max(180, asNum(z.width, 300)),
        height: Math.max(140, asNum(z.height, 260)),
      }))
    : []
  const zoneIds = new Set(zones.map((z) => z.id))
  const zoneById = new Map(zones.map((z) => [z.id, z]))
  // Nettoyer les parentZoneId inexistants ou cycliques
  for (const z of zones) {
    if (!z.parentZoneId || !zoneIds.has(z.parentZoneId) || z.parentZoneId === z.id) {
      z.parentZoneId = undefined
      continue
    }
    const seen = new Set<string>([z.id])
    let cur: string | undefined = z.parentZoneId
    while (cur) {
      if (seen.has(cur)) {
        z.parentZoneId = undefined
        break
      }
      seen.add(cur)
      cur = zoneById.get(cur)?.parentZoneId
    }
  }

  const nodes: ArchNode[] = raw.nodes.filter(isRecord).map((n, i) => {
    const zoneId = asStr(n.zoneId)
    const services = Array.isArray(n.services)
      ? n.services.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim())
      : undefined
    return {
      id: asStr(n.id) ?? `n-${i + 1}`,
      name: asStr(n.name) ?? `Machine ${i + 1}`,
      zoneId: zoneId && zoneIds.has(zoneId) ? zoneId : undefined,
      icon: NODE_ICONS.includes(n.icon as NodeIcon) ? (n.icon as NodeIcon) : 'server',
      badge: NODE_BADGES.includes(n.badge as NodeBadge) ? (n.badge as NodeBadge) : 'none',
      ip: asStr(n.ip),
      ports: asStr(n.ports),
      os: asStr(n.os),
      services: services?.length ? services : undefined,
      notes: asStr(n.notes),
      color: asColor(n.color),
      x: typeof n.x === 'number' && Number.isFinite(n.x) ? n.x : undefined,
      y: typeof n.y === 'number' && Number.isFinite(n.y) ? n.y : undefined,
    }
  })
  const nodeIds = new Set(nodes.map((n) => n.id))

  const links: ArchLink[] = raw.links
    .filter(isRecord)
    .map((l, i) => ({
      id: asStr(l.id) ?? `l-${i + 1}`,
      from: asStr(l.from) ?? '',
      to: asStr(l.to) ?? '',
      direction: LINK_DIRECTIONS.includes(l.direction as LinkDirection) ? (l.direction as LinkDirection) : 'outbound',
      protocol: asStr(l.protocol),
      port: asStr(l.port),
      label: asStr(l.label),
      dashed: Boolean(l.dashed),
    }))
    .filter((l) => nodeIds.has(l.from) && nodeIds.has(l.to))

  return {
    title: asStr(raw.title),
    zones,
    nodes,
    links,
  }
}
