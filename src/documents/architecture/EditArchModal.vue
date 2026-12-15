<script setup lang="ts">
import { computed, ref } from 'vue'
import { Trash2 } from 'lucide-vue-next'
import BaseModal from '../../components/modals/BaseModal.vue'
import CardColorField from './CardColorField.vue'
import { useArchStore } from './archStore'
import { NODE_BADGE_COMPONENTS, NODE_ICON_COMPONENTS } from './icons'
import {
  LINK_DIRECTIONS,
  LINK_DIRECTION_LABEL,
  NODE_BADGES,
  NODE_BADGE_LABEL,
  NODE_ICONS,
  NODE_ICON_LABEL,
  ZONE_KINDS,
  ZONE_LABEL,
  type LinkDirection,
  type NodeBadge,
  type NodeIcon,
  type ZoneKind,
} from './model'

const store = useArchStore()
const key = store.editing ?? ''

const mode = key === 'doc' ? 'doc' : key.startsWith('node:') ? 'node' : key.startsWith('zone:') ? 'zone' : key.startsWith('link:') ? 'link' : 'none'
const targetId = key.includes(':') ? key.slice(key.indexOf(':') + 1) : ''

const node = mode === 'node' ? store.doc.nodes.find((n) => n.id === targetId) : undefined
const zone = mode === 'zone' ? store.doc.zones.find((z) => z.id === targetId) : undefined
const link = mode === 'link' ? store.doc.links.find((l) => l.id === targetId) : undefined

// Réglages généraux
const docTitle = ref(store.doc.title ?? '')

// Machine
const nodeName = ref(node?.name ?? '')
const nodeZoneId = ref(node?.zoneId ?? '')
const nodeIcon = ref<NodeIcon>(node?.icon ?? 'server')
const nodeBadge = ref<NodeBadge>(node?.badge ?? 'none')
const nodeIp = ref(node?.ip ?? '')
const nodePorts = ref(node?.ports ?? '')
const nodeOs = ref(node?.os ?? '')
const nodeServices = ref((node?.services ?? []).join(', '))
const nodeNotes = ref(node?.notes ?? '')
const nodeColor = ref(node?.color ?? '')

// Zone
const zoneName = ref(zone?.name ?? '')
const zoneKind = ref<ZoneKind>(zone?.kind ?? 'server')
const zoneParentId = ref(zone?.parentZoneId ?? '')
const zoneIp = ref(zone?.ip ?? '')
const zoneOs = ref(zone?.os ?? '')
const zoneNotes = ref(zone?.notes ?? '')
const zoneColor = ref(zone?.color ?? '')

const availableParentZones = computed(() => {
  if (!zone) return []
  const excluded = new Set<string>([zone.id])
  let added = true
  while (added) {
    added = false
    for (const z of store.doc.zones) {
      if (z.parentZoneId && excluded.has(z.parentZoneId) && !excluded.has(z.id)) {
        excluded.add(z.id)
        added = true
      }
    }
  }
  return store.doc.zones.filter((z) => !excluded.has(z.id))
})

// Flux
const linkFrom = ref(link?.from ?? '')
const linkTo = ref(link?.to ?? '')
const linkDirection = ref<LinkDirection>(link?.direction ?? 'outbound')
const linkProtocol = ref(link?.protocol ?? '')
const linkPort = ref(link?.port ?? '')
const linkLabel = ref(link?.label ?? '')
const linkDashed = ref(link?.dashed ?? false)

const modalTitle = computed(() => {
  if (mode === 'doc') return 'Réglages du schéma'
  if (mode === 'node') return 'Modifier la machine'
  if (mode === 'zone') return 'Modifier la zone'
  if (mode === 'link') return 'Modifier le flux'
  return ''
})

const canSave = computed(() => {
  if (mode === 'node') return !!nodeName.value.trim()
  if (mode === 'zone') return !!zoneName.value.trim()
  if (mode === 'link') return !!linkFrom.value && !!linkTo.value
  return true
})

function close() {
  store.editing = null
}

