<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ArrowDown, ArrowUp, Braces, FolderPlus, Plus, Trash2, X } from 'lucide-vue-next'
import BaseModal from '../../components/modals/BaseModal.vue'
import { useApiStore } from './apiStore'
import InlineFieldsEditor from './InlineFieldsEditor.vue'
import { METHOD_COLOR } from './methodStyle'
import {
  isParamType,
  joinPaths,
  METHODS,
  normalizePath,
  normalizeType,
  paramNamesOf,
  pathParams,
  PRIMITIVES,
  sampleJsonFor,
  statusText,
  type ApiEndpoint,
  type ApiField,
  type ApiParam,
  type HttpMethod,
} from './model'

const store = useApiStore()
const endpoint = computed(() => store.endpointById.get(store.editingEndpointId ?? ''))

// Copie de travail : validée uniquement à l'enregistrement.
const e = endpoint.value
const method = ref<HttpMethod>(e?.method ?? 'GET')
const groupId = ref(e?.groupId ?? '')
const path = ref(e?.path ?? '/')
const summary = ref(e?.summary ?? '')
const description = ref(e?.description ?? '')
const tags = ref((e?.tags ?? []).join(', '))
const deprecated = ref(!!e?.deprecated)
const auth = ref(!!e?.auth)
const paginated = ref(!!e?.paginated)
const extraParams = ref<ApiParam[]>(e?.params.filter((p) => p.in !== 'path').map((p) => ({ ...p })) ?? [])
const pathTypes = reactive<Record<string, string>>(Object.fromEntries((e?.params ?? []).filter((p) => p.in === 'path').map((p) => [p.name, p.type])))

type BodyMode = 'none' | 'ref' | 'object'
const initialBodyMode: BodyMode = e?.body?.fields?.length || e?.body?.type === 'object' ? 'object' : e?.body?.type ? 'ref' : 'none'
const bodyMode = ref<BodyMode>(initialBodyMode)
const bodyType = ref(initialBodyMode === 'ref' ? (e?.body?.type ?? '') : '')
const bodyFields = ref<ApiField[]>(e?.body?.fields?.map((f) => ({ ...f })) ?? [])
const bodyDesc = ref(e?.body?.description ?? '')
const bodyPreview = computed(() =>
  sampleJsonFor(bodyMode.value === 'object' ? 'object' : bodyType.value, bodyMode.value === 'object' ? bodyFields.value : undefined, store.resources),
)

interface DraftResponse {
  status: string
  type: string
  description: string
  fields: ApiField[]
  expanded: boolean
}

const responses = ref<DraftResponse[]>(
  e?.responses.map((r) => ({
    status: String(r.status),
    type: r.type ?? '',
    description: r.description ?? '',
    fields: r.fields?.map((f) => ({ ...f })) ?? [],
    expanded: Boolean(r.fields?.length),
  })) ?? [],
)

// Création rapide d'un groupe inline
const addingGroup = ref(false)
const newGroupName = ref('')
const newGroupPrefix = ref('')
const newGroupDesc = ref('')
const newGroupError = computed(() => {
  if (!addingGroup.value) return ''
  if (!newGroupName.value.trim()) return 'Nom du groupe requis.'
  const raw = newGroupPrefix.value.trim()
  if (raw) {
    const norm = normalizePath(raw)
    if (norm.error) return norm.error
  }
  return ''
})
function createGroup() {
  if (newGroupError.value) return
  const raw = newGroupPrefix.value.trim()
  const norm = raw ? normalizePath(raw) : null
  const prefix = norm && !norm.error && norm.path !== '/' ? norm.path : undefined
  const g = store.addGroup({ name: newGroupName.value.trim(), prefix, description: newGroupDesc.value.trim() || undefined })
  groupId.value = g.id
  addingGroup.value = false
  newGroupName.value = ''
  newGroupPrefix.value = ''
  newGroupDesc.value = ''
}

const selectedGroup = computed(() => (groupId.value ? store.groupById.get(groupId.value) : undefined))
const tagList = computed(() => [...new Set(tags.value.split(',').map((t) => t.trim()).filter(Boolean))])
const normalized = computed(() => normalizePath(path.value.trim() || '/'))
const resolvedPath = computed(() => (normalized.value.error ? '/' : joinPaths(selectedGroup.value?.prefix, normalized.value.path)))
const pathNames = computed(() => (normalized.value.error ? [] : paramNamesOf(resolvedPath.value)))

const typeOk = (t: string, simple = false) => !t.trim() || (normalizeType(t) !== null && (!simple || isParamType(normalizeType(t)!)))

