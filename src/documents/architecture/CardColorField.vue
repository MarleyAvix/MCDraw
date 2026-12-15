<script setup lang="ts">
import { RotateCcw } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    modelValue: string
    label?: string
    fallback?: string
  }>(),
  { label: 'Couleur de la carte', fallback: '#e0e7ff' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const PRESETS = ['#dbeafe', '#e0e7ff', '#dcfce7', '#fef3c7', '#fee2e2', '#f3e8ff', '#0f766e', '#1e293b']
</script>

<template>
  <div>
    <span class="block text-sm font-medium text-slate-700">{{ label }}</span>
    <div class="mt-1.5 flex flex-wrap items-center gap-2">
      <input
        type="color"
        :aria-label="label"
        :value="modelValue || fallback"
        class="h-8 w-11 cursor-pointer rounded border border-slate-300 p-0.5"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      />
      <div class="flex items-center gap-1.5">
        <button
          v-for="hex in PRESETS"
          :key="hex"
          type="button"
          :title="hex"
          :aria-label="`Couleur ${hex}`"
          class="h-6 w-6 rounded-full border border-slate-300 transition-transform hover:scale-110"
          :class="modelValue.toLowerCase() === hex ? 'ring-2 ring-indigo-600 ring-offset-1' : ''"
          :style="{ backgroundColor: hex }"
          @click="emit('update:modelValue', hex)"
        />
      </div>
      <span class="font-mono text-xs text-slate-500">{{ modelValue || 'Par défaut' }}</span>
      <button
        v-if="modelValue"
        type="button"
        class="ml-auto inline-flex items-center gap-1 text-xs text-slate-500 underline hover:text-slate-700"
        @click="emit('update:modelValue', '')"
      >
        <RotateCcw :size="12" />
        Défaut
      </button>
    </div>
  </div>
</template>
