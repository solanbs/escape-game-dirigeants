<script setup lang="ts">
/*
 * L'écran « bureau Windows » : le menu Démarrer, les icônes du bureau, les fenêtres
 * (Explorateur, Journal, verrous, dans os/Fenetre.vue) et la barre des tâches
 * (os/BarreDesTaches.vue). Toutes les icônes viennent des nœuds de la vue
 * (CLAUDE.md §3.11), sauf le Journal.
 */
import { computed, ref, watch } from 'vue'
import type { NodeView } from '@escape/shared'
import '@/styles/style_windows.css'
import FenetreJournal from '@/apps/journal/FenetreJournal.vue'
import PasswordLock from '@/apps/verrou/PasswordLock.vue'
import Application from '@/os/Application.vue'
import BarreDesTaches from '@/os/BarreDesTaches.vue'
import Fenetre from '@/os/Fenetre.vue'
import { appsA, donneesApp, estOuvrable, ICONES } from '@/os/applications'
import { journal } from '@/state/journal'
import { dossiersMael, type FichierBureau } from '@/data/scenario'

const props = defineProps<{
  /**
   * Applications de cette tablette (nœuds App de la vue) : TOUTES les icônes
   * d'application viennent d'elles, rangées d'après leur champ `emplacements`
   * (bureau, barre des tâches, menu Démarrer). CLAUDE.md §3.11.
   */
  applications: NodeView[]
  /** Champs de saisie (nœuds PasswordLock de la vue) : une icône et une fenêtre chacun. */
  verrous: NodeView[]
}>()

const surBureau = computed(() => appsA(props.applications, 'bureau'))
const dansBarre = computed(() => appsA(props.applications, 'barre'))
/** L'`app` dont une fenêtre du bureau est ouverte (bouton surligné dans la barre). */
const appOuverte = computed(() => (explorateurOuvert.value ? 'Files' : null))
const dansMenu = computed(() => appsA(props.applications, 'menu'))
/** L'explorateur n'existe que si le scénario donne un nœud App `Files` à cette tablette. */
const aFichiers = computed(() => props.applications.some((n) => donneesApp(n).app === 'Files'))
const iconeDe = (node: NodeView) => ICONES[donneesApp(node).app] ?? '❔'
const ouvrable = (node: NodeView) => estOuvrable(donneesApp(node).app)

const emit = defineEmits<{
  google: []
  mail: []
}>()

const menuOuvert = ref(false)

// Fenêtre de déverrouillage (un PasswordLock). On garde l'id, pas le nœud : la vue
// change à chaque envoi du serveur, et un nœud qui disparaît ferme sa fenêtre.
const verrouOuvertId = ref<string | null>(null)
const verrouOuvert = computed(() => props.verrous.find((n) => n.id === verrouOuvertId.value) ?? null)
const labelDe = (node: NodeView) => (node.data as { label: string }).label
const estResolu = (node: NodeView) => (node.data as { solved: boolean }).solved
/** Le verrou ouvert, pour son bouton dans la barre des tâches. */
const verrouBarre = computed(() =>
  verrouOuvert.value ? { label: labelDe(verrouOuvert.value), resolu: estResolu(verrouOuvert.value) } : null,
)

// Application « Journal » : toujours là, quel que soit l'écran (chaque tablette a son journal).
const journalOuvert = ref(false)
/** Nombre d'entrées déjà vues (fenêtre ouverte) : le reste fait le badge « non lus ». */
const vus = ref(0)
const nonLus = computed(() => (journalOuvert.value ? 0 : Math.max(0, journal.entrees.length - vus.value)))
// Fenêtre ouverte : tout ce qui arrive est vu tout de suite.
watch(
  () => [journalOuvert.value, journal.entrees.length] as const,
  ([ouvert, n]) => {
    if (ouvert) vus.value = n
  },
)

function ouvrirJournal() {
  journalOuvert.value = true
  menuOuvert.value = false
}

