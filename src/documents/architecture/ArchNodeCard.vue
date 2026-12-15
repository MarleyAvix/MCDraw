<script setup lang="ts">
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { contrastOn } from '../../composables/useAppearance'
import { NODE_BADGE_COMPONENTS, NODE_ICON_COMPONENTS } from './icons'
import { useArchStore } from './archStore'
import { NODE_BADGE_LABEL, NODE_ICON_LABEL, type ArchNode, type NodeBadge } from './model'

const props = defineProps<{ data: ArchNode; selected?: boolean }>()
const store = useArchStore()

const BADGE_STYLE: Record<Exclude<NodeBadge, 'none'>, string> = {
  database: 'border-violet-500/30 bg-violet-500/15 text-violet-500',
  file: 'border-teal-500/30 bg-teal-500/15 text-teal-500',
  internet: 'border-sky-500/30 bg-sky-500/15 text-sky-500',
  lock: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-500',
  cache: 'border-amber-500/30 bg-amber-500/15 text-amber-500',
  queue: 'border-rose-500/30 bg-rose-500/15 text-rose-500',
}

const mainIcon = computed(() => NODE_ICON_COMPONENTS[props.data.icon] ?? NODE_ICON_COMPONENTS.server)
const kindLabel = computed(() => NODE_ICON_LABEL[props.data.icon] ?? 'Machine')
const badge = computed(() => (props.data.badge && props.data.badge !== 'none' ? props.data.badge : null))
const badgeIcon = computed(() => (badge.value ? NODE_BADGE_COMPONENTS[badge.value] : null))
const badgeLabel = computed(() => (badge.value ? NODE_BADGE_LABEL[badge.value] : null))
const badgeClass = computed(() => (badge.value ? BADGE_STYLE[badge.value] : ''))
const isFlashing = computed(() => store.highlightId === props.data.id)
const hasMeta = computed(() => Boolean(props.data.os || props.data.ip || props.data.ports))
const adaptiveSurfaceStyle = computed(() =>
  props.data.color
    ? {
        backgroundColor: 'color-mix(in srgb, currentColor 14%, transparent)',
        borderColor: 'color-mix(in srgb, currentColor 26%, transparent)',
      }
    : undefined,
)
const cardStyle = computed(() =>
  props.data.color
    ? {
        backgroundColor: props.data.color,
        color: contrastOn(props.data.color),
        borderColor: props.selected ? undefined : `color-mix(in srgb, ${props.data.color} 72%, ${contrastOn(props.data.color)})`,
      }
    : {
        backgroundColor: 'var(--entity-bg, var(--surface))',
        color: 'var(--entity-fg, var(--fg))',
      },
)
</script>

<template>
  <div
    class="arch-node group relative min-w-[224px] max-w-[264px] rounded-2xl border bg-surface px-3.5 py-3 shadow-sm transition-shadow"
    :class="[
      selected ? 'border-indigo-600 ring-2 ring-indigo-600/30' : 'border-slate-200 hover:border-slate-300',
      isFlashing ? 'ring-4 ring-amber-400/60 border-amber-500' : '',
      data.color ? 'arch-node-colored' : '',
    ]"
    :style="cardStyle"
    @dblclick.stop="store.editing = `node:${data.id}`"
  >
    <Handle id="top" type="source" :position="Position.Top" class="!h-2.5 !w-2.5 !bg-indigo-500 opacity-0 transition-opacity group-hover:opacity-100" />
    <Handle id="right" type="source" :position="Position.Right" class="!h-2.5 !w-2.5 !bg-indigo-500 opacity-0 transition-opacity group-hover:opacity-100" />
    <Handle id="bottom" type="target" :position="Position.Bottom" class="!h-2.5 !w-2.5 !bg-indigo-500 opacity-0 transition-opacity group-hover:opacity-100" />
    <Handle id="left" type="target" :position="Position.Left" class="!h-2.5 !w-2.5 !bg-indigo-500 opacity-0 transition-opacity group-hover:opacity-100" />

    <div class="flex items-center gap-3">
      <div
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
        :class="data.color ? '' : 'border-indigo-100 bg-indigo-50 text-indigo-700'"
        :style="adaptiveSurfaceStyle"
      >
        <component :is="mainIcon" :size="20" />
      </div>

      <div class="min-w-0 flex-1">
        <div class="truncate text-sm font-bold leading-tight" :class="data.color ? '' : 'text-slate-800'">
          {{ data.name }}
        </div>
        <div class="mt-0.5 truncate text-[11px] font-medium" :class="data.color ? 'opacity-75' : 'text-slate-500'">
          {{ badgeLabel ? `${kindLabel} · ${badgeLabel}` : kindLabel }}
        </div>
      </div>

      <div
        v-if="badgeIcon"
        :title="badgeLabel ?? undefined"
        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
        :class="data.color ? '' : badgeClass"
        :style="adaptiveSurfaceStyle"
      >
        <component :is="badgeIcon" :size="15" />
      </div>
    </div>

    <div v-if="hasMeta || data.services?.length" class="mt-2.5 border-t pt-2.5" :class="data.color ? 'border-current/15' : 'border-slate-200'">
      <div v-if="hasMeta" class="space-y-1.5 text-[11px]">
        <div v-if="data.os" class="flex items-center justify-between gap-3">
          <span class="shrink-0" :class="data.color ? 'opacity-75' : 'text-slate-500'">Système</span>
          <span class="truncate font-mono font-semibold" :class="data.color ? '' : 'text-slate-800'">{{ data.os }}</span>
        </div>
        <div v-if="data.ip" class="flex items-center justify-between gap-3">
          <span class="shrink-0" :class="data.color ? 'opacity-75' : 'text-slate-500'">Adresse</span>
          <span class="truncate font-mono font-semibold" :class="data.color ? '' : 'text-slate-800'">{{ data.ip }}</span>
        </div>
        <div v-if="data.ports" class="flex items-center justify-between gap-3">
          <span class="shrink-0" :class="data.color ? 'opacity-75' : 'text-slate-500'">Ports</span>
          <span class="truncate font-mono font-semibold" :class="data.color ? '' : 'text-slate-800'">{{ data.ports }}</span>
        </div>
      </div>

      <div v-if="data.services?.length" class="flex flex-wrap gap-1.5" :class="{ 'mt-2.5': hasMeta }">
        <span
          v-for="srv in data.services"
          :key="srv"
          class="rounded-md px-2 py-0.5 text-[11px] font-semibold"
          :class="data.color ? 'border' : 'bg-indigo-50 text-indigo-700'"
          :style="adaptiveSurfaceStyle"
        >
          {{ srv }}
        </span>
      </div>
    </div>
  </div>
</template>
