<script setup lang="ts">
/*
 * Le faux navigateur quand la page demandée n'est pas affichable :
 * chargement en cours, page introuvable (le serveur a répondu ok: false),
 * ou page disparue (page:update avec page: null). Lit state/pages.ts.
 */
import { computed } from 'vue'
import '@/styles/style_google.css'
import { pageOuverte } from '@/state/pages'

defineEmits<{ back: [] }>()

const domaine = computed(() => pageOuverte.url.split('/')[0])
</script>

<template>
  <div class="browser-window browser-window--maximized fake-site-browser">
    <div class="browser-tabs">
      <button class="browser-tab" type="button" @click="$emit('back')">
        <span class="browser-tab__logo">G</span>
        <span>Google</span>
        <span class="browser-tab__close" aria-hidden="true">×</span>
      </button>
      <button class="browser-tab browser-tab--active" type="button">
        <span class="browser-tab__logo browser-tab__logo--site">🌐</span>
        <span>{{ domaine }}</span>
        <span class="browser-tab__close" aria-hidden="true">×</span>
      </button>
      <div class="browser-window__controls">
        <button type="button" aria-label="Fermer" @click="$emit('back')">×</button>
      </div>
    </div>

    <div class="browser-toolbar">
      <button type="button" aria-label="Retour" @click="$emit('back')">←</button>
      <div class="browser-address">
        <span>🔒</span>
        <span>{{ pageOuverte.url }}</span>
      </div>
    </div>

    <main class="page-404">
      <p v-if="pageOuverte.statut === 'chargement'">Chargement…</p>
      <template v-else>
        <h1>{{ pageOuverte.statut === 'disparue' ? "Cette page n'est plus disponible" : 'Ce site est inaccessible' }}</h1>
        <p>Impossible d'afficher <strong>{{ pageOuverte.url }}</strong>.</p>
        <button type="button" @click="$emit('back')">Retour</button>
      </template>
    </main>
  </div>
</template>

<style scoped>
.page-404 {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.8rem;
  padding: 2rem;
  background: #f8f9fa;
  color: #5f6368;
  text-align: center;
}

.page-404 h1 {
  margin: 0;
  font-size: 1.5rem;
  color: #202124;
}

.page-404 p {
  margin: 0;
}

.page-404 button {
  margin-top: 0.5rem;
  padding: 0.5rem 1.5rem;
  border: 1px solid #dadce0;
  border-radius: 4px;
  background: white;
  cursor: pointer;
}
</style>
