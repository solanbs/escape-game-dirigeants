<script setup lang="ts">
/*
 * Le faux navigateur quand la page demandée n'est pas affichable :
 * chargement en cours, page introuvable (le serveur a répondu ok: false),
 * ou page disparue (page:update avec page: null). Lit state/pages.ts.
 */
import '@/styles/style_google.css'
import BarreNavigateur from '@/apps/navigateur/BarreNavigateur.vue'
import { pageOuverte } from '@/state/pages'

defineEmits<{ back: []; google: [] }>()

</script>

<template>
  <div class="browser-window browser-window--maximized fake-site-browser">
    <BarreNavigateur :url="pageOuverte.url" @back="$emit('back')" @google="$emit('google')" />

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
