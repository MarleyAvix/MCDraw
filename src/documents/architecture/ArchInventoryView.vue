<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUpRight, Pencil, Replace, Search } from 'lucide-vue-next'
import { useArchStore } from './archStore'
import {
  NODE_ICONS,
  NODE_ICON_LABEL,
  ZONE_KINDS,
  ZONE_LABEL,
  type ArchNode,
  type ArchZone,
  type NodeIcon,
  type ZoneKind,
} from './model'

type ReplaceField = 'os' | 'services' | 'notes' | 'ip' | 'ports'

const store = useArchStore()

const filterText = ref('')
const filterZone = ref('')
const filterScope = ref<'all' | 'nodes' | 'zones'>('all')
const selectedIds = ref<string[]>([])

const showReplace = ref(false)
const findQuery = ref('')
const replaceWith = ref('')
const replaceFields = ref<ReplaceField[]>(['os', 'services'])
const replaceStatus = ref<string | null>(null)

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const zoneNameMap = computed(() => new Map(store.doc.zones.map((z) => [z.id, z.name])))

const filteredNodes = computed(() => {
  if (filterScope.value === 'zones') return []
  const q = norm(filterText.value.trim())
  return store.doc.nodes.filter((n) => {
    if (filterZone.value === '__none__' && n.zoneId) return false
    if (filterZone.value && filterZone.value !== '__none__' && n.zoneId !== filterZone.value) return false
    if (!q) return true
    const haystack = [
      n.name,
      NODE_ICON_LABEL[n.icon],
      n.zoneId ? zoneNameMap.value.get(n.zoneId) : '',
      n.os,
      n.ip,
      n.ports,
      ...(n.services ?? []),
      n.notes,
    ]
      .filter(Boolean)
      .join(' ')
    return norm(haystack).includes(q)
  })
})

const filteredZones = computed(() => {
  if (filterScope.value === 'nodes') return []
  const q = norm(filterText.value.trim())
  return store.doc.zones.filter((z) => {
    if (filterZone.value === '__none__') return false
    if (filterZone.value && z.id !== filterZone.value && z.parentZoneId !== filterZone.value) return false
    if (!q) return true
    const haystack = [
      z.name,
      ZONE_LABEL[z.kind],
      z.parentZoneId ? zoneNameMap.value.get(z.parentZoneId) : '',
      z.os,
      z.ip,
      z.notes,
    ]
      .filter(Boolean)
      .join(' ')
    return norm(haystack).includes(q)
  })
})

const selectedSet = computed(() => new Set(selectedIds.value))
const allFilteredSelected = computed(
  () => filteredNodes.value.length > 0 && filteredNodes.value.every((n) => selectedSet.value.has(n.id)),
)

function toggleAll() {
  if (allFilteredSelected.value) {
    const visible = new Set(filteredNodes.value.map((n) => n.id))
    selectedIds.value = selectedIds.value.filter((id) => !visible.has(id))
  } else {
    const merged = new Set([...selectedIds.value, ...filteredNodes.value.map((n) => n.id)])
    selectedIds.value = [...merged]
  }
}

function toggleOne(id: string) {
  selectedIds.value = selectedSet.value.has(id)
    ? selectedIds.value.filter((x) => x !== id)
    : [...selectedIds.value, id]
}

const targetNodeIds = computed(() => {
  const visibleIds = filteredNodes.value.map((n) => n.id)
  const checkedVisible = visibleIds.filter((id) => selectedSet.value.has(id))
  return checkedVisible.length ? checkedVisible : visibleIds
})

const matchCount = computed(() => {
  const q = findQuery.value.trim()
  if (!q || !replaceFields.value.length) return 0
  const targets = new Set(targetNodeIds.value)
  const fields = new Set(replaceFields.value)
  return store.doc.nodes.filter((n) => {
    if (!targets.has(n.id)) return false
    return (
      (fields.has('os') && n.os?.includes(q)) ||
      (fields.has('ip') && n.ip?.includes(q)) ||
      (fields.has('ports') && n.ports?.includes(q)) ||
      (fields.has('notes') && n.notes?.includes(q)) ||
      (fields.has('services') && n.services?.some((s) => s.includes(q)))
    )
  }).length
})

