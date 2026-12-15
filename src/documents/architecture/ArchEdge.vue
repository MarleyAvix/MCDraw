<script setup lang="ts">
import { computed } from 'vue'
import { EdgeLabelRenderer, useVueFlow, type EdgeProps } from '@vue-flow/core'
import { useArchStore } from './archStore'
import type { ArchLink } from './model'

const props = defineProps<EdgeProps<{ link: ArchLink; offset: number }>>()
const store = useArchStore()
const { findNode } = useVueFlow('arch-diagram')

const link = computed(() => props.data?.link)
const offset = computed(() => props.data?.offset ?? 0)

function borderPoint(cx: number, cy: number, w: number, h: number, ux: number, uy: number, pad = 2): { x: number; y: number } {
  const hw = w / 2 + pad
  const hh = h / 2 + pad
  const tx = Math.abs(ux) > 1e-6 ? hw / Math.abs(ux) : Infinity
  const ty = Math.abs(uy) > 1e-6 ? hh / Math.abs(uy) : Infinity
  const d = Math.min(tx, ty)
  return { x: cx + ux * d, y: cy + uy * d }
}

const geom = computed(() => {
  const srcNode = findNode(props.source)
  const dstNode = findNode(props.target)

  let sx = props.sourceX
  let sy = props.sourceY
  let tx = props.targetX
  let ty = props.targetY

  if (srcNode && dstNode) {
    const sw = srcNode.dimensions?.width || 210
    const sh = srcNode.dimensions?.height || 96
    const dw = dstNode.dimensions?.width || 210
    const dh = dstNode.dimensions?.height || 96

    const scx = srcNode.position.x + sw / 2
    const scy = srcNode.position.y + sh / 2
    const dcx = dstNode.position.x + dw / 2
    const dcy = dstNode.position.y + dh / 2

    const dx = dcx - scx
    const dy = dcy - scy
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const nx = -uy
    const ny = ux

    // Décalage parallèle borné pour que 2 flèches restent bien sur la bordure des boîtes
    const clamped = Math.max(-24, Math.min(24, offset.value))
    const p1 = borderPoint(scx + nx * clamped, scy + ny * clamped, sw, sh, ux, uy, 2)
    const p2 = borderPoint(dcx + nx * clamped, dcy + ny * clamped, dw, dh, -ux, -uy, 2)

    sx = p1.x
    sy = p1.y
    tx = p2.x
    ty = p2.y
  }

  return {
    path: `M ${sx} ${sy} L ${tx} ${ty}`,
    labelX: (sx + tx) / 2,
    labelY: (sy + ty) / 2,
  }
})

const pillText = computed(() => {
  const l = link.value
  if (!l) return ''
  const protoPort = [l.protocol, l.port ? `:${l.port}` : ''].filter(Boolean).join('')
  return [protoPort, l.label].filter(Boolean).join(' · ')
})

const showEnd = computed(() => link.value?.direction === 'outbound' || link.value?.direction === 'bidirectional')
const showStart = computed(() => link.value?.direction === 'inbound' || link.value?.direction === 'bidirectional')
const strokeColor = computed(() => (props.selected ? '#4f46e5' : 'var(--edge, #64748b)'))
</script>

<template>
  <g v-if="link" class="cursor-pointer" @dblclick.stop="store.editing = `link:${link.id}`">
    <defs>
      <marker :id="`arch-arrow-end-${id}`" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" :fill="strokeColor" />
      </marker>
      <marker :id="`arch-arrow-start-${id}`" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 10 1 L 0 5 L 10 9 z" :fill="strokeColor" />
      </marker>
    </defs>

    <!-- Zone de clic élargie -->
    <path :d="geom.path" fill="none" stroke="transparent" stroke-width="14" />

    <path
      :d="geom.path"
      fill="none"
      :stroke="strokeColor"
      :stroke-width="selected ? 2.5 : 1.8"
      :stroke-dasharray="link.dashed ? '6 4' : undefined"
      :marker-end="showEnd ? `url(#arch-arrow-end-${id})` : undefined"
      :marker-start="showStart ? `url(#arch-arrow-start-${id})` : undefined"
    />

    <EdgeLabelRenderer v-if="pillText">
      <div
        class="nodrag nopan pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer whitespace-nowrap rounded-md border bg-surface px-1.5 py-0.5 text-[11px] font-medium shadow-xs"
        :class="selected ? 'border-indigo-500 text-indigo-700' : 'border-slate-300 text-slate-700'"
        :style="{ left: `${geom.labelX}px`, top: `${geom.labelY}px` }"
        @dblclick.stop="store.editing = `link:${link.id}`"
      >
        {{ pillText }}
      </div>
    </EdgeLabelRenderer>
  </g>
</template>