function validateFields(fields: ApiField[], context: string, out: string[]) {
  const seen = new Set<string>()
  for (const f of fields) {
    const n = f.name.trim()
    if (!n) out.push(`Une propriété (${context}) n’a pas de nom.`)
    else if (seen.has(n)) out.push(`La propriété « ${n} » (${context}) existe deux fois.`)
    seen.add(n)
    if (!normalizeType(f.type)) out.push(`Type invalide pour « ${n || '?'} » (${context}).`)
  }
}

const problems = computed(() => {
  const out: string[] = []
  if (normalized.value.error) out.push(normalized.value.error)
  for (const n of pathNames.value) if (!typeOk(pathTypes[n] ?? '', true)) out.push(`Type invalide pour {${n}}.`)
  for (const p of extraParams.value) {
    if (!p.name.trim()) out.push('Un paramètre n’a pas de nom.')
    if (!typeOk(p.type, true)) out.push(`Type invalide pour « ${p.name || '?'} » (valeur simple attendue).`)
  }
  if (bodyMode.value === 'ref' && !typeOk(bodyType.value)) out.push('Type du corps invalide.')
  if (bodyMode.value === 'object') validateFields(bodyFields.value, 'corps de requête', out)

  const seen = new Set<number>()
  for (const r of responses.value) {
    const s = Number(r.status)
    if (!Number.isInteger(s) || s < 100 || s > 599) out.push(`Code HTTP invalide : « ${r.status} ».`)
    else if (seen.has(s)) out.push(`Le code ${s} est décrit deux fois.`)
    seen.add(s)
    if (!typeOk(r.type)) out.push(`Type invalide pour la réponse ${r.status}.`)
    if (r.fields.length) validateFields(r.fields, `réponse ${r.status}`, out)
  }
  return out
})

const suggestions = computed(() => [...PRIMITIVES, ...store.resources.map((r) => r.name), ...store.resources.map((r) => `${r.name}[]`)])
const QUICK = [200, 201, 204, 400, 401, 403, 404, 409, 422]

const addParam = (where: 'query' | 'header') => extraParams.value.push({ name: '', in: where, type: 'string', optional: true })
const addResponse = (status = 200) => responses.value.push({ status: String(status), type: '', description: '', fields: [], expanded: false })

function setBodyMode(mode: BodyMode) {
  bodyMode.value = mode
  if (mode === 'object' && !bodyFields.value.length) bodyFields.value = [{ name: '', type: 'string' }]
}

function toggleResponseJson(r: DraftResponse) {
  r.expanded = !r.expanded
}

function enableResponseObject(r: DraftResponse) {
  r.type = 'object'
  if (!r.fields.length) r.fields = [{ name: '', type: 'string' }]
  r.expanded = true
}

const responsePreview = (r: DraftResponse) => sampleJsonFor(r.type, r.fields.length ? r.fields : undefined, store.resources)

const cleanFields = (fields: ApiField[]): ApiField[] =>
  fields
    .filter((f) => f.name.trim())
    .map((f) => ({
      name: f.name.trim(),
      type: normalizeType(f.type) ?? 'any',
      ...(f.optional ? { optional: true } : {}),
      ...(f.description?.trim() ? { description: f.description.trim() } : {}),
    }))

const close = () => (store.editingEndpointId = null)
function save() {
  if (!e || problems.value.length) return
  const { path: finalPath } = normalized.value
  const cleanedBodyFields = bodyMode.value === 'object' ? cleanFields(bodyFields.value) : []
  const body =
    bodyMode.value === 'object'
      ? {
          type: 'object',
          ...(bodyDesc.value.trim() ? { description: bodyDesc.value.trim() } : {}),
          ...(cleanedBodyFields.length ? { fields: cleanedBodyFields } : {}),
        }
      : bodyMode.value === 'ref' && bodyType.value.trim()
        ? {
            type: normalizeType(bodyType.value)!,
            ...(bodyDesc.value.trim() ? { description: bodyDesc.value.trim() } : {}),
          }
        : undefined

  const next: ApiEndpoint = {
    id: e.id,
    method: method.value,
    ...(groupId.value ? { groupId: groupId.value } : {}),
    path: finalPath,
    ...(summary.value.trim() ? { summary: summary.value.trim() } : {}),
    ...(description.value.trim() ? { description: description.value.trim() } : {}),
    ...(tagList.value.length ? { tags: tagList.value } : {}),
    ...(deprecated.value ? { deprecated: true } : {}),
    ...(auth.value ? { auth: true } : {}),
    ...(paginated.value ? { paginated: true } : {}),
    params: [
      ...pathParams(resolvedPath.value, pathTypes),
      ...extraParams.value
        .filter((p) => p.name.trim())
        .map((p) => ({ name: p.name.trim(), in: p.in, type: normalizeType(p.type) ?? 'string', ...(p.optional ? { optional: true } : {}), ...(p.description?.trim() ? { description: p.description.trim() } : {}) })),
    ],
    ...(body ? { body } : {}),
    responses: responses.value.map((r) => {
      const rFields = cleanFields(r.fields)
      const rType = rFields.length ? 'object' : r.type.trim() ? normalizeType(r.type)! : undefined
      return {
        status: Number(r.status),
        ...(rType ? { type: rType } : {}),
        ...(r.description.trim() ? { description: r.description.trim() } : {}),
        ...(rFields.length ? { fields: rFields } : {}),
      }
    }),
  }
  store.setEndpoint(next)
  store.selection = [resolvedPath.value]
  close()
}
function remove() {
  if (e) store.removeEndpoint(e.id)
}

