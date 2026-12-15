import { computed, toRef, type Ref } from 'vue'
import { useVueFlow } from '@vue-flow/core'
import {
  ArrowLeftRight,
  ClipboardCopy,
  Container,
  Database,
  FileCode2,
  FileSpreadsheet,
  FolderKanban,
  LayoutGrid,
  Maximize2,
  Network,
  RotateCcw,
  Server,
  SlidersHorizontal,
  Table2,
  TextCursorInput,
} from 'lucide-vue-next'
import type { ActionContext, DocumentApi, DocumentType } from '../../core/documentType'
import { downloadBlob } from '../../composables/useFileIO'
import { ARCH_EXAMPLES, useArchStore } from './archStore'
import { archToDockerCompose, archToMatrixCsv, archToMatrixMarkdown, archToMermaid, archToPlantUml } from './exports'
import type { ArchDocument } from './model'
import ArchCanvas from './ArchCanvas.vue'
import ArchInventoryView from './ArchInventoryView.vue'
import ArchTextPanel from './ArchTextPanel.vue'
import EditArchModal from './EditArchModal.vue'

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

function useArchDocument(): DocumentApi<ArchDocument> {
  const store = useArchStore()
  return {
    schema: computed(() => store.schema),
    importRaw: store.importSchema,
    reset: store.reset,
    loadExample: store.loadExample,
    undo: store.undo,
    redo: store.redo,
    canUndo: computed(() => store.canUndo),
    canRedo: computed(() => store.canRedo),
    view: toRef(store, 'view') as unknown as Ref<string>,
    selection: toRef(store, 'selection'),
    selectAll: store.selectAll,
    copy: () => void store.copy(),
    paste: () => void store.paste(),
    duplicate: store.duplicate,
    flash: store.flash,
    searchIndex: () => store.searchIndex(),
  }
}

const addNode = () => void useArchStore().addNode()
const addZone = () => void useArchStore().addZone()
const addLink = () => void useArchStore().addLink()

function removeSelected() {
  const s = useArchStore()
  if (s.selection.length) s.removeSelection()
}

function editSelected() {
  const s = useArchStore()
  if (s.selection.length !== 1) return
  const id = s.selection[0]
  if (s.doc.nodes.some((n) => n.id === id)) s.editing = `node:${id}`
  else if (s.doc.zones.some((z) => z.id === id)) s.editing = `zone:${id}`
  else if (s.doc.links.some((l) => l.id === id)) s.editing = `link:${id}`
}

async function copyText(text: string, what: string, fallbackName: string) {
  try {
    await navigator.clipboard.writeText(text)
    alert(`${what} copié dans le presse-papiers.`)
  } catch {
    downloadBlob(text, 'text/plain', fallbackName)
  }
}

