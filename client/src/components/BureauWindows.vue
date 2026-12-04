<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import '@/styles/style_windows.css'
import { dossiersMael, type FichierBureau } from '@/data/scenario'
import type { Appli } from '@/ecrans'

/** Applications de cette tablette (d'après son écran, voir ecrans.ts) : le reste est masqué. */
const props = defineProps<{ applis: readonly Appli[] }>()
const peut = (appli: Appli) => props.applis.includes(appli)

const emit = defineEmits<{
  google: []
  mail: []
}>()

const menuOuvert = ref(false)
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
</style>