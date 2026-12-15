import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { useHistory } from '../../composables/useHistory'
import { usePersistence } from '../../composables/usePersistence'
import type { SearchHit } from '../../core/documentType'
import { useSchemaStore } from '../../stores/schemaStore'
import { autoLayoutDoc, ensureLayout } from './layout'
import {
  NODE_BADGE_LABEL,
  NODE_ICON_LABEL,
  ZONE_LABEL,
  emptyArchitecture,
  sanitizeArchitecture,
  uid,
  type ArchDocument,
  type ArchLink,
  type ArchNode,
  type ArchZone,
  type ParseError,
} from './model'
import { formatArchText, parseArchText } from './text'

const STORAGE_KEY = 'mcdraw:architecture:v1'
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

export interface ArchExample {
  id: string
  label: string
  description: string
  text: string
}

export const ARCH_EXAMPLES: ArchExample[] = [
  {
    id: 'web-dmz',
    label: 'Architecture Web avec DMZ',
    description: 'Client, Reverse Proxy en DMZ, API et base de données en zone Serveur.',
    text: `title Architecture Web 3-tiers
zone Client (client) {
  node Navigateur [pc:internet] (Chrome, Firefox)
}

zone DMZ (dmz) {
  node ReverseProxy [firewall:lock] 10.0.1.10 :80,443 (Nginx, TLS)
}

zone Serveur (server) {
  node API [server] 10.0.2.20 :8080 (Node.js, Auth)
  node BDD [server:database] 10.0.2.30 :5432 (PostgreSQL)
  node Stockage [server:file] 10.0.2.40 :9000 (MinIO S3)
}

Navigateur -> ReverseProxy : HTTPS:443 "Requête client"
ReverseProxy -> API : HTTP:8080 "Proxy API"
API -> BDD : SQL:5432 "Requêtes"
BDD -> API : TCP:5432 "Résultats"
API -> Stockage : HTTPS:9000 "Fichiers"
`,
  },
  {
    id: 'microservices',
    label: 'Microservices & Cache',
    description: 'Passerelle API, services métiers, cache Redis et file de messages.',
    text: `title Microservices E-commerce
zone Cloud (cloud) {
  node MobileApp [mobile:internet] (iOS, Android)
}

zone DMZ (dmz) {
  node APIGateway [router:lock] 172.16.0.10 :443 (Kong)
}

zone Serveur (server) {
  node Commandes [container] 172.16.1.11 :3001 (Orders API)
  node Paiement [container:lock] 172.16.1.12 :3002 (Stripe Worker)
  node Redis [server:cache] 172.16.1.20 :6379 (Redis)
  node Broker [server:queue] 172.16.1.21 :5672 (RabbitMQ)
  node Postgres [server:database] 172.16.1.30 :5432 (PostgreSQL)
}

MobileApp -> APIGateway : HTTPS:443 "API REST"
APIGateway -> Commandes : HTTP:3001 "Commandes"
Commandes <-> Redis : TCP:6379 "Sessions"
Commandes --> Broker : AMQP:5672 "Événements"
Broker --> Paiement : AMQP:5672 "Traitement"
Commandes <-> Postgres : SQL:5432 "Persistance"
`,
  },
  {
    id: 'entreprise-vpn',
    label: 'Réseau d’entreprise & VPN',
    description: 'Postes clients, pare-feu, VPN, contrôleur de domaine et serveur de fichiers.',
    text: `title Réseau d'entreprise
zone Client (client) {
  node PosteBureau [pc] 192.168.10.50 (Windows 11)
  node Teletravail [pc:internet] (VPN Client)
}

zone DMZ (dmz) {
  node PareFeu [firewall:lock] 192.168.1.1 :443,1194 (pfSense, OpenVPN)
}

zone Serveur (server) {
  node Annuaire [server:lock] 10.10.0.10 :389,636 (Active Directory)
  node NAS [server:file] 10.10.0.20 :445 (Samba, Backups)
}

Teletravail <-> PareFeu : OpenVPN:1194 "Tunnel VPN"
PosteBureau -> PareFeu : HTTPS:443 "Sortie Web"
PareFeu -> Annuaire : LDAPS:636 "Authentification"
PosteBureau <-> NAS : SMB:445 "Partages fichiers"
`,
  },
]