export const architectureDocument: DocumentType<ArchDocument> = {
  id: 'architecture',
  label: 'Architecture',
  tagline: 'Dessinez ou décrivez vos zones, machines (IP, ports, services) et flux réseau.',
  icon: Network,
  fileName: 'architecture',
  accepts: (raw) => isRecord(raw) && Array.isArray(raw.zones) && Array.isArray(raw.nodes) && Array.isArray(raw.links),

  appearance: [
    { key: 'entity', label: 'Machines', hint: 'Fond des machines et nœuds réseau' },
    { key: 'edge', label: 'Flux', hint: 'Flèches de trafic entrant et sortant' },
    { key: 'text', label: 'Écritures', hint: 'Noms des machines et libellés' },
  ],

  useDocument: useArchDocument,
  examples: ARCH_EXAMPLES.map(({ id, label, description }) => ({ id, label, description, category: 'modele' })),
  exampleGroups: [{ category: 'modele', title: 'Modèles de départ' }],

  views: [
    {
      id: 'diagram',
      label: 'Schéma',
      title: 'Schéma d’architecture réseau et système',
      flowId: 'arch-diagram',
      Component: ArchCanvas,
      searchPlaceholder: 'Rechercher une machine, IP ou zone… (Ctrl+F)',
      editable: true,
    },
    {
      id: 'inventory',
      label: 'Inventaire',
      title: 'Base d’édition rapide des machines, OS, versions et zones',
      flowId: 'arch-inventory',
      Component: ArchInventoryView,
      searchPlaceholder: 'Rechercher une machine, IP ou zone… (Ctrl+F)',
      editable: true,
    },
  ],

  panels: [{ id: 'text', side: 'left', Component: ArchTextPanel, width: 360, visible: () => useArchStore().showTextPanel }],

  modals: [{ id: 'edit', Component: EditArchModal, visible: () => !!useArchStore().editing, key: () => useArchStore().editing }],

  actions: [
    { id: 'node', label: 'Machine', title: 'Ajouter une machine ou un service', icon: Server, iconClass: 'text-indigo-600', hint: 'M', group: 'create', run: addNode },
    { id: 'zone', label: 'Zone', title: 'Ajouter une zone (DMZ, Serveur, Client…)', icon: FolderKanban, iconClass: 'text-amber-600', hint: 'Z', group: 'create', run: addZone },
    {
      id: 'link',
      label: 'Flux',
      title: 'Relier deux machines par une flèche de trafic',
      icon: ArrowLeftRight,
      iconClass: 'text-emerald-600',
      hint: 'L',
      group: 'create',
      run: addLink,
      disabled: () => useArchStore().doc.nodes.length < 2,
    },
    {
      id: 'text',
      label: 'Texte',
      title: 'Écrire ou modifier le schéma en texte',
      icon: TextCursorInput,
      group: 'tools',
      run: () => {
        const s = useArchStore()
        s.showTextPanel = !s.showTextPanel
      },
      pressed: () => useArchStore().showTextPanel,
    },
    {
      id: 'from-mcd',
      label: 'Depuis la BDD',
      title: 'Ajouter un nœud Base de données à partir des tables du MCD',
      icon: Database,
      iconClass: 'text-sky-600',
      compact: true,
      group: 'tools',
      run: () => {
        if (!useArchStore().importFromMcd()) {
          alert('Aucune entité trouvée dans l’onglet Base de données (MCD).')
        }
      },
    },
    {
      id: 'auto-layout',
      label: 'Organiser',
      title: 'Réorganiser automatiquement les zones et les machines',
      icon: LayoutGrid,
      compact: true,
      group: 'tools',
      views: ['diagram'],
      run: () => useArchStore().autoLayout(),
      disabled: () => !useArchStore().doc.nodes.length && !useArchStore().doc.zones.length,
    },
    { id: 'settings', label: 'Réglages', title: 'Titre du schéma', icon: SlidersHorizontal, compact: true, group: 'tools', run: () => { useArchStore().editing = 'doc' } },
    { id: 'fit', label: 'Recadrer', title: 'Afficher tout le schéma', icon: Maximize2, compact: true, views: ['diagram'], run: () => void useVueFlow('arch-diagram').fitView({ padding: 0.25, duration: 300 }) },
    {
      id: 'reset',
      label: 'Réinitialiser',
      title: 'Effacer tout le schéma',
      icon: RotateCcw,
      compact: true,
      group: 'danger',
      run: ({ doc }: ActionContext<ArchDocument>) => {
        if (confirm('Effacer tout le schéma d’architecture ? (Ctrl+Z pour annuler)')) doc.reset()
      },
    },
  ],

  headerActions: [
    { id: 'mermaid', label: 'Mermaid', title: 'Exporter en Mermaid (.mmd)', icon: FileCode2, primary: true, run: () => downloadBlob(archToMermaid(useArchStore().schema), 'text/plain', 'architecture.mmd') },
    { id: 'compose', label: 'Docker Compose', title: 'Générer un squelette docker-compose.yml', icon: Container, run: () => downloadBlob(archToDockerCompose(useArchStore().schema), 'text/yaml', 'docker-compose.yml') },
    { id: 'matrix', label: 'Matrice flux', title: 'Exporter la matrice des flux réseau (.md)', icon: Table2, run: () => downloadBlob(archToMatrixMarkdown(useArchStore().schema), 'text/markdown', 'matrice-flux.md') },
  ],

  fileActions: [
    { id: 'plantuml', label: 'Exporter en PlantUML (.puml)', title: 'Exporter un diagramme de déploiement PlantUML', icon: FileCode2, run: () => downloadBlob(archToPlantUml(useArchStore().schema), 'text/plain', 'architecture.puml') },
    { id: 'matrix-csv', label: 'Exporter la matrice de flux (.csv)', title: 'Tableau CSV des règles pare-feu / flux', icon: FileSpreadsheet, run: () => downloadBlob(archToMatrixCsv(useArchStore().schema), 'text/csv;charset=utf-8', 'matrice-flux.csv') },
    { id: 'copy-mermaid', label: 'Copier le Mermaid', title: 'Copier le code Mermaid dans le presse-papiers', icon: ClipboardCopy, run: () => void copyText(archToMermaid(useArchStore().schema), 'Le code Mermaid', 'architecture.mmd') },
  ],

  shortcuts: [
    { key: 'm', label: 'Ajouter une machine', run: addNode },
    { key: 'z', label: 'Ajouter une zone', run: addZone },
    { key: 'l', label: 'Ajouter un flux', run: addLink },
    { key: 'enter', keyLabel: 'Entrée', label: 'Modifier la sélection', run: editSelected },
    { key: 'delete', keyLabel: 'Suppr', label: 'Supprimer la sélection', run: removeSelected },
    { key: 'backspace', keyLabel: 'Retour arrière', label: 'Supprimer la sélection', run: removeSelected },
  ],
}
