// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useSchemaStore } from '../../../stores/schemaStore'
import EditArchModal from '../EditArchModal.vue'
import { useArchStore } from '../archStore'
import { archToDockerCompose, archToMatrixCsv, archToMatrixMarkdown, archToMermaid, archToPlantUml } from '../exports'
import { sanitizeArchitecture } from '../model'
import { formatArchText, parseArchText } from '../text'

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('architecture text DSL', () => {
  it('parse les zones, machines (logo, badge, IP, ports, services) et flux entrant/sortant', () => {
    const src = `title Mon Infra
zone DMZ (dmz) {
  node Proxy [firewall:lock] @"Debian 12" 10.0.1.10 :80,443 (Nginx, TLS)
}
zone Serveur (server) {
  node BDD [server:database] 10.0.2.20 :5432 (PostgreSQL)
}
Proxy -> BDD : SQL:5432 "Requêtes"
BDD -> Proxy : TCP:5432 "Réponses"
`
    const { doc, errors } = parseArchText(src)
    expect(errors).toEqual([])
    expect(doc.title).toBe('Mon Infra')
    expect(doc.zones).toHaveLength(2)
    expect(doc.zones[0]).toMatchObject({ name: 'DMZ', kind: 'dmz' })
    expect(doc.nodes).toHaveLength(2)
    expect(doc.nodes[0]).toMatchObject({
      name: 'Proxy',
      icon: 'firewall',
      badge: 'lock',
      os: 'Debian 12',
      ip: '10.0.1.10',
      ports: '80,443',
      services: ['Nginx', 'TLS'],
    })
    expect(doc.links).toHaveLength(2)
    expect(doc.links[0]).toMatchObject({ direction: 'outbound', protocol: 'SQL', port: '5432', label: 'Requêtes' })

    const formatted = formatArchText(doc)
    const reparsed = parseArchText(formatted)
    expect(reparsed.errors).toEqual([])
    expect(reparsed.doc.nodes).toHaveLength(2)
    expect(reparsed.doc.links).toHaveLength(2)
  })

  it('signale les erreurs de syntaxe et les zones non fermées', () => {
    const { errors } = parseArchText('zone DMZ (dmz) {\n  ligne invalide')
    expect(errors.length).toBeGreaterThanOrEqual(2)
  })

  it('conserve les positions existantes lors de la ré-analyse du texte', () => {
    const first = parseArchText('node API [server] 10.0.0.1').doc
    first.nodes[0].x = 420
    first.nodes[0].y = 310
    const second = parseArchText('node API [server:database] 10.0.0.1 :8080', first).doc
    expect(second.nodes[0].x).toBe(420)
    expect(second.nodes[0].y).toBe(310)
    expect(second.nodes[0].badge).toBe('database')
  })
})

describe('architecture exports', () => {
  const sample = parseArchText(`title Web App
zone DMZ (dmz) {
  node Web [server:internet] 10.0.1.1 :80,443 (Nginx)
}
zone Serveur (server) {
  node DB [server:database] 10.0.2.2 :5432 (PostgreSQL)
}
Web -> DB : SQL:5432 "Lecture"
`).doc

  it('génère un diagramme Mermaid flowchart avec subgraph', () => {
    const mmd = archToMermaid(sample)
    expect(mmd).toContain('flowchart LR')
    expect(mmd).toContain('subgraph Z1["DMZ"]')
    expect(mmd).toContain('|"SQL:5432 Lecture"|')
  })

  it('génère un diagramme PlantUML', () => {
    const puml = archToPlantUml(sample)
    expect(puml).toContain('@startuml')
    expect(puml).toContain('package "DMZ"')
    expect(puml).toContain('database "DB')
  })

  it('génère la matrice des flux en Markdown et CSV', () => {
    const md = archToMatrixMarkdown(sample)
    expect(md).toContain('| Web | DMZ | 10.0.1.1 | DB | Serveur | 10.0.2.2 |')
    expect(md).toContain('| SQL | 5432 | Lecture |')

    const csv = archToMatrixCsv(sample)
    expect(csv).toContain('Source;Zone source;IP source;Destination')
    expect(csv).toContain('Web;DMZ;10.0.1.1;DB;Serveur;10.0.2.2;')
  })

  it('génère un docker-compose.yml valide', () => {
    const yml = archToDockerCompose(sample)
    expect(yml).toContain('services:')
    expect(yml).toContain('nginx:alpine')
    expect(yml).toContain('postgres:16-alpine')
    expect(yml).toContain('5432:5432')
    expect(yml).toContain('networks:')
  })
})

