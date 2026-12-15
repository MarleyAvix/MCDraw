<script setup lang="ts">
import { useArchStore } from './archStore'

const store = useArchStore()
</script>

<template>
  <aside class="flex h-full flex-col border-r border-slate-200 bg-surface">
    <div class="flex items-center justify-between border-b border-slate-200 px-3 py-2">
      <span class="text-xs font-semibold uppercase tracking-wide text-slate-500">Description texte</span>
      <span v-if="!store.textErrors.length" class="text-[11px] text-emerald-600">Synchronisé</span>
      <span v-else class="text-[11px] font-medium text-amber-600">{{ store.textErrors.length }} erreur(s)</span>
    </div>

    <textarea
      :value="store.textDraft"
      aria-label="Description textuelle du schéma d’architecture"
      spellcheck="false"
      class="min-h-0 flex-1 resize-none border-0 bg-transparent p-3 font-mono text-xs leading-relaxed outline-none"
      @input="store.applyText(($event.target as HTMLTextAreaElement).value)"
    />

    <div v-if="store.textErrors.length" class="max-h-28 overflow-y-auto border-t border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-800">
      <div v-for="err in store.textErrors" :key="`${err.line}-${err.message}`">
        <span class="font-semibold">Ligne {{ err.line }} :</span> {{ err.message }}
      </div>
    </div>

    <div class="border-t border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500">
      <p class="font-semibold text-slate-600">Syntaxe rapide</p>
      <p class="mt-0.5 font-mono">zone DMZ (dmz) { ... }</p>
      <p class="font-mono">node API [server:database] 10.0.1.2 :8080 (Node)</p>
      <p class="font-mono">Client -> API : HTTPS:443 "Requête"</p>
      <p class="mt-0.5 text-[10px]">Flèches : <code>-&gt;</code>, <code>&lt;-</code>, <code>&lt;-&gt;</code> (pointillés : <code>--&gt;</code>)</p>
    </div>
  </aside>
</template>
