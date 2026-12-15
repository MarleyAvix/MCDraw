<script setup lang="ts">
import { Plus, X } from 'lucide-vue-next'
import type { ApiField } from './model'

defineProps<{
  modelValue: ApiField[]
  listId?: string
  addLabel?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [fields: ApiField[]] }>()

function add(fields: ApiField[]) {
  emit('update:modelValue', [...fields, { name: '', type: 'string' }])
}

function remove(fields: ApiField[], index: number) {
  emit(
    'update:modelValue',
    fields.filter((_, i) => i !== index),
  )
}

const cell = 'rounded border border-slate-300 px-2 py-1 text-sm'
</script>

<template>
  <div>
    <div v-for="(f, i) in modelValue" :key="i" class="mt-2 flex flex-wrap items-center gap-2">
      <input v-model="f.name" :class="[cell, 'w-36 font-mono']" placeholder="propriété" aria-label="Nom de la propriété" />
      <input v-model="f.type" :list="listId" :class="[cell, 'w-36 font-mono']" placeholder="string" aria-label="Type de la propriété" />
      <label class="inline-flex items-center gap-1 text-xs">
        <input v-model="f.optional" type="checkbox" />
        facultatif
      </label>
      <input v-model="f.description" :class="[cell, 'min-w-28 flex-1']" placeholder="description" aria-label="Description de la propriété" />
      <button type="button" class="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600" title="Retirer" aria-label="Retirer la propriété" @click="remove(modelValue, i)">
        <X :size="15" />
      </button>
    </div>
    <button type="button" class="mt-2 inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100" @click="add(modelValue)">
      <Plus :size="12" /> {{ addLabel ?? 'Propriété' }}
    </button>
  </div>
</template>