describe('architecture store & validation', () => {
  it('refuse un JSON malformé', () => {
    expect(() => sanitizeArchitecture({ foo: 1 })).toThrow()
  })

  it('ajoute des zones, machines, flux et importe depuis le MCD', () => {
    const mcd = useSchemaStore()
    mcd.reset()
    const e1 = mcd.addEntity(0, 0)
    e1.name = 'Client'
    const e2 = mcd.addEntity(200, 0)
    e2.name = 'Commande'

    const store = useArchStore()
    store.reset()
    expect(store.doc.nodes).toHaveLength(0)

    const z = store.addZone({ name: 'DMZ', kind: 'dmz' })
    const n1 = store.addNode({ name: 'Proxy', zoneId: z.id, icon: 'firewall', badge: 'lock' })
    const n2 = store.addNode({ name: 'API', zoneId: z.id, icon: 'server' })
    store.addLink(n1.id, n2.id, { protocol: 'HTTPS', port: '443' })

    expect(store.doc.zones).toHaveLength(1)
    expect(store.doc.nodes).toHaveLength(2)
    expect(store.doc.links).toHaveLength(1)

    expect(store.importFromMcd()).toBe(true)
    const db = store.doc.nodes.find((n) => n.name === 'BDD_Principale')
    expect(db).toBeDefined()
    expect(db?.badge).toBe('database')
    expect(db?.services).toContain('Client')
    expect(db?.services).toContain('Commande')
  })

  it('indexe IP, ports, OS, services et notes dans searchIndex', () => {
    const store = useArchStore()
    store.reset()
    const z = store.addZone({ name: 'Prod', kind: 'server' })
    store.addNode({
      name: 'Web01',
      zoneId: z.id,
      icon: 'server',
      badge: 'internet',
      ip: '192.168.10.25',
      ports: '80,443',
      os: 'Ubuntu 24.04',
      services: ['Nginx', 'Certbot'],
      notes: 'Reverse proxy frontal',
    })

    const hits = store.searchIndex()
    const nodeHit = hits.find((h) => h.label === 'Web01')
    expect(nodeHit).toBeDefined()
    expect(nodeHit?.context).toContain('192.168.10.25')
    expect(nodeHit?.context).toContain(':80,443')
    expect(nodeHit?.keywords).toContain('192.168.10.25')
    expect(nodeHit?.keywords).toContain('Ubuntu 24.04')
    expect(nodeHit?.keywords).toContain('Nginx')
    expect(nodeHit?.keywords).toContain('Reverse proxy frontal')
  })

  it('supporte les zones imbriquées (hôte physique + VMs), l’OS/IP de zone et le déplacement groupé', () => {
    const src = `zone "Salle Serveurs" (server) {
  zone Proxmox-01 (host) @"Proxmox VE 8" 10.0.0.10 {
    node VM-Web [vm] @"Debian 12" 10.0.1.20 :80,443 (Nginx)
    node VM-BDD [vm:database] @"Ubuntu 24.04" 10.0.1.21 :5432 (PostgreSQL)
  }
}
VM-Web -> VM-BDD : SQL:5432 "Requêtes"
`
    const { doc, errors } = parseArchText(src)
    expect(errors).toEqual([])
    expect(doc.zones).toHaveLength(2)
    const [rack, host] = doc.zones
    expect(host.kind).toBe('host')
    expect(host.parentZoneId).toBe(rack.id)
    expect(host.os).toBe('Proxmox VE 8')
    expect(host.ip).toBe('10.0.0.10')
    expect(doc.nodes[0].icon).toBe('vm')
    expect(doc.nodes[0].zoneId).toBe(host.id)

    const formatted = formatArchText(doc)
    expect(formatted).toContain('zone "Proxmox-01" (host) @"Proxmox VE 8" 10.0.0.10 {')
    expect(parseArchText(formatted).errors).toEqual([])

    const store = useArchStore()
    store.importSchema(doc)
    const oldHostX = store.doc.zones[1].x
    const oldVmX = store.doc.nodes[0].x!
    store.moveZone(rack.id, rack.x + 100, rack.y)
    expect(store.doc.zones[1].x).toBe(oldHostX + 100)
    expect(store.doc.nodes[0].x).toBe(oldVmX + 100)

    const zoneHit = store.searchIndex().find((h) => h.label === 'Proxmox-01')
    expect(zoneHit?.keywords).toContain('Proxmox VE 8')
    expect(zoneHit?.keywords).toContain('10.0.0.10')
  })

  it('remplace une version en masse sur les champs choisis en une opération annulable', () => {
    const store = useArchStore()
    store.reset()
    const web1 = store.addNode({ name: 'Web1', os: 'Debian 11', services: ['Nginx 1.24', 'PHP 8.1'] })
    const web2 = store.addNode({ name: 'Web2', os: 'Debian 11', services: ['Nginx 1.24'] })
    const db = store.addNode({ name: 'DB', os: 'Ubuntu 22.04', services: ['PostgreSQL 15'] })

    const updated = store.bulkReplace('Debian 11', 'Debian 12', ['os'])
    expect(updated).toBe(2)
    expect(store.doc.nodes.find((n) => n.id === web1.id)?.os).toBe('Debian 12')
    expect(store.doc.nodes.find((n) => n.id === web2.id)?.os).toBe('Debian 12')
    expect(store.doc.nodes.find((n) => n.id === db.id)?.os).toBe('Ubuntu 22.04')

    const srvUpdated = store.bulkReplace('1.24', '1.26', ['services'], [web1.id])
    expect(srvUpdated).toBe(1)
    expect(store.doc.nodes.find((n) => n.id === web1.id)?.services).toEqual(['Nginx 1.26', 'PHP 8.1'])
    expect(store.doc.nodes.find((n) => n.id === web2.id)?.services).toEqual(['Nginx 1.24'])
  })

  it('valide et conserve les couleurs personnalisées des machines et des zones', () => {
    const sanitized = sanitizeArchitecture({
      zones: [{ id: 'z1', name: 'DMZ', kind: 'dmz', color: '#1e293b', x: 0, y: 0, width: 300, height: 200 }],
      nodes: [
        { id: 'n1', name: 'API', icon: 'server', color: '#dbeafe' },
        { id: 'n2', name: 'Bad', icon: 'server', color: 'not-a-hex' },
      ],
      links: [],
    })
    expect(sanitized.zones[0].color).toBe('#1e293b')
    expect(sanitized.nodes[0].color).toBe('#dbeafe')
    expect(sanitized.nodes[1].color).toBeUndefined()

    const reparsed = parseArchText('zone DMZ (dmz) {\n  node API [server] :8080\n}', sanitized).doc
    expect(reparsed.zones[0].color).toBe('#1e293b')
    expect(reparsed.nodes[0].color).toBe('#dbeafe')
  })

  it('permet de choisir et réinitialiser la couleur via le color picker dans EditArchModal', async () => {
    document.body.innerHTML = ''
    const store = useArchStore()
    store.reset()
    const z = store.addZone({ name: 'DMZ', kind: 'dmz' })
    const n = store.addNode({ name: 'Proxy', zoneId: z.id })

    store.editing = `node:${n.id}`
    const wNode = mount(EditArchModal, { attachTo: document.body })
    const nodePicker = document.body.querySelector<HTMLInputElement>('input[type="color"]')!
    nodePicker.value = '#1e293b'
    nodePicker.dispatchEvent(new Event('input'))
    await nextTick()
    const saveBtn = [...document.body.querySelectorAll('button')].find((b) => b.textContent?.includes('Enregistrer'))!
    saveBtn.click()
    await nextTick()
    expect(store.doc.nodes.find((x) => x.id === n.id)?.color).toBe('#1e293b')
    wNode.unmount()

    document.body.innerHTML = ''
    store.editing = `zone:${z.id}`
    const wZone = mount(EditArchModal, { attachTo: document.body })
    const zonePicker = document.body.querySelector<HTMLInputElement>('input[type="color"]')!
    zonePicker.value = '#0f766e'
    zonePicker.dispatchEvent(new Event('input'))
    await nextTick()
    const saveZoneBtn = [...document.body.querySelectorAll('button')].find((b) => b.textContent?.includes('Enregistrer'))!
    saveZoneBtn.click()
    await nextTick()
    expect(store.doc.zones.find((x) => x.id === z.id)?.color).toBe('#0f766e')
    wZone.unmount()
  })
})