function toggleField(field: ReplaceField) {
  replaceFields.value = replaceFields.value.includes(field)
    ? replaceFields.value.filter((f) => f !== field)
    : [...replaceFields.value, field]
}

function runBulkReplace() {
  const count = store.bulkReplace(findQuery.value, replaceWith.value, replaceFields.value, targetNodeIds.value)
  replaceStatus.value = count > 0 ? `${count} machine(s) mise(s) à jour.` : 'Aucune correspondance.'
}

function updateNodeField(n: ArchNode, patch: Partial<ArchNode>) {
  store.updateNode(n.id, patch)
}

function updateNodeServices(n: ArchNode, raw: string) {
  const services = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  store.updateNode(n.id, { services: services.length ? services : undefined })
}

function updateZoneField(z: ArchZone, patch: Partial<ArchZone>) {
  store.updateZone(z.id, patch)
}

function focusOnDiagram(id: string) {
  store.view = 'diagram'
  store.selection = [id]
  store.flash(id)
}
</script>

<template>
  <div class="h-full overflow-auto bg-slate-50 px-6 pb-24 pt-16">
    <div class="mx-auto max-w-7xl space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-surface p-3.5 shadow-xs">
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="relative w-64">
            <Search :size="14" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              v-model="filterText"
              type="text"
              placeholder="Filtrer (OS, IP, service, nom…)"
              class="w-full rounded-md border border-slate-200 py-1.5 pl-8 pr-2.5 text-sm outline-none focus:border-indigo-600"
            />
          </div>

          <select v-model="filterZone" class="rounded-md border border-slate-200 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-600">
            <option value="">Toutes les zones</option>
            <option value="__none__">Sans zone</option>
            <option v-for="z in store.doc.zones" :key="z.id" :value="z.id">{{ z.name }}</option>
          </select>

          <select v-model="filterScope" class="rounded-md border border-slate-200 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-600">
            <option value="all">Machines & Zones</option>
            <option value="nodes">Machines uniquement</option>
            <option value="zones">Zones & Hôtes uniquement</option>
          </select>
        </div>

        <div class="flex items-center gap-3">
          <span class="text-xs text-slate-500">
            {{ filteredNodes.length }} machine(s) · {{ filteredZones.length }} zone(s)
          </span>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="showReplace ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 hover:bg-slate-100'"
            @click="showReplace = !showReplace; replaceStatus = null"
          >
            <Replace :size="14" />
            Changement de version
          </button>
        </div>
      </div>

      <div v-if="showReplace" class="rounded-xl border border-indigo-200 bg-surface p-4 shadow-xs">
        <div class="flex flex-wrap items-end gap-3">
          <label class="block text-xs">
            <span class="font-semibold text-slate-600">Rechercher</span>
            <input
              v-model="findQuery"
              type="text"
              placeholder="Ex : Debian 11 ou PHP 8.1"
              class="mt-1 w-52 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-600"
            />
          </label>
          <label class="block text-xs">
            <span class="font-semibold text-slate-600">Remplacer par</span>
            <input
              v-model="replaceWith"
              type="text"
              placeholder="Ex : Debian 12 ou PHP 8.3"
              class="mt-1 w-52 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-600"
            />
          </label>

          <div class="flex flex-wrap items-center gap-1.5 pb-1">
            <span class="mr-1 text-xs font-semibold text-slate-500">Champs :</span>
            <button
              v-for="f in ([['os', 'OS'], ['services', 'Services'], ['notes', 'Notes'], ['ip', 'IP'], ['ports', 'Ports']] as const)"
              :key="f[0]"
              type="button"
              class="rounded-md border px-2 py-1 text-xs font-medium transition-colors"
              :class="replaceFields.includes(f[0]) ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-500'"
              @click="toggleField(f[0])"
            >
              {{ f[1] }}
            </button>
          </div>

          <button
            type="button"
            :disabled="!findQuery.trim() || !matchCount"
            class="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-40"
            @click="runBulkReplace"
          >
            Appliquer ({{ matchCount }})
          </button>

          <span class="pb-1.5 text-xs text-slate-500">
            Cible : {{ selectedIds.length ? `${targetNodeIds.length} cochée(s)` : `${targetNodeIds.length} affichée(s)` }}
          </span>
          <span v-if="replaceStatus" class="pb-1.5 text-xs font-semibold text-emerald-600">{{ replaceStatus }}</span>
        </div>
      </div>

      <section v-if="filterScope !== 'zones'" class="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
        <div class="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <h2 class="text-sm font-bold text-slate-800">Machines & VMs ({{ filteredNodes.length }})</h2>
          <span class="text-xs text-slate-400">Modifications appliquées directement au schéma (Ctrl+Z pour annuler)</span>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-left text-xs">
            <thead class="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th class="w-8 px-3 py-2">
                  <input type="checkbox" :checked="allFilteredSelected" aria-label="Tout sélectionner" @change="toggleAll" />
                </th>
                <th class="px-2.5 py-2 font-semibold">Nom</th>
                <th class="px-2.5 py-2 font-semibold">Type</th>
                <th class="px-2.5 py-2 font-semibold">Zone / Hôte</th>
                <th class="px-2.5 py-2 font-semibold">OS / Version</th>
                <th class="px-2.5 py-2 font-semibold">Adresse IP</th>
                <th class="px-2.5 py-2 font-semibold">Ports</th>
                <th class="px-2.5 py-2 font-semibold">Services</th>
                <th class="px-2.5 py-2 font-semibold">Notes</th>
                <th class="w-20 px-2.5 py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              <tr v-for="n in filteredNodes" :key="n.id" class="hover:bg-slate-50/70">
                <td class="px-3 py-1.5">
                  <input type="checkbox" :checked="selectedSet.has(n.id)" :aria-label="`Sélectionner ${n.name}`" @change="toggleOne(n.id)" />
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="n.name"
                    type="text"
                    class="w-32 rounded border border-transparent bg-transparent px-1.5 py-1 font-semibold text-slate-800 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateNodeField(n, { name: ($event.target as HTMLInputElement).value.trim() || n.name })"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <select
                    :value="n.icon"
                    class="rounded border border-transparent bg-transparent px-1 py-1 text-slate-700 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateNodeField(n, { icon: ($event.target as HTMLSelectElement).value as NodeIcon })"
                  >
                    <option v-for="ic in NODE_ICONS" :key="ic" :value="ic">{{ NODE_ICON_LABEL[ic] }}</option>
                  </select>
                </td>
                <td class="px-2 py-1.5">
                  <select
                    :value="n.zoneId ?? ''"
                    class="max-w-36 rounded border border-transparent bg-transparent px-1 py-1 text-slate-700 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateNodeField(n, { zoneId: ($event.target as HTMLSelectElement).value || undefined })"
                  >
                    <option value="">Aucune</option>
                    <option v-for="z in store.doc.zones" :key="z.id" :value="z.id">{{ z.name }}</option>
                  </select>
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="n.os ?? ''"
                    list="inv-os-list"
                    placeholder="—"
                    class="w-32 rounded border border-transparent bg-transparent px-1.5 py-1 text-slate-800 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateNodeField(n, { os: ($event.target as HTMLInputElement).value.trim() || undefined })"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="n.ip ?? ''"
                    placeholder="—"
                    class="w-28 rounded border border-transparent bg-transparent px-1.5 py-1 font-mono text-slate-800 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateNodeField(n, { ip: ($event.target as HTMLInputElement).value.trim() || undefined })"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="n.ports ?? ''"
                    placeholder="—"
                    class="w-24 rounded border border-transparent bg-transparent px-1.5 py-1 font-mono text-slate-800 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateNodeField(n, { ports: ($event.target as HTMLInputElement).value.trim() || undefined })"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="(n.services ?? []).join(', ')"
                    placeholder="—"
                    class="w-44 rounded border border-transparent bg-transparent px-1.5 py-1 text-slate-800 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateNodeServices(n, ($event.target as HTMLInputElement).value)"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="n.notes ?? ''"
                    placeholder="—"
                    class="w-36 rounded border border-transparent bg-transparent px-1.5 py-1 text-slate-600 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateNodeField(n, { notes: ($event.target as HTMLInputElement).value.trim() || undefined })"
                  />
                </td>
                <td class="px-2.5 py-1.5 text-right">
                  <div class="inline-flex items-center gap-1">
                    <button
                      type="button"
                      title="Voir sur le schéma"
                      class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                      @click="focusOnDiagram(n.id)"
                    >
                      <ArrowUpRight :size="14" />
                    </button>
                    <button
                      type="button"
                      title="Ouvrir la fiche complète"
                      class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      @click="store.editing = `node:${n.id}`"
                    >
                      <Pencil :size="13" />
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="!filteredNodes.length">
                <td colspan="10" class="px-4 py-6 text-center text-xs italic text-slate-400">Aucune machine correspondante.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="filterScope !== 'nodes' && filteredZones.length" class="overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xs">
        <div class="border-b border-slate-200 px-4 py-2.5">
          <h2 class="text-sm font-bold text-slate-800">Zones & Hôtes physiques ({{ filteredZones.length }})</h2>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-left text-xs">
            <thead class="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th class="px-3 py-2 font-semibold">Nom</th>
                <th class="px-2.5 py-2 font-semibold">Type</th>
                <th class="px-2.5 py-2 font-semibold">Zone parente</th>
                <th class="px-2.5 py-2 font-semibold">OS / Hyperviseur</th>
                <th class="px-2.5 py-2 font-semibold">Adresse IP</th>
                <th class="px-2.5 py-2 font-semibold">Notes</th>
                <th class="w-20 px-2.5 py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              <tr v-for="z in filteredZones" :key="z.id" class="hover:bg-slate-50/70">
                <td class="px-3 py-1.5">
                  <input
                    :value="z.name"
                    type="text"
                    class="w-40 rounded border border-transparent bg-transparent px-1.5 py-1 font-semibold text-slate-800 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateZoneField(z, { name: ($event.target as HTMLInputElement).value.trim() || z.name })"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <select
                    :value="z.kind"
                    class="rounded border border-transparent bg-transparent px-1 py-1 text-slate-700 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateZoneField(z, { kind: ($event.target as HTMLSelectElement).value as ZoneKind })"
                  >
                    <option v-for="k in ZONE_KINDS" :key="k" :value="k">{{ ZONE_LABEL[k] }}</option>
                  </select>
                </td>
                <td class="px-2 py-1.5">
                  <select
                    :value="z.parentZoneId ?? ''"
                    class="max-w-40 rounded border border-transparent bg-transparent px-1 py-1 text-slate-700 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateZoneField(z, { parentZoneId: ($event.target as HTMLSelectElement).value || undefined })"
                  >
                    <option value="">Aucune</option>
                    <option v-for="pz in store.doc.zones.filter((x) => x.id !== z.id)" :key="pz.id" :value="pz.id">{{ pz.name }}</option>
                  </select>
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="z.os ?? ''"
                    placeholder="—"
                    class="w-36 rounded border border-transparent bg-transparent px-1.5 py-1 text-slate-800 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateZoneField(z, { os: ($event.target as HTMLInputElement).value.trim() || undefined })"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="z.ip ?? ''"
                    placeholder="—"
                    class="w-32 rounded border border-transparent bg-transparent px-1.5 py-1 font-mono text-slate-800 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateZoneField(z, { ip: ($event.target as HTMLInputElement).value.trim() || undefined })"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <input
                    :value="z.notes ?? ''"
                    placeholder="—"
                    class="w-44 rounded border border-transparent bg-transparent px-1.5 py-1 text-slate-600 hover:border-slate-200 focus:border-indigo-600 focus:bg-surface focus:outline-none"
                    @change="updateZoneField(z, { notes: ($event.target as HTMLInputElement).value.trim() || undefined })"
                  />
                </td>
                <td class="px-2.5 py-1.5 text-right">
                  <div class="inline-flex items-center gap-1">
                    <button
                      type="button"
                      title="Voir sur le schéma"
                      class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                      @click="focusOnDiagram(z.id)"
                    >
                      <ArrowUpRight :size="14" />
                    </button>
                    <button
                      type="button"
                      title="Ouvrir la fiche complète"
                      class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      @click="store.editing = `zone:${z.id}`"
                    >
                      <Pencil :size="13" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <datalist id="inv-os-list">
      <option value="Ubuntu 24.04" />
      <option value="Debian 12" />
      <option value="Alpine Linux" />
      <option value="RHEL 9" />
      <option value="Windows Server 2022" />
      <option value="Windows 11" />
      <option value="macOS" />
    </datalist>
  </div>
</template>
