<script setup lang="ts">
/*
 * Enveloppe de secours : la page reçue du serveur utilise un template que le
 * front ne connaît pas (faute de frappe dans le YAML, ou template pas encore
 * écrit). Affiche la barre du navigateur et un message, au lieu d'un écran vide.
 * Pour ajouter un template : son enveloppe Page<Nom>.vue, puis la table
 * ENVELOPPES d'App.vue.
 */
import { computed } from 'vue'
import '@/styles/style_google.css'
import type { PageView } from '@escape/shared'

const props = defineProps<{ page: PageView }>()
defineEmits<{ back: [] }>()

// Domaine affiché dans l'onglet : début de l'url (« leboncoin.fr/annonce/… » → « leboncoin.fr »)
const domaine = computed(() => props.page.url.split('/')[0])

console.warn(`[PageFictive] « ${props.page.url} » : template inconnu « ${props.page.template} » (absent de la table ENVELOPPES d'App.vue)`)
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
        <span class="browser-tab__logo browser-tab__logo--site">{{ page.onglet?.icone }}</span>
        <span>{{ domaine }}</span>
        <span class="browser-tab__close" aria-hidden="true">×</span>
      </button>
      <button class="browser-tab__new" type="button" aria-label="Nouvel onglet">+</button>
      <div class="browser-window__controls">
        <button type="button" aria-label="Réduire">−</button>
        <button type="button" aria-label="Agrandir">□</button>
        <button type="button" aria-label="Fermer" @click="$emit('back')">×</button>
      </div>
    </div>

    <div class="browser-toolbar">
      <button type="button" aria-label="Retour" @click="$emit('back')">←</button>
      <button type="button" aria-label="Avancer">→</button>
      <button type="button" aria-label="Actualiser">↻</button>
      <div class="browser-address">
        <span>🔒</span>
        <span>{{ page.url }}</span>
      </div>
      <button type="button" aria-label="Favoris">☆</button>
      <button type="button" aria-label="Menu">⋮</button>
    </div>

    <!-- Template inconnu : un message plutôt qu'un écran vide -->
    <main class="page-fictive__erreur">
      <h1>Ce site est inaccessible</h1>
      <p>
        Template <code>{{ page.template }}</code> inconnu : vérifier l'orthographe dans le YAML,
        ou l'ajouter à la table <code>ENVELOPPES</code> de <code>client/src/App.vue</code>.
      </p>
      <button type="button" @click="$emit('back')">Retour</button>
    </main>
  </div>
</template>

<style scoped>
.page-fictive__erreur {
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

.page-fictive__erreur h1 {
  margin: 0;
  font-size: 1.5rem;
  color: #202124;
}

.page-fictive__erreur p {
  margin: 0;
  max-width: 40rem;
  line-height: 1.5;
}

.page-fictive__erreur button {
  margin-top: 0.5rem;
  padding: 0.5rem 1.5rem;
  border: 1px solid #dadce0;
  border-radius: 4px;
  background: white;
  cursor: pointer;
}
</style>
