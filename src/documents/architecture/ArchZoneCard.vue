<script setup lang="ts">
import { computed } from 'vue'
import { useVueFlow } from '@vue-flow/core'
import { useArchStore } from './archStore'
import { ZONE_LABEL, type ArchZone, type ZoneKind } from './model'

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

const props = defineProps<{ data: ArchZone; selected?: boolean }>()
const store = useArchStore()
const { viewport } = useVueFlow('arch-diagram')

const KIND_STYLE: Record<ZoneKind, string> = {
  dmz: 'border-amber-400/80 bg-amber-50/45 text-amber-800',
  server: 'border-indigo-400/80 bg-indigo-50/45 text-indigo-800',
  host: 'border-violet-500/75 bg-violet-500/10 text-violet-500',
  client: 'border-emerald-400/80 bg-emerald-50/45 text-emerald-800',
  cloud: 'border-sky-400/80 bg-sky-50/45 text-sky-800',
  custom: 'border-slate-400/80 bg-slate-100/45 text-slate-700',
}

const zoneClass = computed(() => (props.data.color ? '' : (KIND_STYLE[props.data.kind] ?? KIND_STYLE.custom)))
const zoneStyle = computed(() => ({
  width: `${props.data.width}px`,
  height: `${props.data.height}px`,
  ...(props.data.color
    ? {
        borderColor: props.data.color,
        backgroundColor: `color-mix(in srgb, ${props.data.color} 12%, transparent)`,
        color: props.data.color,
      }
    : {}),
}))
const isFlashing = computed(() => store.highlightId === props.data.id)

function startResize(dir: ResizeDir, e: PointerEvent) {
  e.stopPropagation()
  e.preventDefault()
  const zoom = viewport.value.zoom || 1
  const startClientX = e.clientX
  const startClientY = e.clientY
  const startX = props.data.x
  const startY = props.data.y
  const startW = props.data.width
  const startH = props.data.height

  const onMove = (ev: PointerEvent) => {
    const dx = (ev.clientX - startClientX) / zoom
    const dy = (ev.clientY - startClientY) / zoom
    let nextX = startX
    let nextY = startY
    let nextW = startW
    let nextH = startH

    if (dir.includes('e')) nextW = Math.max(200, startW + dx)
    if (dir.includes('s')) nextH = Math.max(150, startH + dy)
    if (dir.includes('w')) {
      nextW = Math.max(200, startW - dx)
      nextX = startX + (startW - nextW)
    }
    if (dir.includes('n')) {
      nextH = Math.max(150, startH - dy)
      nextY = startY + (startH - nextH)
    }

    store.resizeZone(props.data.id, nextW, nextH, nextX, nextY)
  }

  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}
</script>

<template>
  <div
    class="arch-zone group relative rounded-2xl border-2 border-dashed transition-shadow"
    :class="[
      zoneClass,
      selected ? 'ring-2 ring-indigo-500/40' : '',
      isFlashing ? 'ring-4 ring-amber-400/60' : '',
      data.color ? 'arch-node-colored' : '',
    ]"
    :style="zoneStyle"
    @dblclick.stop="store.editing = `zone:${data.id}`"
  >
    <div class="flex items-center justify-between gap-2 px-3.5 py-2" :title="data.notes">
      <div class="flex min-w-0 items-center gap-2">
        <span class="truncate text-xs font-bold uppercase tracking-wider">{{ data.name }}</span>
        <span v-if="data.os || data.ip" class="truncate font-mono text-[10px] font-medium opacity-80">
          {{ [data.os, data.ip].filter(Boolean).join(' · ') }}
        </span>
      </div>
      <span
        class="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
        :class="data.color ? '' : 'border-slate-400/30 bg-surface/80 text-slate-500'"
        :style="
          data.color
            ? {
                borderColor: 'color-mix(in srgb, currentColor 35%, transparent)',
                backgroundColor: 'color-mix(in srgb, currentColor 12%, transparent)',
              }
            : undefined
        "
      >
        {{ ZONE_LABEL[data.kind] }}
      </span>
    </div>

    <!-- Bords redimensionnables -->
    <div class="nodrag nopan absolute -top-1.5 left-3 right-3 h-3 cursor-ns-resize" @mousedown.stop @pointerdown.stop="startResize('n', $event)" />
    <div class="nodrag nopan absolute -bottom-1.5 left-3 right-3 h-3 cursor-ns-resize" @mousedown.stop @pointerdown.stop="startResize('s', $event)" />
    <div class="nodrag nopan absolute bottom-3 top-3 -left-1.5 w-3 cursor-ew-resize" @mousedown.stop @pointerdown.stop="startResize('w', $event)" />
    <div class="nodrag nopan absolute bottom-3 top-3 -right-1.5 w-3 cursor-ew-resize" @mousedown.stop @pointerdown.stop="startResize('e', $event)" />

    <!-- Coins redimensionnables -->
    <div
      class="nodrag nopan absolute -left-1.5 -top-1.5 h-3 w-3 cursor-nwse-resize rounded-xs border border-indigo-500 bg-surface opacity-0 transition-opacity group-hover:opacity-100"
      :class="selected ? 'opacity-100' : ''"
      title="Redimensionner"
      @mousedown.stop
      @pointerdown.stop="startResize('nw', $event)"
    />
    <div
      class="nodrag nopan absolute -right-1.5 -top-1.5 h-3 w-3 cursor-nesw-resize rounded-xs border border-indigo-500 bg-surface opacity-0 transition-opacity group-hover:opacity-100"
      :class="selected ? 'opacity-100' : ''"
      title="Redimensionner"
      @mousedown.stop
      @pointerdown.stop="startResize('ne', $event)"
    />
    <div
      class="nodrag nopan absolute -bottom-1.5 -left-1.5 h-3 w-3 cursor-nesw-resize rounded-xs border border-indigo-500 bg-surface opacity-0 transition-opacity group-hover:opacity-100"
      :class="selected ? 'opacity-100' : ''"
      title="Redimensionner"
      @mousedown.stop
      @pointerdown.stop="startResize('sw', $event)"
    />
    <div
      class="nodrag nopan absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-xs border border-indigo-500 bg-surface opacity-70 transition-opacity group-hover:opacity-100"
      :class="selected ? 'opacity-100' : ''"
      title="Redimensionner la zone"
      @mousedown.stop
      @pointerdown.stop="startResize('se', $event)"
    />
  </div>
</template>
