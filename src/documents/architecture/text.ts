import {
  NODE_ICONS,
  NODE_BADGES,
  ZONE_KINDS,
  type ArchDocument,
  type ArchLink,
  type ArchNode,
  type ArchZone,
  type LinkDirection,
  type NodeBadge,
  type NodeIcon,
  type ParseError,
  type ZoneKind,
} from './model'

function slug(prefix: string, name: string, used: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || prefix
  let candidate = `${prefix}-${base}`
  let n = 2
  while (used.has(candidate)) candidate = `${prefix}-${base}-${n++}`
  used.add(candidate)
  return candidate
}

const quoteIfNeeded = (name: string): string => (/[\s"[\]():{}<>-]/.test(name) ? `"${name.replace(/"/g, '\\"')}"` : name)

/** Lit un nom (entre guillemets ou jusqu'au prochain espace). */
function readToken(src: string): { value: string; rest: string } | null {
  const s = src.trimStart()
  if (!s) return null
  if (s.startsWith('"')) {
    const m = s.match(/^"((?:[^"\\]|\\.)*)"(.*)$/)
    if (!m) return null
    return { value: m[1].replace(/\\"/g, '"').trim(), rest: m[2].trimStart() }
  }
  const m = s.match(/^(\S+)(.*)$/)
  return m ? { value: m[1], rest: m[2].trimStart() } : null
}

function parseNodeLine(body: string): Omit<ArchNode, 'id' | 'zoneId'> | null {
  const tok = readToken(body)
  if (!tok || !tok.value) return null
  const node: Omit<ArchNode, 'id' | 'zoneId'> = { name: tok.value, icon: 'server', badge: 'none' }
  let rest = tok.rest

  // [icon] ou [icon:badge]
  if (rest.startsWith('[')) {
    const end = rest.indexOf(']')
    if (end === -1) return null
    const inside = rest.slice(1, end).trim()
    const [rawIcon, rawBadge] = inside.split(':').map((x) => x.trim().toLowerCase())
    if (rawIcon && NODE_ICONS.includes(rawIcon as NodeIcon)) node.icon = rawIcon as NodeIcon
    else if (rawIcon) return null
    if (rawBadge && NODE_BADGES.includes(rawBadge as NodeBadge)) node.badge = rawBadge as NodeBadge
    else if (rawBadge) return null
    rest = rest.slice(end + 1).trimStart()
  }

  // @OS (ex: @Ubuntu ou @"Ubuntu 24.04")
  if (rest.startsWith('@')) {
    const osTok = readToken(rest.slice(1))
    if (!osTok || !osTok.value) return null
    node.os = osTok.value
    rest = osTok.rest
  }

  // IP (ex: 10.0.1.10 ou 192.168.1.0/24)
  const ipMatch = rest.match(/^(\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?)\b(.*)$/)
  if (ipMatch) {
    node.ip = ipMatch[1]
    rest = ipMatch[2].trimStart()
  }

  // :ports (ex: :80,443)
  const portMatch = rest.match(/^:([0-9,\-a-zA-Z]+)(.*)$/)
  if (portMatch) {
    node.ports = portMatch[1]
    rest = portMatch[2].trimStart()
  }

  // (services)
  if (rest.startsWith('(')) {
    const end = rest.indexOf(')')
    if (end === -1) return null
    const services = rest
      .slice(1, end)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (services.length) node.services = services
    rest = rest.slice(end + 1).trimStart()
  }

  return rest ? null : node
}

function parseLinkMeta(meta: string): { protocol?: string; port?: string; label?: string } {
  let rest = meta.trim()
  if (!rest) return {}
  let label: string | undefined
  const qIdx = rest.indexOf('"')
  if (qIdx !== -1) {
    const endQ = rest.lastIndexOf('"')
    if (endQ > qIdx) {
      label = rest.slice(qIdx + 1, endQ).trim() || undefined
      rest = (rest.slice(0, qIdx) + ' ' + rest.slice(endQ + 1)).trim()
    }
  }
  let protocol: string | undefined
  let port: string | undefined
  if (rest) {
    const protoPort = rest.match(/^([A-Za-z0-9_+.-]+)?(?::([0-9,\-]+))?(?:\s+(.*))?$/)
    if (protoPort) {
      if (protoPort[1]) protocol = protoPort[1]
      if (protoPort[2]) port = protoPort[2]
      if (!label && protoPort[3]?.trim()) label = protoPort[3].trim()
    } else if (!label) {
      label = rest
    }
  }
  return { protocol, port, label }
}

const ARROW_RE = /^(.+?)\s*(<-->|-->|<--|<-|->|<->)\s*(.+?)(?:\s*:\s*(.*))?$/

export function parseArchText(raw: string, prev?: ArchDocument): { doc: ArchDocument; errors: ParseError[] } {
  const lines = raw.split(/\r?\n/)
  const errors: ParseError[] = []
  const zones: ArchZone[] = []
  const nodes: ArchNode[] = []
  const links: ArchLink[] = []
  const usedIds = new Set<string>()
  const nodeByName = new Map<string, ArchNode>()

  const prevZoneByName = new Map((prev?.zones ?? []).map((z) => [z.name.toLowerCase(), z]))
  const prevNodeByName = new Map((prev?.nodes ?? []).map((n) => [n.name.toLowerCase(), n]))

  let title: string | undefined
  const zoneStack: ArchZone[] = []
  const currentZone = () => zoneStack[zoneStack.length - 1] ?? null

  const ensureNode = (name: string): ArchNode => {
    const key = name.toLowerCase()
    const existing = nodeByName.get(key)
    if (existing) return existing
    const old = prevNodeByName.get(key)
    const id = old?.id && !usedIds.has(old.id) ? (usedIds.add(old.id), old.id) : slug('n', name, usedIds)
    const created: ArchNode = {
      id,
      name,
      icon: old?.icon ?? 'server',
      badge: old?.badge ?? 'none',
      color: old?.color,
      x: old?.x,
      y: old?.y,
    }
    nodes.push(created)
    nodeByName.set(key, created)
    return created
  }

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1
    const trimmed = lines[i].trim()
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('%%')) continue

    if (trimmed === '}') {
      if (!zoneStack.length) errors.push({ line: lineNo, message: 'Accolade fermante « } » sans zone ouverte.' })
      else zoneStack.pop()
      continue
    }

    if (/^title\s+/i.test(trimmed)) {
      title = trimmed.replace(/^title\s+/i, '').trim() || undefined
      continue
    }

    if (/^zone\s+/i.test(trimmed) && trimmed.endsWith('{')) {
      const inner = trimmed.slice(4, -1).trim()
      let rawName: string
      let rest: string
      if (inner.startsWith('"')) {
        const nameTok = readToken(inner)
        if (!nameTok || !nameTok.value) {
          errors.push({ line: lineNo, message: 'Nom de zone manquant.' })
          continue
        }
        rawName = nameTok.value
        rest = nameTok.rest
      } else {
        const m = inner.match(/^(.+?)(?=\s*(?:\(|@|\d{1,3}(?:\.\d{1,3}){3}\b|$))(.*)$/)
        rawName = (m?.[1] ?? '').trim()
        rest = (m?.[2] ?? '').trimStart()
      }
      if (!rawName) {
        errors.push({ line: lineNo, message: 'Nom de zone manquant.' })
        continue
      }
      let kind: ZoneKind = 'custom'
      if (rest.startsWith('(')) {
        const end = rest.indexOf(')')
        if (end !== -1) {
          const rawKind = rest.slice(1, end).trim().toLowerCase()
          if (ZONE_KINDS.includes(rawKind as ZoneKind)) kind = rawKind as ZoneKind
          rest = rest.slice(end + 1).trimStart()
        }
      }
      let os: string | undefined
      if (rest.startsWith('@')) {
        const osTok = readToken(rest.slice(1))
        if (osTok?.value) {
          os = osTok.value
          rest = osTok.rest
        }
      }
      let ip: string | undefined
      const ipMatch = rest.match(/^(\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?)\b(.*)$/)
      if (ipMatch) {
        ip = ipMatch[1]
      }
      const old = prevZoneByName.get(rawName.toLowerCase())
      const id = old?.id && !usedIds.has(old.id) ? (usedIds.add(old.id), old.id) : slug('z', rawName, usedIds)
      const parent = currentZone()
      const z: ArchZone = {
        id,
        name: rawName,
        kind,
        parentZoneId: parent?.id,
        ip,
        os,
        notes: old?.notes,
        color: old?.color,
        x: old?.x ?? 40 + zones.length * 360,
        y: old?.y ?? 40,
        width: old?.width ?? 320,
        height: old?.height ?? 300,
      }
      zones.push(z)
      zoneStack.push(z)
      continue
    }

    if (/^node\s+/i.test(trimmed)) {
      const body = trimmed.replace(/^node\s+/i, '')
      const parsed = parseNodeLine(body)
      if (!parsed) {
        errors.push({ line: lineNo, message: 'Syntaxe de machine invalide. Exemple : node API [server:database] 10.0.1.2 :8080 (Node.js)' })
        continue
      }
      if (nodeByName.has(parsed.name.toLowerCase())) {
        errors.push({ line: lineNo, message: `Machine « ${parsed.name} » déjà définie.` })
        continue
      }
      const old = prevNodeByName.get(parsed.name.toLowerCase())
      const id = old?.id && !usedIds.has(old.id) ? (usedIds.add(old.id), old.id) : slug('n', parsed.name, usedIds)
      const created: ArchNode = {
        id,
        ...parsed,
        zoneId: currentZone()?.id,
        color: old?.color,
        x: old?.x,
        y: old?.y,
      }
      nodes.push(created)
      nodeByName.set(created.name.toLowerCase(), created)
      continue
    }

    const arrow = trimmed.match(ARROW_RE)
    if (arrow) {
      const fromName = arrow[1].trim().replace(/^"(.*)"$/, '$1')
      const op = arrow[2]
      const toName = arrow[3].trim().replace(/^"(.*)"$/, '$1')
      const meta = parseLinkMeta(arrow[4] ?? '')
      if (!fromName || !toName) {
        errors.push({ line: lineNo, message: 'Nom de machine manquant dans le flux.' })
        continue
      }
      const fromNode = ensureNode(fromName)
      const toNode = ensureNode(toName)
      const dashed = op.length === 3 || op === '<-->'
      let direction: LinkDirection = 'outbound'
      if (op === '<-' || op === '<--') direction = 'inbound'
      else if (op === '<->' || op === '<-->') direction = 'bidirectional'

      const link: ArchLink = {
        id: slug('l', `${fromNode.name}-${toNode.name}`, usedIds),
        from: fromNode.id,
        to: toNode.id,
        direction,
        protocol: meta.protocol,
        port: meta.port,
        label: meta.label,
        dashed,
      }
      links.push(link)
      continue
    }

    errors.push({ line: lineNo, message: 'Ligne non reconnue.' })
  }

  for (const openZone of zoneStack) {
    errors.push({ line: lines.length, message: `La zone « ${openZone.name} » n’est pas fermée par « } ».` })
  }

  return { doc: { title, zones, nodes, links }, errors }
}

function formatNode(n: ArchNode, indent = ''): string {
  const parts: string[] = [`${indent}node ${quoteIfNeeded(n.name)}`]
  if (n.icon !== 'server' || (n.badge && n.badge !== 'none')) {
    parts.push(n.badge && n.badge !== 'none' ? `[${n.icon}:${n.badge}]` : `[${n.icon}]`)
  }
  if (n.os) parts.push(`@${quoteIfNeeded(n.os)}`)
  if (n.ip) parts.push(n.ip)
  if (n.ports) parts.push(`:${n.ports}`)
  if (n.services?.length) parts.push(`(${n.services.join(', ')})`)
  return parts.join(' ')
}

export function formatArchText(doc: ArchDocument): string {
  const out: string[] = []
  if (doc.title) out.push(`title ${doc.title}`, '')

  const formatZone = (z: ArchZone, indent = '') => {
    const header = [`${indent}zone ${quoteIfNeeded(z.name)}`]
    if (z.kind !== 'custom') header.push(`(${z.kind})`)
    if (z.os) header.push(`@${quoteIfNeeded(z.os)}`)
    if (z.ip) header.push(z.ip)
    header.push('{')
    out.push(header.join(' '))
    for (const child of doc.zones.filter((c) => c.parentZoneId === z.id)) {
      formatZone(child, `${indent}  `)
    }
    for (const n of doc.nodes.filter((x) => x.zoneId === z.id)) {
      out.push(formatNode(n, `${indent}  `))
    }
    out.push(`${indent}}`)
    if (!indent) out.push('')
  }

  for (const z of doc.zones.filter((x) => !x.parentZoneId)) {
    formatZone(z)
  }

  const unzoned = doc.nodes.filter((n) => !n.zoneId)
  if (unzoned.length) {
    for (const n of unzoned) out.push(formatNode(n))
    out.push('')
  }

  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]))
  for (const l of doc.links) {
    const from = nodeMap.get(l.from)
    const to = nodeMap.get(l.to)
    if (!from || !to) continue
    const op =
      l.direction === 'bidirectional'
        ? l.dashed
          ? '<-->'
          : '<->'
        : l.direction === 'inbound'
          ? l.dashed
            ? '<--'
            : '<-'
          : l.dashed
            ? '-->'
            : '->'
    const meta: string[] = []
    if (l.protocol || l.port) meta.push([l.protocol ?? '', l.port ?? ''].filter(Boolean).join(':'))
    if (l.label) meta.push(`"${l.label.replace(/"/g, '\\"')}"`)
    const suffix = meta.length ? ` : ${meta.join(' ')}` : ''
    out.push(`${quoteIfNeeded(from.name)} ${op} ${quoteIfNeeded(to.name)}${suffix}`)
  }

  return out.join('\n').trim() + '\n'
}
