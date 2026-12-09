<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { NodeView } from '@escape/shared'
import '@/styles/style_windows.css'
import FenetreJournal from '@/apps/journal/FenetreJournal.vue'
import PasswordLock from '@/apps/verrou/PasswordLock.vue'
import { connexion } from '@/state/connexion'
import { journal } from '@/state/journal'
import { dossiersMael, type FichierBureau } from '@/data/scenario'
import type { Appli } from '@/ecrans'

const props = defineProps<{
  /** Applications de cette tablette (d'après son écran, voir ecrans.ts) : le reste est masqué. */
  applis: readonly Appli[]
  /** Champs de saisie (nœuds PasswordLock de la vue) : une icône et une fenêtre chacun. */
  verrous: NodeView[]
}>()
const peut = (appli: Appli) => props.applis.includes(appli)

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

function ouvrirVerrou(id: string) {
  verrouOuvertId.value = id
  menuOuvert.value = false
}
const maintenant = ref(new Date())
let horloge: number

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

/**
 * Raccourci du bureau vers un fichier : ouvre son dossier ET affiche son contenu,
 * comme un double-clic sur un fichier dans Windows. Fichier introuvable → le dossier seul.
 */
const ouvrirFichier = (dossierId: string, nom: string) => {
  ouvrirDossier(dossierId)
  fichierOuvert.value = dossiersMael.find((d) => d.id === dossierId)?.fichiers.find((f) => f.nom === nom) ?? null
}

const basculerMenu = () => {
  menuOuvert.value = !menuOuvert.value
}

const eteindrePC = () => {
  window.alert('Extinction du système...')
}

const formatDate = () =>
  maintenant.value.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })

const formatHeure = () =>
  maintenant.value.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  })

onMounted(() => {
  horloge = window.setInterval(() => {
    maintenant.value = new Date()
  }, 1000)
})

onUnmounted(() => {
  window.clearInterval(horloge)
})

/**
 * Applications du menu Démarrer : seulement celles qui servent au scénario Carbona
 * (navigateur pour l'OSINT, courrier pour David, fichiers de la session de Maël).
 */
const tousLesApps: { icone: string; nom: string; appli: Appli }[] = [
  { icone: '🌐', nom: 'Navigateur', appli: 'navigateur' },
  { icone: '✉️', nom: 'Courrier', appli: 'courrier' },
  { icone: '📁', nom: 'Explorateur', appli: 'fichiers' },
]
/** Le menu Démarrer ne montre que les applications de cette tablette. */
const appsMenu = computed(() => tousLesApps.filter((app) => peut(app.appli)))

