<script setup lang="ts">
/*
 * Enveloppe de secours : la page reçue du serveur utilise un template que le
 * front ne connaît pas (faute de frappe dans le YAML, ou template pas encore
 * écrit). Affiche la barre du navigateur et un message, au lieu d'un écran vide.
 * Pour ajouter un template : son enveloppe Page<Nom>.vue, puis la table
 * ENVELOPPES de Navigateur.vue.
 */
import '@/styles/style_google.css'
import BarreNavigateur from '@/apps/navigateur/BarreNavigateur.vue'
import type { PageView } from '@escape/shared'
import '@/styles/style_fictive.css'

const props = defineProps<{ page: PageView }>()
defineEmits<{ back: []; google: [] }>()


console.warn(`[PageFictive] « ${props.page.url} » : template inconnu « ${props.page.template} » (absent de la table ENVELOPPES de apps/navigateur/Navigateur.vue)`)
</script>

<template>
  <div class="browser-window browser-window--maximized fake-site-browser">
    <!-- Barre du faux navigateur, commune à toutes les pages -->
    <BarreNavigateur :url="page.url" :icone="page.onglet?.icone" @back="$emit('back')" @google="$emit('google')" />

    <!-- Template inconnu : un message plutôt qu'un écran vide -->
    <main class="page-fictive__erreur">
      <h1>Ce site est inaccessible</h1>
      <p>
        Template <code>{{ page.template }}</code> inconnu : vérifier l'orthographe dans le YAML,
        ou l'ajouter à la table <code>ENVELOPPES</code> de <code>client/src/apps/navigateur/Navigateur.vue</code>.
      </p>
      <button type="button" @click="$emit('back')">Retour</button>
    </main>
  </div>
</template>
