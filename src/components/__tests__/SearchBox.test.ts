// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import SearchBox from '../panels/SearchBox.vue'
import { useDocumentStore } from '../../core/documentStore'
import { registerDocuments } from '../../documents'
import { useArchStore } from '../../documents/architecture/archStore'

function setup() {
  const pinia = createPinia()
  setActivePinia(pinia)
  registerDocuments()
  const shell = useDocumentStore()
  shell.activeId = 'architecture'
  const arch = useArchStore()
  arch.reset()
  const zone = arch.addZone({ name: 'DMZ', kind: 'dmz' })
  arch.addNode({
    name: 'Bastion',
    zoneId: zone.id,
    icon: 'firewall',
    ip: '10.0.1.50',
    ports: '22,443',
    os: 'Debian 12',
    services: ['OpenSSH', 'Fail2ban'],
    notes: 'Accès administrateur',
  })
  arch.addNode({
    name: '10.0.1.50-backup',
    zoneId: zone.id,
    icon: 'server',
    ip: '10.0.2.99',
  })
  const w = mount(SearchBox, { attachTo: document.body, global: { plugins: [pinia] } })
  return { w }
}

describe('SearchBox', () => {
  beforeEach(() => localStorage.clear())

  it('trouve une machine par son IP, son OS, ses services ou ses notes', async () => {
    const { w } = setup()
    const input = w.find('input')
    await input.trigger('focus')

    for (const q of ['10.0.1.50', 'debian', 'openssh', 'administrateur', '22,443']) {
      await input.setValue(q)
      expect(w.text()).toContain('Bastion')
    }

    w.unmount()
  })

  it('classe les correspondances sur le nom avant celles sur les métadonnées', async () => {
    const { w } = setup()
    const input = w.find('input')
    await input.trigger('focus')
    await input.setValue('10.0.1.50')

    const options = w.findAll('[role="option"]')
    expect(options).toHaveLength(2)
    expect(options[0].text()).toContain('10.0.1.50-backup')
    expect(options[1].text()).toContain('Bastion')

    w.unmount()
  })
})
