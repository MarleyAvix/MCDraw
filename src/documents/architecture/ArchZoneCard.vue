<script setup lang="ts">
import { computed } from 'vue'
import { useArchStore } from './archStore'
import { ZONE_LABEL, type ArchZone, type ZoneKind } from './model'

const props = defineProps<{ data: ArchZone; selected?: boolean }>()
const store = useArchStore()

const KIND_STYLE: Record<ZoneKind, string> = {
  dmz: 'border-amber-400/80 bg-amber-50/45 text-amber-800',
  server: 'border-indigo-400/80 bg-indigo-50/45 text-indigo-800',
  host: 'border-violet-500/75 bg-violet-500/10 text-violet-500',
  client: 'border-emerald-400/80 bg-emerald-50/45 text-emerald-800',
  cloud: 'border-sky-400/80 bg-sky-50/45 text-sky-800',
  custom: 'border-slate-400/80 bg-slate-100/45 text-slate-700',
}

const zoneClass = computed(() => KIND_STYLE[props.data.kind] ?? KIND_STYLE.custom)
const isFlashing = computed(() => store.highlightId === props.data.id)

function startResize(e: PointerEvent) {
  e.stopPropagation()
  const startX = e.clientX
  const startY = e.clientY
  const startW = props.data.width
  const startH = props.data.height

  const onMove = (ev: PointerEvent) => {
    store.resizeZone(props.data.id, startW + (ev.clientX - startX), startH + (ev.clientY - startY))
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
    class="arch-zone relative rounded-2xl border-2 border-dashed transition-shadow"
    :class="[
      zoneClass,
      selected ? 'ring-2 ring-indigo-500/40' : '',
      isFlashing ? 'ring-4 ring-amber-400/60' : '',
    ]"
    :style="{ width: `${data.width}px`, height: `${data.height}px` }"
    @dblclick.stop="store.editing = `zone:${data.id}`"
  >
    <div class="flex items-center justify-between gap-2 px-3.5 py-2" :title="data.notes">
      <div class="flex min-w-0 items-center gap-2">
        <span class="truncate text-xs font-bold uppercase tracking-wider">{{ data.name }}</span>
        <span v-if="data.os || data.ip" class="truncate font-mono text-[10px] font-medium opacity-80">
          {{ [data.os, data.ip].filter(Boolean).join(' · ') }}
        </span>
      </div>
      <span class="shrink-0 rounded border border-slate-400/30 bg-surface/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
        {{ ZONE_LABEL[data.kind] }}
      </span>
    </div>

    <div
      class="nodrag nopan absolute bottom-1 right-1 h-4 w-4 cursor-nwse-resize rounded-br-lg border-b-2 border-r-2 border-slate-400/70 opacity-60 hover:opacity-100"
      title="Redimensionner la zone"
      @pointerdown.stop="startResize"
    />
  </div>
</template>
