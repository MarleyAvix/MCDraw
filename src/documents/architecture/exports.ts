import { stringify as stringifyYaml } from 'yaml'
import type { ArchDocument, ArchLink, ArchNode } from './model'

const safeId = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, '_')
const escLabel = (s: string) => s.replace(/"/g, "'")

function nodeCaption(n: ArchNode): string {
  const lines = [n.name]
  if (n.ip) lines.push(n.ip)
  if (n.ports) lines.push(`:${n.ports}`)
  if (n.services?.length) lines.push(n.services.join(', '))
  return escLabel(lines.join('\\n'))
}

function linkCaption(l: ArchLink): string {
  const protoPort = [l.protocol, l.port ? `:${l.port}` : ''].filter(Boolean).join('')
  return escLabel([protoPort, l.label].filter(Boolean).join(' '))
}

/** Export Mermaid `flowchart LR` avec sous-graphes par zone. */
export function archToMermaid(doc: ArchDocument): string {
  const lines: string[] = ['flowchart LR']
  if (doc.title) lines.unshift(`---`, `title: ${doc.title}`, `---`)

  const nodeIds = new Map(doc.nodes.map((n, i) => [n.id, `N${i + 1}_${safeId(n.name)}`]))

  const renderNode = (n: ArchNode, indent: string) => {
    const id = nodeIds.get(n.id)!
    const cap = nodeCaption(n)
    if (n.badge === 'database') return `${indent}${id}[("${cap}")]`
    if (n.icon === 'cloud') return `${indent}${id}(("${cap}"))`
    return `${indent}${id}["${cap}"]`
  }

  for (let zi = 0; zi < doc.zones.length; zi++) {
    const z = doc.zones[zi]
    lines.push(`  subgraph Z${zi + 1}["${escLabel(z.name)}"]`)
    for (const n of doc.nodes.filter((x) => x.zoneId === z.id)) {
      lines.push(renderNode(n, '    '))
    }
    lines.push('  end')
  }

  for (const n of doc.nodes.filter((x) => !x.zoneId)) {
    lines.push(renderNode(n, '  '))
  }

  for (const l of doc.links) {
    const from = nodeIds.get(l.from)
    const to = nodeIds.get(l.to)
    if (!from || !to) continue
    const cap = linkCaption(l)
    const labelPart = cap ? `|"${cap}"|` : ''
    if (l.direction === 'bidirectional') {
      lines.push(`  ${from} ${l.dashed ? '<-.->' : '<-->'}${labelPart} ${to}`)
    } else if (l.direction === 'inbound') {
      lines.push(`  ${to} ${l.dashed ? '-.->' : '-->'}${labelPart} ${from}`)
    } else {
      lines.push(`  ${from} ${l.dashed ? '-.->' : '-->'}${labelPart} ${to}`)
    }
  }

  return lines.join('\n') + '\n'
}

/** Export PlantUML (diagramme de déploiement). */
export function archToPlantUml(doc: ArchDocument): string {
  const lines: string[] = ['@startuml']
  if (doc.title) lines.push(`title ${doc.title}`)

  const nodeIds = new Map(doc.nodes.map((n, i) => [n.id, `N${i + 1}_${safeId(n.name)}`]))
  const renderNode = (n: ArchNode, indent: string) => {
    const id = nodeIds.get(n.id)!
    const kw = n.badge === 'database' ? 'database' : n.icon === 'cloud' ? 'cloud' : 'node'
    const details = [n.name, n.ip, n.ports ? `:${n.ports}` : '', n.services?.join(', ')].filter(Boolean).join('\\n')
    return `${indent}${kw} "${escLabel(details)}" as ${id}`
  }

  for (const z of doc.zones) {
    lines.push(`package "${escLabel(z.name)}" {`)
    for (const n of doc.nodes.filter((x) => x.zoneId === z.id)) {
      lines.push(renderNode(n, '  '))
    }
    lines.push('}')
  }

  for (const n of doc.nodes.filter((x) => !x.zoneId)) {
    lines.push(renderNode(n, ''))
  }

  for (const l of doc.links) {
    const from = nodeIds.get(l.from)
    const to = nodeIds.get(l.to)
    if (!from || !to) continue
    const cap = linkCaption(l)
    const arrow =
      l.direction === 'bidirectional'
        ? l.dashed
          ? '<..>'
          : '<-->'
        : l.direction === 'inbound'
          ? l.dashed
            ? '<..'
            : '<--'
          : l.dashed
            ? '..>'
            : '-->'
    lines.push(`${from} ${arrow} ${to}${cap ? ` : ${cap}` : ''}`)
  }

  lines.push('@enduml')
  return lines.join('\n') + '\n'
}

interface FlowRow {
  source: string
  sourceZone: string
  sourceIp: string
  target: string
  targetZone: string
  targetIp: string
  direction: string
  protocol: string
  port: string
  label: string
}

function buildFlowRows(doc: ArchDocument): FlowRow[] {
  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]))
  const zoneMap = new Map(doc.zones.map((z) => [z.id, z.name]))
  const rows: FlowRow[] = []

  for (const l of doc.links) {
    const src = nodeMap.get(l.from)
    const dst = nodeMap.get(l.to)
    if (!src || !dst) continue
    const dir = l.direction === 'bidirectional' ? 'Bidirectionnel (↔)' : l.direction === 'inbound' ? 'Entrant (←)' : 'Sortant (→)'
    rows.push({
      source: src.name,
      sourceZone: (src.zoneId && zoneMap.get(src.zoneId)) || '—',
      sourceIp: src.ip || '—',
      target: dst.name,
      targetZone: (dst.zoneId && zoneMap.get(dst.zoneId)) || '—',
      targetIp: dst.ip || '—',
      direction: dir,
      protocol: l.protocol || '—',
      port: l.port || '—',
      label: l.label || '—',
    })
  }
  return rows
}