function basculerJournal() {
  if (journalOuvert.value) journalOuvert.value = false
  else ouvrirJournal()
}

function ouvrirVerrou(id: string) {
  verrouOuvertId.value = id
  menuOuvert.value = false
}

// Explorateur de fichiers
const explorateurOuvert = ref(false)
const dossierActifId = ref('documents')
const fichierOuvert = ref<FichierBureau | null>(null)

const dossierActif = computed(
  () => dossiersMael.find((d) => d.id === dossierActifId.value) ?? dossiersMael[0],
)

const ouvrirDossier = (id: string) => {
  dossierActifId.value = id
  fichierOuvert.value = null
  explorateurOuvert.value = true
  menuOuvert.value = false
}

const basculerMenu = () => {
  menuOuvert.value = !menuOuvert.value
}

const eteindrePC = () => {
  window.alert('Extinction du système...')
}

/**
 * Ouvre l'application `app` d'un nœud App (bureau, barre des tâches ou menu).
 * Le navigateur et le courrier couvrent l'écran (Bureau.vue) ; l'explorateur est
 * une fenêtre du bureau. Une `app` que le front ne sait pas ouvrir : rien.
 */
function ouvrirApp(app: string) {
  menuOuvert.value = false
  if (app === 'Browser') emit('google')
  else if (app === 'Mail') emit('mail')
  else if (app === 'Files') ouvrirDossier('documents')
}
</script>

<template>
  <main class="windows-container">
    <div v-if="menuOuvert" class="start-menu">
      <div class="start-menu__search">
        <span aria-hidden="true">🔍</span>
        <span>Tapez ici pour effectuer une recherche</span>
      </div>

      <div class="start-menu__header">
        <strong>Épinglé</strong>
        <button class="start-menu__all-apps" type="button">Toutes les applications &gt;</button>
      </div>

      <div class="start-menu__grid">
        <button
          v-for="node in dansMenu"
          :key="node.id"
          class="start-menu__app"
          type="button"
          :disabled="!ouvrable(node)"
          @click="ouvrirApp(donneesApp(node).app)"
        >
          <span class="app-icon">{{ iconeDe(node) }}</span>
          <span>{{ donneesApp(node).title }}</span>
        </button>
      </div>

      <div class="start-menu__footer">
        <div class="start-menu__user">
          <span class="user-avatar" aria-hidden="true">👤</span>
          <span>Maël Morin</span>
        </div>
        <button class="start-menu__power" type="button" aria-label="Marche/Arrêt" @click="eteindrePC">
          ⏻
        </button>
      </div>
    </div>

    <div class="windows-page__desktop">
      <!-- Icônes des applications : une par nœud App de la vue placé sur le bureau -->
      <Application v-for="node in surBureau" :key="node.id" :node="node" @ouvrir="ouvrirApp" />

      <!-- Journal : toujours présent (indices, messages, annonces du scénario) -->
      <button class="desktop-icon" type="button" @click="ouvrirJournal">
        <span class="desktop-icon__picture badge-hote">
          📓<span v-if="nonLus" class="badge" :aria-label="`${nonLus} non lu(s)`">{{ nonLus }}</span>
        </span>
        <span class="desktop-icon__text">Journal</span>
      </button>

      <FenetreJournal v-if="journalOuvert" @fermer="journalOuvert = false" />

      <!-- Champs de saisie du scénario (PasswordLock) : une icône chacun ; 🔓 une fois résolu -->
      <button
        v-for="node in verrous"
        :key="node.id"
        class="desktop-icon"
        type="button"
        @click="ouvrirVerrou(node.id)"
      >
        <span class="desktop-icon__picture">{{ estResolu(node) ? '🔓' : '🔒' }}</span>
        <span class="desktop-icon__text">{{ labelDe(node) }}</span>
      </button>

      <!-- Fenêtre de déverrouillage -->
      <Fenetre
        v-if="verrouOuvert"
        class="fenetre-verrou"
        :titre="labelDe(verrouOuvert)"
        :icone="estResolu(verrouOuvert) ? '🔓' : '🔒'"
        @fermer="verrouOuvertId = null"
      >
        <div class="fenetre-verrou__corps">
          <PasswordLock :key="verrouOuvert.id" :node="verrouOuvert" />
        </div>
      </Fenetre>

      <!-- Explorateur de fichiers -->
      <Fenetre
        v-if="explorateurOuvert && aFichiers"
        class="explorer"
        :titre="`${dossierActif.nom} — Maël Morin`"
        icone="📁"
        @fermer="explorateurOuvert = false"
      >
        <div class="explorer__body">
          <nav class="explorer__nav">
            <button
              v-for="d in dossiersMael"
              :key="d.id"
              type="button"
              :class="{ active: d.id === dossierActifId }"
              @click="ouvrirDossier(d.id)"
            >
              {{ d.icone }} {{ d.nom }}
            </button>
          </nav>
          <div class="explorer__files">
            <button
              v-for="f in dossierActif.fichiers"
              :key="f.nom"
              type="button"
              class="explorer__file"
              @click="fichierOuvert = f"
            >
              <span>{{ f.icone }}</span>
              <span>{{ f.nom }}</span>
            </button>
            <p v-if="dossierActif.fichiers.length === 0">Ce dossier est vide.</p>
          </div>
          <article v-if="fichierOuvert" class="explorer__viewer">
            <h3>{{ fichierOuvert.nom }}</h3>
            <pre>{{ fichierOuvert.contenu }}</pre>
          </article>
        </div>
      </Fenetre>
    </div>

    <BarreDesTaches
      :applications="dansBarre"
      :menu-ouvert="menuOuvert"
      :journal-ouvert="journalOuvert"
      :non-lus="nonLus"
      :app-ouverte="appOuverte"
      :verrou="verrouBarre"
      @menu="basculerMenu"
      @journal="basculerJournal"
      @ouvrir="ouvrirApp"
    />
  </main>
