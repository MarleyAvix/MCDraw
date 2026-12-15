<script setup lang="ts">
import { computed, watch } from 'vue'
import { VueFlow, useVueFlow, type Connection, type Edge, type Node } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { ControlButton, Controls } from '@vue-flow/controls'
import { Hand, MousePointer2 } from 'lucide-vue-next'
import { useTheme } from '../../composables/useTheme'
import { useCanvasTools } from '../../composables/useCanvasTools'
import { useArchStore } from './archStore'
import ArchNodeCard from './ArchNodeCard.vue'
import ArchZoneCard from './ArchZoneCard.vue'
import ArchEdge from './ArchEdge.vue'

const store = useArchStore()
const { isDark } = useTheme()
const { onPaneClick, onNodeDragStop, onConnect, getSelectedNodes, getSelectedEdges, setCenter, findNode, viewport } = useVueFlow('arch-diagram')
const { tool } = useCanvasTools('arch-diagram')

const nodes = computed<Node[]>(() => {
  const zoneById = new Map(store.doc.zones.map((z) => [z.id, z]))
  const depthOf = (id: string): number => {
    let depth = 0
    let cur = zoneById.get(id)?.parentZoneId
    const seen = new Set<string>([id])
    while (cur && !seen.has(cur)) {
      seen.add(cur)
      depth++
      cur = zoneById.get(cur)?.parentZoneId
    }
    return depth
  }

  const zoneNodes: Node[] = [...store.doc.zones]
    .map((z) => ({ z, depth: depthOf(z.id) }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ z, depth }) => ({
      id: z.id,
      type: 'archZone',
      position: { x: z.x, y: z.y },
      data: z,
      zIndex: -10 + depth,
      selectable: true,
      draggable: true,
      connectable: false,
    }))

  const machineNodes: Node[] = store.doc.nodes.map((n) => ({
    id: n.id,
    type: 'archNode',
    position: { x: n.x ?? 100, y: n.y ?? 100 },
    data: n,
    zIndex: 10,
    selectable: true,
    draggable: true,
    connectable: true,
  }))

  return [...zoneNodes, ...machineNodes]
})

const edges = computed<Edge[]>(() => {
  // Calculer un décalage perpendiculaire si plusieurs flux relient les mêmes deux machines
  const pairGroups = new Map<string, string[]>()
  for (const l of store.doc.links) {
    const key = [l.from, l.to].sort().join('::')
    const list = pairGroups.get(key) ?? []
    list.push(l.id)
    pairGroups.set(key, list)
  }

  return store.doc.links.map((l) => {
    const key = [l.from, l.to].sort().join('::')
    const group = pairGroups.get(key) ?? [l.id]
    const idx = group.indexOf(l.id)
    const count = group.length
    let offset = 0
    if (count > 1) {
      const raw = (idx - (count - 1) / 2) * 26
      // Garder un signe cohérent par rapport au sens canonique (minId -> maxId)
      offset = l.from <= l.to ? raw : -raw
    }

    return {
      id: l.id,
      type: 'archEdge',
      source: l.from,
      target: l.to,
      data: { link: l, offset },
      selectable: true,
    }
  })
})

onNodeDragStop(({ node }) => {
  if (node.type === 'archZone') {
    store.moveZone(node.id, node.position.x, node.position.y)
  } else if (node.type === 'archNode') {
    store.moveNode(node.id, node.position.x, node.position.y)
  }
})

onConnect((conn: Connection) => {
  if (conn.source && conn.target && conn.source !== conn.target) {
    store.addLink(conn.source, conn.target)
  }
})

onPaneClick(() => {
  store.selection = []
})

watch(
  [getSelectedNodes, getSelectedEdges],
  ([selNodes, selEdges]) => {
    store.selection = [...selNodes.map((n) => n.id), ...selEdges.map((e) => e.id)]
  },
)

watch(
  () => store.highlightId,
  (id) => {
    if (!id) return
    const n = findNode(id)
    if (n) {
      const w = n.dimensions?.width || 200
      const h = n.dimensions?.height || 100
      setCenter(n.position.x + w / 2, n.position.y + h / 2, { zoom: Math.max(viewport.value.zoom, 0.9), duration: 350 })
    }
  },
)
</script>

<template>
  <div class="relative h-full w-full">
    <div v-if="!store.doc.nodes.length && !store.doc.zones.length" class="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
      <div class="rounded-2xl border-2 border-dashed border-slate-300 bg-surface/80 p-10 text-center shadow-sm backdrop-blur-sm">
        <p class="text-2xl font-extrabold tracking-tight text-slate-700">Votre schéma d’architecture est vide</p>
        <p class="mt-3 text-base text-slate-500">
          Appuyez sur <kbd class="mx-1 rounded-md border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-sm font-semibold text-slate-700">M</kbd>
          pour ajouter une machine, ou décrivez l’architecture dans le panneau texte.
        </p>
      </div>
    </div>

    <VueFlow
      id="arch-diagram"
      :nodes="nodes"
      :edges="edges"
      :default-viewport="{ x: 40, y: 40, zoom: 0.9 }"
      :min-zoom="0.2"
      :max-zoom="2"
      :pan-on-drag="tool === 'pan' ? true : [1, 2]"
      :selection-on-drag="tool === 'select'"
      fit-view-on-init
      class="bg-slate-50"
      :class="tool === 'pan' ? 'tool-pan' : ''"
    >
      <template #node-archNode="nodeProps">
        <ArchNodeCard :data="nodeProps.data" :selected="nodeProps.selected" />
      </template>
      <template #node-archZone="zoneProps">
        <ArchZoneCard :data="zoneProps.data" :selected="zoneProps.selected" />
      </template>
      <template #edge-archEdge="edgeProps">
        <ArchEdge v-bind="edgeProps" />
      </template>

      <Background :gap="20" :size="2" :pattern-color="isDark ? '#484f58' : '#afb8c1'" />
      <Controls position="bottom-left">
        <ControlButton title="Sélection (rectangle ou clic)" :class="{ 'tool-active': tool === 'select' }" @click="tool = 'select'">
          <MousePointer2 :size="14" />
        </ControlButton>
        <ControlButton title="Main (glisser = déplacer la vue)" :class="{ 'tool-active': tool === 'pan' }" @click="tool = 'pan'">
          <Hand :size="14" />
        </ControlButton>
      </Controls>
    </VueFlow>
  </div>
</template>