function save() {
  if (!canSave.value) return
  if (mode === 'doc') {
    store.commit({ ...store.doc, title: docTitle.value.trim() || undefined })
  } else if (mode === 'node' && node) {
    const services = nodeServices.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    store.updateNode(node.id, {
      name: nodeName.value.trim(),
      zoneId: nodeZoneId.value || undefined,
      icon: nodeIcon.value,
      badge: nodeBadge.value,
      ip: nodeIp.value.trim() || undefined,
      ports: nodePorts.value.trim() || undefined,
      os: nodeOs.value.trim() || undefined,
      services: services.length ? services : undefined,
      notes: nodeNotes.value.trim() || undefined,
      color: nodeColor.value || undefined,
    })
  } else if (mode === 'zone' && zone) {
    store.updateZone(zone.id, {
      name: zoneName.value.trim(),
      kind: zoneKind.value,
      parentZoneId: zoneParentId.value || undefined,
      ip: zoneIp.value.trim() || undefined,
      os: zoneOs.value.trim() || undefined,
      notes: zoneNotes.value.trim() || undefined,
      color: zoneColor.value || undefined,
    })
  } else if (mode === 'link' && link) {
    store.updateLink(link.id, {
      from: linkFrom.value,
      to: linkTo.value,
      direction: linkDirection.value,
      protocol: linkProtocol.value.trim() || undefined,
      port: linkPort.value.trim() || undefined,
      label: linkLabel.value.trim() || undefined,
      dashed: linkDashed.value,
    })
  }
  close()
}

function remove() {
  if (mode === 'node' && node) store.selection = [node.id]
  else if (mode === 'zone' && zone) store.selection = [zone.id]
  else if (mode === 'link' && link) store.selection = [link.id]
  store.removeSelection()
  close()
}
</script>

