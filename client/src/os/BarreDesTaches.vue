<script setup lang="ts">
/*
 * La barre des tâches du bureau Windows : identifiant de la tablette (à gauche),
 * bouton Démarrer, recherche (décorative), applications épinglées (nœuds App placés
 * dans la `barre`), Journal, verrou ouvert, et l'horloge (à droite).
 *
 * Elle n'ouvre rien elle-même : elle dit au bureau (BureauWindows.vue) ce qui a été
 * cliqué. Les états (menu, journal, explorateur, verrou ouverts) viennent du bureau.
 */
import { onMounted, onUnmounted, ref } from 'vue'
import type { NodeView } from '@escape/shared'
import { donneesApp, estOuvrable, ICONES } from '@/os/applications'
import { connexion } from '@/state/connexion'

defineProps<{
  /** Les nœuds App placés dans la barre (emplacement `barre`). */
  applications: NodeView[]
  menuOuvert: boolean
  journalOuvert: boolean
  /** Entrées du journal pas encore vues : la pastille rouge. */
  nonLus: number
  /** L'`app` dont la fenêtre est ouverte (bouton surligné), ou null. */
  appOuverte: string | null
  /** Le verrou ouvert : un bouton surligné, ou null. */
  verrou: { label: string; resolu: boolean } | null
}>()

defineEmits<{
  menu: []
  journal: []
  ouvrir: [app: string]
}>()

const iconeDe = (node: NodeView) => ICONES[donneesApp(node).app] ?? '❔'

// L'horloge, rafraîchie chaque seconde.
const maintenant = ref(new Date())
let horloge: number
onMounted(() => {
  horloge = window.setInterval(() => (maintenant.value = new Date()), 1000)
})
onUnmounted(() => window.clearInterval(horloge))

const heure = () => maintenant.value.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const date = () => maintenant.value.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
</script>

<template>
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
        @click="$emit('menu')"
      >
        <span class="win-icon" aria-hidden="true">
          <span class="blue-square"></span><span class="blue-square"></span>
          <span class="blue-square"></span><span class="blue-square"></span>
        </span>
      </button>
      <button class="taskbar__btn" type="button" aria-label="Recherche">🔍</button>

      <!-- Applications épinglées : les nœuds App placés dans la barre -->
      <button
        v-for="node in applications"
        :key="node.id"
        class="taskbar__btn"
        :class="{ 'taskbar__btn--active': donneesApp(node).app === appOuverte }"
        type="button"
        :disabled="!estOuvrable(donneesApp(node).app)"
        :aria-label="donneesApp(node).title"
        :title="donneesApp(node).title"
        @click="$emit('ouvrir', donneesApp(node).app)"
      >
        {{ iconeDe(node) }}
      </button>

      <button
        class="taskbar__btn badge-hote"
        :class="{ 'taskbar__btn--active': journalOuvert }"
        type="button"
        aria-label="Journal"
        @click="$emit('journal')"
      >
        📓<span v-if="nonLus" class="badge">{{ nonLus }}</span>
      </button>

      <button
        v-if="verrou"
        class="taskbar__btn taskbar__btn--active"
        type="button"
        :aria-label="verrou.label"
        :title="verrou.label"
      >
        {{ verrou.resolu ? '🔓' : '🔒' }}
      </button>
    </div>

    <time class="taskbar__clock">
      {{ heure() }}<br />
      <small>{{ date() }}</small>
    </time>
  </nav>
</template>

<style scoped>
/* Application que le front ne sait pas encore ouvrir : grisée. */
.taskbar__btn:disabled { opacity: 0.5; cursor: default; }
/* Identifiant de la tablette, à gauche de la barre des tâches (l'horloge est à droite). */
.taskbar__tablette { position: absolute; left: 1rem; display: flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 6px; background: rgba(0, 0, 0, 0.06); color: #202020; font-size: 0.8rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.taskbar__point { width: 8px; height: 8px; border-radius: 50%; background: #16a34a; }
.taskbar__point--hors-ligne { background: #f59e0b; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