function lancerApp(appli: Appli) {
  menuOuvert.value = false
  if (appli === 'navigateur') emit('google')
  else if (appli === 'courrier') emit('mail')
  else ouvrirDossier('documents')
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
          v-for="app in appsMenu"
          :key="app.nom"
          class="start-menu__app"
          type="button"
          @click="lancerApp(app.appli)"
        >
          <span class="app-icon">{{ app.icone }}</span>
          <span>{{ app.nom }}</span>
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
      <!-- Icônes du bureau : seulement celles des applications de cette tablette -->
      <template v-if="peut('fichiers')">
        <button class="desktop-icon" type="button" @click="ouvrirDossier('telechargements')">
          <span class="desktop-icon__picture">💻</span>
          <span class="desktop-icon__text">Ce PC</span>
        </button>

        <button class="desktop-icon" type="button" @click="ouvrirDossier('documents')">
          <span class="desktop-icon__picture">📁</span>
          <span class="desktop-icon__text">Documents</span>
        </button>

        <button class="desktop-icon" type="button" @click="ouvrirDossier('corbeille')">
          <span class="desktop-icon__picture">🗑️</span>
          <span class="desktop-icon__text">Corbeille</span>
        </button>
      </template>

      <button v-if="peut('navigateur')" class="desktop-icon" type="button" @click="$emit('google')">
        <span class="desktop-icon__picture">🌐</span>
        <span class="desktop-icon__text">Google</span>
      </button>

      <button v-if="peut('courrier')" class="desktop-icon" type="button" @click="$emit('mail')">
        <span class="desktop-icon__picture">✉️</span>
        <span class="desktop-icon__text">Courrier</span>
      </button>

      <button v-if="peut('fichiers')" class="desktop-icon" type="button" @click="ouvrirFichier('bureau', 'Pense-bête.txt')">
        <span class="desktop-icon__picture">📝</span>
        <span class="desktop-icon__text">Pense-bête</span>
      </button>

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
      <section v-if="verrouOuvert" class="fenetre-verrou" :aria-label="labelDe(verrouOuvert)">
        <header class="fenetre-verrou__titre">
          <span>{{ estResolu(verrouOuvert) ? '🔓' : '🔒' }} {{ labelDe(verrouOuvert) }}</span>
          <button type="button" aria-label="Fermer" @click="verrouOuvertId = null">×</button>
        </header>
        <div class="fenetre-verrou__corps">
          <PasswordLock :key="verrouOuvert.id" :node="verrouOuvert" />
        </div>
      </section>

      <!-- Explorateur de fichiers -->
      <section v-if="explorateurOuvert && peut('fichiers')" class="explorer" aria-label="Explorateur de fichiers">
        <header class="explorer__title">
          <span>📁 {{ dossierActif.nom }} — Maël Morin</span>
          <button type="button" aria-label="Fermer" @click="explorateurOuvert = false">×</button>
        </header>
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
      </section>
    </div>

    <nav class="taskbar" aria-label="Barre des tâches">
      <!-- Identifiant de la tablette (« ops-2 », donné par le serveur) : le MJ s'en sert
           pour envoyer un indice à cette tablette. Le point : en ligne / reconnexion. -->
      <span
        v-if="connexion.tablette"
        class="taskbar__tablette"
        :title="connexion.enLigne ? 'En ligne' : 'Reconnexion…'"
      >
        <span class="taskbar__point" :class="{ 'taskbar__point--hors-ligne': !connexion.enLigne }" aria-hidden="true"></span>
        {{ connexion.tablette }}
        <span class="sr-only">{{ connexion.enLigne ? '(en ligne)' : '(reconnexion…)' }}</span>
      </span>
      <div class="taskbar__center">
        <button
          class="taskbar__btn taskbar__start"
          :class="{ 'taskbar__btn--active': menuOuvert }"
          type="button"
          aria-label="Menu Démarrer"
          @click="basculerMenu"
        >
          <span class="win-icon" aria-hidden="true">
            <span class="blue-square"></span><span class="blue-square"></span>
            <span class="blue-square"></span><span class="blue-square"></span>
          </span>
        </button>
        <button class="taskbar__btn" type="button" aria-label="Recherche">🔍</button>
        <button v-if="peut('fichiers')" class="taskbar__btn" type="button" aria-label="Explorateur de fichiers" @click="ouvrirDossier('documents')">📁</button>
        <button v-if="peut('navigateur')" class="taskbar__btn" type="button" aria-label="Navigateur" @click="$emit('google')">🌐</button>
        <button v-if="peut('courrier')" class="taskbar__btn" type="button" aria-label="Courrier" @click="$emit('mail')">✉️</button>
        <button
          class="taskbar__btn badge-hote"
          :class="{ 'taskbar__btn--active': journalOuvert }"
          type="button"
          aria-label="Journal"
          @click="journalOuvert ? (journalOuvert = false) : ouvrirJournal()"
        >
          📓<span v-if="nonLus" class="badge">{{ nonLus }}</span>
        </button>
        <button
          v-if="verrouOuvert"
          class="taskbar__btn taskbar__btn--active"
          type="button"
          :aria-label="labelDe(verrouOuvert)"
          :title="labelDe(verrouOuvert)"
        >
          {{ estResolu(verrouOuvert) ? '🔓' : '🔒' }}
        </button>
      </div>
      <time class="taskbar__clock">
        {{ formatHeure() }}<br />
        <small>{{ formatDate() }}</small>
      </time>
    </nav>
  </main>
</template>

<style scoped>
.explorer {
  position: absolute;
  top: 60px;
  left: 140px;
  width: min(820px, 80vw);
  height: 480px;
  display: flex;
  flex-direction: column;
  background: #fff;
  color: #202124;
  border: 1px solid #9aa0a6;
  border-radius: 8px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35);
  z-index: 5;
  overflow: hidden;
}
.explorer__title { display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; background: #e8eaed; font-size: 14px; }
.explorer__title button { border: 0; background: transparent; font-size: 18px; cursor: pointer; }
.explorer__body { display: grid; grid-template-columns: 170px 1fr 1fr; flex: 1; min-height: 0; }
.explorer__nav { display: flex; flex-direction: column; gap: 2px; padding: 8px; border-right: 1px solid #e0e0e0; }
.explorer__nav button { text-align: left; padding: 6px 8px; border: 0; border-radius: 4px; background: transparent; cursor: pointer; }
.explorer__nav button.active, .explorer__nav button:hover { background: #d3e3fd; }
.explorer__files { display: flex; flex-direction: column; padding: 8px; border-right: 1px solid #e0e0e0; overflow: auto; }
.explorer__file { display: flex; gap: 8px; padding: 6px 8px; border: 0; background: transparent; text-align: left; cursor: pointer; border-radius: 4px; }
.explorer__file:hover { background: #f1f3f4; }
.explorer__viewer { padding: 12px 16px; overflow: auto; }
.explorer__viewer pre { white-space: pre-wrap; font-family: Consolas, monospace; font-size: 13px; line-height: 1.5; }
.fenetre-verrou {
  position: absolute;
  top: 120px;
  left: 50%;
  transform: translateX(-50%);
  width: min(420px, 90vw);
  display: flex;
  flex-direction: column;
  background: #fff;
  color: #202124;
  border: 1px solid #9aa0a6;
  border-radius: 8px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35);
  z-index: 6;
  overflow: hidden;
}
.fenetre-verrou__titre { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 12px; background: #e8eaed; font-size: 14px; }
.fenetre-verrou__titre button { border: 0; background: transparent; font-size: 18px; cursor: pointer; }
.fenetre-verrou__corps { padding: 16px; }
/* Le PasswordLock est déjà dans une fenêtre : pas de carte dans la carte. */
.fenetre-verrou__corps :deep(.verrou) { padding: 0; box-shadow: none; background: transparent; }
/* Le libellé est déjà dans le titre de la fenêtre : masqué à l'œil, gardé pour les lecteurs d'écran. */
.fenetre-verrou__corps :deep(.verrou__label) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* Pastille « non lus » du Journal (icône du bureau et barre des tâches). */
.badge-hote { position: relative; }
.badge { position: absolute; top: -4px; right: -8px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #dc2626; color: #fff; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; font-family: system-ui, sans-serif; }
/* Identifiant de la tablette, à gauche de la barre des tâches (l'horloge est à droite). */
.taskbar__tablette { position: absolute; left: 1rem; display: flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 6px; background: rgba(0, 0, 0, 0.06); color: #202020; font-size: 0.8rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.taskbar__point { width: 8px; height: 8px; border-radius: 50%; background: #16a34a; }
.taskbar__point--hors-ligne { background: #f59e0b; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