function buildExample(id: string): ArchDocument {
  const ex = ARCH_EXAMPLES.find((e) => e.id === id) ?? ARCH_EXAMPLES[0]
  return autoLayoutDoc(parseArchText(ex.text).doc)
}

export const useArchStore = defineStore('architecture', () => {
  const doc = ref<ArchDocument>(buildExample(ARCH_EXAMPLES[0].id))
  const view = ref<'diagram' | 'inventory'>('diagram')
  const selection = ref<string[]>([])
  const editing = ref<string | null>(null)
  const showTextPanel = ref(true)
  const textDraft = ref(formatArchText(doc.value))
  const textErrors = ref<ParseError[]>([])
  const highlightId = ref<string | null>(null)
  let clipboard: { nodes: ArchNode[]; zones: ArchZone[] } | null = null

  const schema = computed<ArchDocument>(() => doc.value)

  function syncTextFromDoc() {
    textDraft.value = formatArchText(doc.value)
    textErrors.value = []
  }

  function commit(next: ArchDocument) {
    doc.value = ensureLayout(next)
    syncTextFromDoc()
  }

  function load(s: ArchDocument) {
    doc.value = ensureLayout(s)
    syncTextFromDoc()
    selection.value = []
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) load(sanitizeArchitecture(JSON.parse(raw)))
    else loadExample(ARCH_EXAMPLES[0].id)
  } catch {
    loadExample(ARCH_EXAMPLES[0].id)
  }
  usePersistence(schema, STORAGE_KEY)
  const { undo, redo, canUndo, canRedo } = useHistory({ state: schema, load })

  function importSchema(raw: unknown) {
    load(sanitizeArchitecture(raw))
  }

  function reset() {
    doc.value = emptyArchitecture()
    syncTextFromDoc()
    selection.value = []
  }

  function loadExample(id: string) {
    doc.value = buildExample(id)
    syncTextFromDoc()
    selection.value = []
    editing.value = null
  }

  function applyText(raw: string) {
    textDraft.value = raw
    const { doc: parsed, errors } = parseArchText(raw, doc.value)
    textErrors.value = errors
    if (!errors.length) {
      doc.value = autoLayoutIfMissing(parsed)
    }
  }

  function autoLayoutIfMissing(parsed: ArchDocument): ArchDocument {
    // Si aucune zone/nœud n'a encore de position, on organise proprement
    if (parsed.nodes.some((n) => n.x === undefined || n.y === undefined)) {
      return ensureLayout(parsed)
    }
    return parsed
  }

  // --- CRUD Zones / Machines / Flux ----------------------------------------------------

  function addZone(partial?: Partial<ArchZone>): ArchZone {
    const z: ArchZone = {
      id: uid('z'),
      name: partial?.name ?? `Zone ${doc.value.zones.length + 1}`,
      kind: partial?.kind ?? 'server',
      parentZoneId: partial?.parentZoneId,
      ip: partial?.ip,
      os: partial?.os,
      notes: partial?.notes,
      color: partial?.color,
      x: partial?.x ?? 60 + doc.value.zones.length * 360,
      y: partial?.y ?? 60,
      width: partial?.width ?? 320,
      height: partial?.height ?? 280,
    }
    commit({ ...doc.value, zones: [...doc.value.zones, z] })
    selection.value = [z.id]
    editing.value = `zone:${z.id}`
    return z
  }

  function updateZone(id: string, patch: Partial<ArchZone>) {
    commit({
      ...doc.value,
      zones: doc.value.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)),
    })
  }

  function addNode(partial?: Partial<ArchNode>): ArchNode {
    const n: ArchNode = {
      id: uid('n'),
      name: partial?.name ?? `Machine-${doc.value.nodes.length + 1}`,
      zoneId: partial?.zoneId,
      icon: partial?.icon ?? 'server',
      badge: partial?.badge ?? 'none',
      ip: partial?.ip,
      ports: partial?.ports,
      os: partial?.os,
      services: partial?.services,
      notes: partial?.notes,
      color: partial?.color,
      x: partial?.x ?? 120 + (doc.value.nodes.length % 3) * 240,
      y: partial?.y ?? 120 + Math.floor(doc.value.nodes.length / 3) * 140,
    }
    commit({ ...doc.value, nodes: [...doc.value.nodes, n] })
    selection.value = [n.id]
    editing.value = `node:${n.id}`
    return n
  }

  function updateNode(id: string, patch: Partial<ArchNode>) {
    commit({
      ...doc.value,
      nodes: doc.value.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    })
  }

  /** Remplace une chaîne (ex: changement de version) sur les champs choisis en une seule opération annulable. */
  function bulkReplace(
    query: string,
    replacement: string,
    fields: Array<'os' | 'services' | 'notes' | 'ip' | 'ports'>,
    nodeIds?: string[],
  ): number {
    const q = query.trim()
    if (!q || !fields.length) return 0
    const allowed = nodeIds?.length ? new Set(nodeIds) : null
    const fieldSet = new Set(fields)
    const replaceStr = (s: string | undefined) => (s && s.includes(q) ? s.split(q).join(replacement) : s)
    let changed = 0

    const nextNodes = doc.value.nodes.map((n) => {
      if (allowed && !allowed.has(n.id)) return n
      let touched = false
      const next: ArchNode = { ...n }
      for (const f of ['os', 'notes', 'ip', 'ports'] as const) {
        if (fieldSet.has(f) && next[f]?.includes(q)) {
          next[f] = replaceStr(next[f])?.trim() || undefined
          touched = true
        }
      }
      if (fieldSet.has('services') && next.services?.some((s) => s.includes(q))) {
        next.services = next.services.map((s) => replaceStr(s)?.trim() ?? '').filter(Boolean)
        if (!next.services.length) next.services = undefined
        touched = true
      }
      if (touched) changed++
      return touched ? next : n
    })

    if (changed > 0) commit({ ...doc.value, nodes: nextNodes })
    return changed
  }

  function addLink(from?: string, to?: string, partial?: Partial<ArchLink>): ArchLink | null {
    const selectedNodes = selection.value.filter((id) => doc.value.nodes.some((n) => n.id === id))
    const src = from ?? selectedNodes[0] ?? doc.value.nodes[0]?.id
    const dst = to ?? selectedNodes[1] ?? doc.value.nodes.find((n) => n.id !== src)?.id
    if (!src || !dst) return null
    const l: ArchLink = {
      id: uid('l'),
      from: src,
      to: dst,
      direction: partial?.direction ?? 'outbound',
      protocol: partial?.protocol ?? 'HTTPS',
      port: partial?.port ?? '443',
      label: partial?.label,
      dashed: partial?.dashed ?? false,
    }
    commit({ ...doc.value, links: [...doc.value.links, l] })
    selection.value = [l.id]
    editing.value = `link:${l.id}`
    return l
  }

  function updateLink(id: string, patch: Partial<ArchLink>) {
    commit({
      ...doc.value,
      links: doc.value.links.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    })
  }

  function moveNode(id: string, x: number, y: number) {
    // Détecte la zone la plus imbriquée (plus petite surface) contenant la machine
    const center = { x: x + 105, y: y + 48 }
    const hitZone = doc.value.zones
      .filter((z) => center.x >= z.x && center.x <= z.x + z.width && center.y >= z.y && center.y <= z.y + z.height)
      .sort((a, b) => a.width * a.height - b.width * b.height)[0]
    doc.value = {
      ...doc.value,
      nodes: doc.value.nodes.map((n) =>
        n.id === id ? { ...n, x: Math.round(x), y: Math.round(y), zoneId: hitZone?.id ?? n.zoneId } : n,
      ),
    }
    syncTextFromDoc()
  }

  function moveZone(id: string, x: number, y: number) {
    const prev = doc.value.zones.find((z) => z.id === id)
    if (!prev) return
    const dx = Math.round(x - prev.x)
    const dy = Math.round(y - prev.y)
    // Collecter la zone déplacée et toutes ses zones enfants
    const movedZones = new Set<string>([id])
    let added = true
    while (added) {
      added = false
      for (const z of doc.value.zones) {
        if (z.parentZoneId && movedZones.has(z.parentZoneId) && !movedZones.has(z.id)) {
          movedZones.add(z.id)
          added = true
        }
      }
    }
    doc.value = {
      ...doc.value,
      zones: doc.value.zones.map((z) =>
        z.id === id
          ? { ...z, x: Math.round(x), y: Math.round(y) }
          : movedZones.has(z.id)
            ? { ...z, x: z.x + dx, y: z.y + dy }
            : z,
      ),
      nodes: doc.value.nodes.map((n) =>
        n.zoneId && movedZones.has(n.zoneId) && n.x !== undefined && n.y !== undefined ? { ...n, x: n.x + dx, y: n.y + dy } : n,
      ),
    }
  }

  function resizeZone(id: string, width: number, height: number, x?: number, y?: number) {
    doc.value = {
      ...doc.value,
      zones: doc.value.zones.map((z) =>
        z.id === id
          ? {
              ...z,
              x: x !== undefined ? Math.round(x) : z.x,
              y: y !== undefined ? Math.round(y) : z.y,
              width: Math.max(200, Math.round(width)),
              height: Math.max(150, Math.round(height)),
            }
          : z,
      ),
    }
  }

  function autoLayout() {
    commit(autoLayoutDoc(doc.value))
  }

  /** Génère / met à jour un nœud Base de données à partir des entités du MCD actif. */
  function importFromMcd(): boolean {
    const mcd = useSchemaStore()
    const tables = mcd.entities.map((e) => e.name).filter(Boolean)
    if (!tables.length) return false

    let serverZone = doc.value.zones.find((z) => z.kind === 'server')
    const zones = [...doc.value.zones]
    if (!serverZone) {
      serverZone = {
        id: uid('z'),
        name: 'Serveur',
        kind: 'server',
        x: 60 + zones.length * 360,
        y: 60,
        width: 320,
        height: 280,
      }
      zones.push(serverZone)
    }

    const dbNode: ArchNode = {
      id: uid('n'),
      name: 'BDD_Principale',
      zoneId: serverZone.id,
      icon: 'server',
      badge: 'database',
      ip: '10.0.2.30',
      ports: '5432',
      services: ['PostgreSQL', ...tables.slice(0, 6)],
      notes: `Tables issues du MCD : ${tables.join(', ')}`,
    }

    commit(autoLayoutDoc({ ...doc.value, zones, nodes: [...doc.value.nodes, dbNode] }))
    selection.value = [dbNode.id]
    return true
  }

  // --- Sélection / Presse-papiers ------------------------------------------------------

  function selectAll() {
    selection.value = [...doc.value.nodes.map((n) => n.id), ...doc.value.zones.map((z) => z.id)]
  }

  function removeSelection() {
    const sel = new Set(selection.value)
    if (!sel.size) return
    const removedNodes = new Set(doc.value.nodes.filter((n) => sel.has(n.id)).map((n) => n.id))
    commit({
      ...doc.value,
      zones: doc.value.zones
        .filter((z) => !sel.has(z.id))
        .map((z) => (z.parentZoneId && sel.has(z.parentZoneId) ? { ...z, parentZoneId: undefined } : z)),
      nodes: doc.value.nodes
        .filter((n) => !sel.has(n.id))
        .map((n) => (n.zoneId && sel.has(n.zoneId) ? { ...n, zoneId: undefined } : n)),
      links: doc.value.links.filter((l) => !sel.has(l.id) && !removedNodes.has(l.from) && !removedNodes.has(l.to)),
    })
    selection.value = []
  }

  function copy() {
    const sel = new Set(selection.value)
    const nodes = doc.value.nodes.filter((n) => sel.has(n.id))
    const zones = doc.value.zones.filter((z) => sel.has(z.id))
    if (nodes.length || zones.length) clipboard = clone({ nodes, zones })
  }

  function paste() {
    if (!clipboard) return
    const zoneMap = new Map<string, string>()
    const newZones = clipboard.zones.map((z) => {
      const id = uid('z')
      zoneMap.set(z.id, id)
      return { ...z, id, name: `${z.name} (copie)`, x: z.x + 40, y: z.y + 40 }
    })
    for (const z of newZones) {
      if (z.parentZoneId && zoneMap.has(z.parentZoneId)) z.parentZoneId = zoneMap.get(z.parentZoneId)
    }
    const newNodes = clipboard.nodes.map((n) => ({
      ...n,
      id: uid('n'),
      name: `${n.name}_copie`,
      zoneId: n.zoneId && zoneMap.has(n.zoneId) ? zoneMap.get(n.zoneId) : n.zoneId,
      x: (n.x ?? 100) + 40,
      y: (n.y ?? 100) + 40,
    }))
    commit({
      ...doc.value,
      zones: [...doc.value.zones, ...newZones],
      nodes: [...doc.value.nodes, ...newNodes],
    })
    selection.value = [...newZones.map((z) => z.id), ...newNodes.map((n) => n.id)]
  }

  function duplicate() {
    copy()
    paste()
  }

  function flash(id: string) {
    highlightId.value = id
    setTimeout(() => {
      if (highlightId.value === id) highlightId.value = null
    }, 2200)
  }

  function searchIndex(): SearchHit[] {
    const zoneMap = new Map(doc.value.zones.map((z) => [z.id, z.name]))
    const hits: SearchHit[] = []
    for (const z of doc.value.zones) {
      const parentName = z.parentZoneId ? zoneMap.get(z.parentZoneId) : undefined
      const kindLabel = ZONE_LABEL[z.kind] ?? z.kind
      const ctx = [kindLabel, z.ip, z.os].filter(Boolean).join(' · ')
      const keywords = [z.kind, kindLabel, parentName, z.ip, z.os, z.notes].filter(Boolean).join(' ')
      hits.push({
        key: `z:${z.id}`,
        nodeId: z.id,
        label: z.name,
        context: ctx,
        keywords: keywords || undefined,
        kind: 'zone',
      })
    }
    for (const n of doc.value.nodes) {
      const zoneName = n.zoneId ? zoneMap.get(n.zoneId) : undefined
      const ctx = [zoneName, n.ip, n.ports ? `:${n.ports}` : undefined].filter(Boolean).join(' · ')
      const keywords = [
        zoneName,
        n.ip,
        n.ports,
        n.os,
        ...(n.services ?? []),
        n.notes,
        NODE_ICON_LABEL[n.icon],
        n.icon,
        n.badge && n.badge !== 'none' ? NODE_BADGE_LABEL[n.badge] : undefined,
      ]
        .filter(Boolean)
        .join(' ')
      hits.push({
        key: `n:${n.id}`,
        nodeId: n.id,
        label: n.name,
        context: ctx || n.os || 'Machine',
        keywords: keywords || undefined,
        kind: 'machine',
      })
    }
    return hits
  }

  return {
    doc,
    schema,
    view,
    selection,
    editing,
    showTextPanel,
    textDraft,
    textErrors,
    highlightId,
    undo,
    redo,
    canUndo,
    canRedo,
    importSchema,
    reset,
    loadExample,
    applyText,
    addZone,
    updateZone,
    addNode,
    updateNode,
    bulkReplace,
    addLink,
    updateLink,
    moveNode,
    moveZone,
    resizeZone,
    autoLayout,
    importFromMcd,
    selectAll,
    removeSelection,
    copy,
    paste,
    duplicate,
    flash,
    searchIndex,
    commit,
  }
})
