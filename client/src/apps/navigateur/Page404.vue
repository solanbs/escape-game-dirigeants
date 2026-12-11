<script setup lang="ts">
/*
 * Le faux navigateur quand la page demandée n'est pas affichable :
 * chargement en cours, page introuvable (le serveur a répondu ok: false),
 * ou page disparue (page:update avec page: null). Lit state/pages.ts.
 */
import '@/styles/style_google.css'
import BarreNavigateur from '@/apps/navigateur/BarreNavigateur.vue'
import { pageOuverte } from '@/state/pages'
import '@/styles/style_404.css'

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