<template>
  <BaseModal :title="modalTitle" @close="close">
    <form v-if="mode === 'doc'" class="space-y-4" @submit.prevent="save">
      <label class="block text-sm">
        <span class="font-medium text-slate-700">Titre du schéma</span>
        <input v-model="docTitle" type="text" placeholder="Ex : Architecture Web 3-tiers" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
      </label>
    </form>

    <form v-else-if="mode === 'node'" class="space-y-3.5" @submit.prevent="save">
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Nom de la machine</span>
          <input v-model="nodeName" type="text" required class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Zone</span>
          <select v-model="nodeZoneId" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <option value="">Aucune zone</option>
            <option v-for="z in store.doc.zones" :key="z.id" :value="z.id">{{ z.name }}</option>
          </select>
        </label>
      </div>

      <div>
        <span class="block text-sm font-medium text-slate-700">Logo de la machine</span>
        <div class="mt-1.5 grid grid-cols-4 gap-1.5">
          <button
            v-for="ic in NODE_ICONS"
            :key="ic"
            type="button"
            class="flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs transition-colors"
            :class="nodeIcon === ic ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700' : 'border-slate-200 hover:bg-slate-50'"
            @click="nodeIcon = ic"
          >
            <component :is="NODE_ICON_COMPONENTS[ic]" :size="14" />
            <span class="truncate">{{ NODE_ICON_LABEL[ic] }}</span>
          </button>
        </div>
      </div>

      <div>
        <span class="block text-sm font-medium text-slate-700">Image secondaire (badge)</span>
        <div class="mt-1.5 grid grid-cols-4 gap-1.5">
          <button
            v-for="bg in NODE_BADGES"
            :key="bg"
            type="button"
            class="flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs transition-colors"
            :class="nodeBadge === bg ? 'border-amber-500 bg-amber-50 font-semibold text-amber-800' : 'border-slate-200 hover:bg-slate-50'"
            @click="nodeBadge = bg"
          >
            <component :is="NODE_BADGE_COMPONENTS[bg]" v-if="bg !== 'none'" :size="13" />
            <span class="truncate">{{ NODE_BADGE_LABEL[bg] }}</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-3">
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Adresse IP / CIDR</span>
          <input v-model="nodeIp" type="text" placeholder="10.0.1.10" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm" />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Ports exposés</span>
          <input v-model="nodePorts" type="text" placeholder="80, 443" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm" />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-slate-700">OS / Système</span>
          <input v-model="nodeOs" list="arch-os-list" type="text" placeholder="Ubuntu 24.04" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <datalist id="arch-os-list">
            <option value="Ubuntu 24.04" />
            <option value="Debian 12" />
            <option value="Alpine Linux" />
            <option value="RHEL 9" />
            <option value="Windows Server 2022" />
            <option value="Windows 11" />
            <option value="macOS" />
          </datalist>
        </label>
      </div>

      <label class="block text-sm">
        <span class="font-medium text-slate-700">Services (séparés par des virgules)</span>
        <input v-model="nodeServices" type="text" placeholder="Nginx, Node.js, PostgreSQL" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
      </label>

      <label class="block text-sm">
        <span class="font-medium text-slate-700">Notes</span>
        <input v-model="nodeNotes" type="text" placeholder="Rôle ou précision…" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
      </label>

      <CardColorField v-model="nodeColor" label="Couleur de la carte" fallback="#dbeafe" />
    </form>

    <form v-else-if="mode === 'zone'" class="space-y-3.5" @submit.prevent="save">
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Nom de la zone</span>
          <input v-model="zoneName" type="text" required class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Type de zone</span>
          <select v-model="zoneKind" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <option v-for="k in ZONE_KINDS" :key="k" :value="k">{{ ZONE_LABEL[k] }}</option>
          </select>
        </label>
      </div>

      <label class="block text-sm">
        <span class="font-medium text-slate-700">Zone parente (optionnel)</span>
        <select v-model="zoneParentId" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm">
          <option value="">Aucune (zone racine)</option>
          <option v-for="pz in availableParentZones" :key="pz.id" :value="pz.id">{{ pz.name }}</option>
        </select>
      </label>

      <div class="grid grid-cols-2 gap-3">
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Adresse IP (si hôte / hyperviseur)</span>
          <input v-model="zoneIp" type="text" placeholder="10.0.0.10" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm" />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-slate-700">OS / Hyperviseur</span>
          <input v-model="zoneOs" list="arch-host-os-list" type="text" placeholder="Proxmox VE 8" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
          <datalist id="arch-host-os-list">
            <option value="Proxmox VE 8" />
            <option value="VMware ESXi 8" />
            <option value="Hyper-V" />
            <option value="KVM / QEMU" />
            <option value="XCP-ng" />
          </datalist>
        </label>
      </div>

      <label class="block text-sm">
        <span class="font-medium text-slate-700">Notes</span>
        <input v-model="zoneNotes" type="text" placeholder="Ex : 64 Go RAM, 2×10 GbE…" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
      </label>

      <CardColorField v-model="zoneColor" label="Couleur de la zone" fallback="#6366f1" />
    </form>

    <form v-else-if="mode === 'link'" class="space-y-3.5" @submit.prevent="save">
      <div class="grid grid-cols-2 gap-3">
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Source</span>
          <select v-model="linkFrom" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <option v-for="n in store.doc.nodes" :key="n.id" :value="n.id">{{ n.name }}</option>
          </select>
        </label>
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Destination</span>
          <select v-model="linkTo" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <option v-for="n in store.doc.nodes" :key="n.id" :value="n.id">{{ n.name }}</option>
          </select>
        </label>
      </div>

      <label class="block text-sm">
        <span class="font-medium text-slate-700">Sens du trafic</span>
        <select v-model="linkDirection" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm">
          <option v-for="d in LINK_DIRECTIONS" :key="d" :value="d">{{ LINK_DIRECTION_LABEL[d] }}</option>
        </select>
      </label>

      <div class="grid grid-cols-2 gap-3">
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Protocole</span>
          <input v-model="linkProtocol" type="text" placeholder="HTTPS, SQL, SSH…" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
        </label>
        <label class="block text-sm">
          <span class="font-medium text-slate-700">Port</span>
          <input v-model="linkPort" type="text" placeholder="443, 5432…" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm" />
        </label>
      </div>

      <label class="block text-sm">
        <span class="font-medium text-slate-700">Libellé du flux</span>
        <input v-model="linkLabel" type="text" placeholder="Ex : Requêtes API, Réplication…" class="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" />
      </label>

      <label class="flex items-center gap-2 text-sm text-slate-700">
        <input v-model="linkDashed" type="checkbox" class="rounded border-slate-300" />
        <span>Trait en pointillés (flux asynchrone / administration)</span>
      </label>
    </form>

    <template #footer>
      <div class="flex w-full items-center justify-between">
        <button
          v-if="mode !== 'doc'"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-md border border-rose-200 px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-50"
          @click="remove"
        >
          <Trash2 :size="14" />
          Supprimer
        </button>
        <span v-else />
        <div class="flex items-center gap-2">
          <button type="button" class="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50" @click="close">
            Annuler
          </button>
          <button
            type="button"
            :disabled="!canSave"
            class="rounded-md bg-indigo-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            @click="save"
          >
            Enregistrer
          </button>
        </div>
      </div>
    </template>
  </BaseModal>
</template>