const field = 'mt-1 w-full rounded border border-slate-300 px-2 py-1.5'
const cell = 'rounded border border-slate-300 px-2 py-1 text-sm'
const iconBtn = 'rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600'
</script>

<template>
  <BaseModal v-if="endpoint" title="Modifier la route" wide @close="close">
    <datalist id="api-types"><option v-for="t in suggestions" :key="t" :value="t" /></datalist>

    <div class="grid gap-4 sm:grid-cols-[9rem_1fr]">
      <label class="text-sm font-medium">
        Méthode
        <select v-model="method" :class="field" class="font-mono font-bold" :style="{ color: METHOD_COLOR[method] }" aria-label="Méthode HTTP">
          <option v-for="m in METHODS" :key="m" :value="m">{{ m }}</option>
        </select>
      </label>
      <label class="text-sm font-medium">
        Chemin
        <input v-model="path" autofocus :class="[field, 'font-mono text-sm']" placeholder="/users/{id}" aria-label="Chemin" />
        <span v-if="selectedGroup?.prefix" class="mt-1 block font-mono text-xs font-normal text-indigo-600">
          Route finale : {{ method }} {{ resolvedPath }}
        </span>
      </label>
    </div>

    <div class="mt-4">
      <div class="flex items-end gap-2">
        <label class="flex-1 text-sm font-medium">
          Groupe de routes / documentation
          <select v-model="groupId" :class="field" aria-label="Groupe">
            <option value="">Aucun groupe</option>
            <option v-for="g in store.groups" :key="g.id" :value="g.id">
              {{ g.name }}{{ g.prefix ? ` (${g.prefix})` : ' (tag seul)' }}
            </option>
          </select>
        </label>
        <button
          type="button"
          class="inline-flex h-[38px] items-center gap-1 rounded border border-slate-300 px-2.5 text-xs font-medium hover:bg-slate-100"
          @click="addingGroup = !addingGroup"
        >
          <FolderPlus :size="14" /> Nouveau groupe
        </button>
      </div>

      <div v-if="addingGroup" class="mt-2 rounded border border-slate-200 bg-slate-50 p-3">
        <div class="grid gap-2 sm:grid-cols-2">
          <input v-model="newGroupName" :class="cell" placeholder="Nom (ex. Authentification)" aria-label="Nom du groupe" />
          <input v-model="newGroupPrefix" :class="[cell, 'font-mono']" placeholder="Préfixe URL (ex. /auth, facultatif)" aria-label="Préfixe du groupe" />
        </div>
        <input v-model="newGroupDesc" :class="[cell, 'mt-2 w-full']" placeholder="Description du groupe (facultatif)" aria-label="Description du groupe" />
        <div class="mt-2 flex items-center justify-between gap-2">
          <span class="text-xs text-red-600">{{ newGroupError }}</span>
          <div class="flex gap-2">
            <button type="button" class="rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100" @click="addingGroup = false">Annuler</button>
            <button type="button" :disabled="!!newGroupError" class="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50" @click="createGroup">Créer</button>
          </div>
        </div>
      </div>
    </div>

    <label class="mt-4 block text-sm font-medium">
      Résumé
      <input v-model="summary" :class="field" placeholder="Lister les utilisateurs" />
    </label>
    <label class="mt-4 block text-sm font-medium">
      Description
      <textarea v-model="description" rows="2" :class="field" placeholder="Explication plus longue (facultatif)" />
    </label>
    <label class="mt-4 block text-sm font-medium">
      Tags OpenAPI supplémentaires
      <input v-model="tags" :class="field" :placeholder="`Séparés par des virgules (par défaut : ${selectedGroup?.name ?? (normalized.error ? '…' : (resolvedPath.split('/').find((s) => s && !s.startsWith('{')) ?? 'aucun'))})`" aria-label="Groupes" />
    </label>
    <div class="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <label class="inline-flex items-center gap-2"><input v-model="auth" type="checkbox" /> Authentification requise</label>
      <label class="inline-flex items-center gap-2" title="Ajoute page, limit et l'en-tête X-Total-Count"><input v-model="paginated" type="checkbox" /> Liste paginée</label>
      <label class="inline-flex items-center gap-2" title="Barre la route dans le diagramme et la marque obsolète dans les exports"><input v-model="deprecated" type="checkbox" /> Obsolète</label>
    </div>

    <section v-if="pathNames.length" class="mt-5">
      <h3 class="text-sm font-semibold">Paramètres de chemin</h3>
      <div v-for="n in pathNames" :key="n" class="mt-2 flex items-center gap-2">
        <code class="w-32 truncate rounded bg-slate-100 px-2 py-1 text-sm">{{ n }}</code>
        <input v-model="pathTypes[n]" list="api-types" :class="[cell, 'w-48 font-mono']" placeholder="string" :aria-label="`Type de ${n}`" />
      </div>
    </section>

    <section class="mt-5">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-semibold">Paramètres de requête et en-têtes</h3>
        <div class="flex gap-2 text-xs">
          <button type="button" class="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100" @click="addParam('query')"><Plus :size="12" /> Requête</button>
          <button type="button" class="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100" @click="addParam('header')"><Plus :size="12" /> En-tête</button>
        </div>
      </div>
      <p v-if="!extraParams.length" class="mt-1 text-xs text-slate-400">Aucun.</p>
      <div v-for="(p, i) in extraParams" :key="i" class="mt-2 flex flex-wrap items-center gap-2">
        <select v-model="p.in" :class="cell" aria-label="Emplacement"><option value="query">requête</option><option value="header">en-tête</option></select>
        <input v-model="p.name" :class="[cell, 'w-40 font-mono']" placeholder="nom" aria-label="Nom du paramètre" />
        <input v-model="p.type" list="api-types" :class="[cell, 'w-36 font-mono']" placeholder="string" aria-label="Type du paramètre" />
        <label class="inline-flex items-center gap-1 text-xs"><input v-model="p.optional" type="checkbox" /> facultatif</label>
        <input v-model="p.description" :class="[cell, 'min-w-32 flex-1']" placeholder="description" aria-label="Description du paramètre" />
        <button type="button" :class="iconBtn" title="Retirer" aria-label="Retirer le paramètre" @click="extraParams.splice(i, 1)"><X :size="15" /></button>
      </div>
    </section>

    <section class="mt-5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">Corps de la requête</h3>
        <div class="inline-flex overflow-hidden rounded border border-slate-300 text-xs">
          <button type="button" class="px-2.5 py-1" :class="bodyMode === 'none' ? 'bg-indigo-600 font-medium text-white' : 'hover:bg-slate-100'" @click="setBodyMode('none')">Aucun</button>
          <button type="button" class="border-l border-slate-300 px-2.5 py-1" :class="bodyMode === 'ref' ? 'bg-indigo-600 font-medium text-white' : 'hover:bg-slate-100'" @click="setBodyMode('ref')">Schéma / type</button>
          <button type="button" class="border-l border-slate-300 px-2.5 py-1" :class="bodyMode === 'object' ? 'bg-indigo-600 font-medium text-white' : 'hover:bg-slate-100'" @click="setBodyMode('object')">Objet JSON</button>
        </div>
      </div>

      <div v-if="bodyMode === 'ref'" class="mt-2 flex gap-2">
        <input v-model="bodyType" list="api-types" :class="[cell, 'w-48 font-mono']" placeholder="ex. UserInput" aria-label="Type du corps" />
        <input v-model="bodyDesc" :class="[cell, 'flex-1']" placeholder="description" aria-label="Description du corps" />
      </div>

      <div v-if="bodyMode === 'object'" class="mt-2 rounded border border-slate-200 p-2.5">
        <input v-model="bodyDesc" :class="[cell, 'w-full']" placeholder="Description du corps de la requête (facultatif)" aria-label="Description du corps" />
        <InlineFieldsEditor v-model="bodyFields" list-id="api-types" />
      </div>

      <div v-if="bodyMode !== 'none'" class="mt-2">
        <p v-if="method === 'GET'" class="mb-1.5 text-xs text-amber-600">
          Une requête GET n’a pas de corps : passez la méthode en POST, PUT ou PATCH si vous envoyez des données.
        </p>
        <span class="text-xs font-medium text-slate-500">Aperçu JSON</span>
        <pre class="mt-1 overflow-x-auto rounded border border-slate-200 bg-slate-50 p-2 font-mono text-xs text-slate-700" aria-label="Aperçu JSON du corps de requête">{{ bodyPreview }}</pre>
      </div>
    </section>

    <section class="mt-5">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-semibold">Réponses</h3>
        <button type="button" class="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100" @click="addResponse()"><Plus :size="12" /> Réponse</button>
      </div>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <button
          v-for="s in QUICK"
          :key="s"
          type="button"
          class="rounded-full border border-slate-300 px-2 py-0.5 font-mono text-xs hover:bg-slate-100"
          :title="statusText(s)"
          @click="addResponse(s)"
        >
          {{ s }}
        </button>
      </div>
      <p v-if="!responses.length" class="mt-2 text-xs text-slate-400">Aucune réponse décrite.</p>
      <div v-for="(r, i) in responses" :key="i" class="mt-2 rounded border border-slate-200 p-2">
        <div class="flex flex-wrap items-center gap-2">
          <input v-model="r.status" :class="[cell, 'w-20 font-mono']" inputmode="numeric" aria-label="Code HTTP" />
          <input v-model="r.type" list="api-types" :class="[cell, 'w-40 font-mono']" placeholder="type (facultatif)" aria-label="Type de la réponse" />
          <input v-model="r.description" :class="[cell, 'min-w-32 flex-1']" :placeholder="statusText(Number(r.status) || 200)" aria-label="Description de la réponse" />
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
            :class="r.expanded ? 'bg-slate-100 font-medium' : ''"
            title="Propriétés JSON et exemple"
            @click="toggleResponseJson(r)"
          >
            <Braces :size="12" /> JSON
          </button>
          <button type="button" :class="iconBtn" title="Retirer" aria-label="Retirer la réponse" @click="responses.splice(i, 1)"><X :size="15" /></button>
        </div>

        <div v-if="r.expanded" class="mt-2 border-t border-slate-200 pt-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-slate-600">Propriétés de la réponse</span>
            <button v-if="r.type !== 'object' && !r.fields.length" type="button" class="text-xs text-indigo-600 hover:underline" @click="enableResponseObject(r)">
              Définir un objet JSON
            </button>
          </div>
          <InlineFieldsEditor v-if="r.type === 'object' || r.fields.length" v-model="r.fields" list-id="api-types" />

          <div v-if="r.type || r.fields.length" class="mt-2">
            <span class="text-xs font-medium text-slate-500">Aperçu JSON</span>
            <pre class="mt-1 overflow-x-auto rounded border border-slate-200 bg-slate-50 p-2 font-mono text-xs text-slate-700" :aria-label="`Aperçu JSON de la réponse ${r.status}`">{{ responsePreview(r) }}</pre>
          </div>
        </div>
      </div>
    </section>

    <ul v-if="problems.length" class="mt-4 space-y-0.5 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700" role="alert">
      <li v-for="p in problems" :key="p">{{ p }}</li>
    </ul>

    <template #footer>
      <div class="flex items-center gap-1">
        <button type="button" class="inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm text-red-600 hover:bg-red-50" @click="remove"><Trash2 :size="15" /> Supprimer</button>
        <button
          type="button"
          :class="iconBtn"
          class="disabled:pointer-events-none disabled:opacity-30"
          title="Placer avant la route précédente du même chemin"
          aria-label="Monter la route"
          :disabled="!store.canMoveEndpoint(e?.id, -1)"
          @click="e && store.moveEndpointBy(e.id, -1)"
        >
          <ArrowUp :size="16" />
        </button>
        <button
          type="button"
          :class="iconBtn"
          class="disabled:pointer-events-none disabled:opacity-30"
          title="Placer après la route suivante du même chemin"
          aria-label="Descendre la route"
          :disabled="!store.canMoveEndpoint(e?.id, 1)"
          @click="e && store.moveEndpointBy(e.id, 1)"
        >
          <ArrowDown :size="16" />
        </button>
      </div>
      <div class="flex gap-2">
        <button type="button" class="rounded border border-slate-300 px-4 py-1.5 text-sm hover:bg-slate-100" @click="close">Annuler</button>
        <button type="button" class="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50" :disabled="problems.length > 0" @click="save">Enregistrer</button>
      </div>
    </template>
  </BaseModal>
</template>