/** Matrice des flux / règles pare-feu en Markdown. */
export function archToMatrixMarkdown(doc: ArchDocument): string {
  const rows = buildFlowRows(doc)
  const title = doc.title ? `# Matrice des flux — ${doc.title}\n\n` : '# Matrice des flux réseau\n\n'
  const header =
    '| Source | Zone source | IP source | Destination | Zone dest. | IP dest. | Sens | Protocole | Port | Description |\n' +
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n'
  const body = rows
    .map(
      (r) =>
        `| ${r.source} | ${r.sourceZone} | ${r.sourceIp} | ${r.target} | ${r.targetZone} | ${r.targetIp} | ${r.direction} | ${r.protocol} | ${r.port} | ${r.label} |`,
    )
    .join('\n')
  return title + header + (body ? body + '\n' : '')
}

const csvEsc = (v: string) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** Matrice des flux / règles pare-feu en CSV (séparateur `;` pour Excel FR). */
export function archToMatrixCsv(doc: ArchDocument): string {
  const rows = buildFlowRows(doc)
  const head = ['Source', 'Zone source', 'IP source', 'Destination', 'Zone dest.', 'IP dest.', 'Sens', 'Protocole', 'Port', 'Description'].join(';')
  const lines = rows.map((r) =>
    [r.source, r.sourceZone, r.sourceIp, r.target, r.targetZone, r.targetIp, r.direction, r.protocol, r.port, r.label].map(csvEsc).join(';'),
  )
  return [head, ...lines].join('\n') + '\n'
}

/** Génère un squelette `docker-compose.yml` depuis les machines, ports, services et zones. */
export function archToDockerCompose(doc: ArchDocument): string {
  const zoneSlug = new Map<string, string>()
  const networks: Record<string, { driver: string }> = {}
  for (const z of doc.zones) {
    const netName = safeId(z.name.toLowerCase()) || z.id
    zoneSlug.set(z.id, netName)
    networks[netName] = { driver: 'bridge' }
  }

  const services: Record<string, Record<string, unknown>> = {}
  for (const n of doc.nodes) {
    const svcName = safeId(n.name.toLowerCase()) || n.id
    const primaryService = n.services?.[0]?.toLowerCase() ?? ''
    const image =
      n.badge === 'database' || primaryService.includes('postgres')
        ? 'postgres:16-alpine'
        : primaryService.includes('mysql')
          ? 'mysql:8'
          : primaryService.includes('redis')
            ? 'redis:7-alpine'
            : primaryService.includes('nginx')
              ? 'nginx:alpine'
              : primaryService.includes('node')
                ? 'node:22-alpine'
                : 'alpine:latest'

    const entry: Record<string, unknown> = {
      image,
      container_name: svcName,
    }

    if (n.ports) {
      const portList = n.ports
        .split(',')
        .map((p) => p.trim())
        .filter((p) => /^\d+$/.test(p))
        .map((p) => `${p}:${p}`)
      if (portList.length) entry.ports = portList
    }

    if (n.zoneId && zoneSlug.has(n.zoneId)) {
      entry.networks = [zoneSlug.get(n.zoneId)!]
    }

    const deps = doc.links
      .filter((l) => l.from === n.id && l.direction !== 'inbound')
      .map((l) => doc.nodes.find((x) => x.id === l.to))
      .filter((x): x is ArchNode => Boolean(x))
      .map((x) => safeId(x.name.toLowerCase()))
    if (deps.length) entry.depends_on = [...new Set(deps)]

    services[svcName] = entry
  }

  const compose: Record<string, unknown> = { services }
  if (Object.keys(networks).length) compose.networks = networks
  return stringifyYaml(compose)
}