</template>

<style scoped>
/* Place et taille des fenêtres (le cadre est dans os/Fenetre.vue). */
.explorer { top: 60px; left: 140px; width: min(820px, 80vw); height: 480px; z-index: 5; }
.explorer__body { display: grid; grid-template-columns: 170px 1fr 1fr; flex: 1; min-height: 0; }
.explorer__nav { display: flex; flex-direction: column; gap: 2px; padding: 8px; border-right: 1px solid #e0e0e0; }
.explorer__nav button { text-align: left; padding: 6px 8px; border: 0; border-radius: 4px; background: transparent; cursor: pointer; }
.explorer__nav button.active, .explorer__nav button:hover { background: #d3e3fd; }
.explorer__files { display: flex; flex-direction: column; padding: 8px; border-right: 1px solid #e0e0e0; overflow: auto; }
.explorer__file { display: flex; gap: 8px; padding: 6px 8px; border: 0; background: transparent; text-align: left; cursor: pointer; border-radius: 4px; }
.explorer__file:hover { background: #f1f3f4; }
.explorer__viewer { padding: 12px 16px; overflow: auto; }
.explorer__viewer pre { white-space: pre-wrap; font-family: Consolas, monospace; font-size: 13px; line-height: 1.5; }
.fenetre-verrou { top: 120px; left: 50%; transform: translateX(-50%); width: min(420px, 90vw); z-index: 6; }
.fenetre-verrou__corps { padding: 16px; }
/* Le PasswordLock est déjà dans une fenêtre : pas de carte dans la carte. */
.fenetre-verrou__corps :deep(.verrou) { padding: 0; box-shadow: none; background: transparent; }
/* Le libellé est déjà dans le titre de la fenêtre : masqué à l'œil, gardé pour les lecteurs d'écran. */
.fenetre-verrou__corps :deep(.verrou__label) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* Application que le front ne sait pas encore ouvrir (menu Démarrer) : grisée. */
.start-menu__app:disabled { opacity: 0.5; cursor: default; }
</style>
