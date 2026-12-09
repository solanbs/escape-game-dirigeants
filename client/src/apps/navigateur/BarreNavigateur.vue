<script setup lang="ts">
/*
 * La barre du faux navigateur (onglets + barre d'outils + barre d'adresse),
 * commune à toutes les pages : enveloppes Page*.vue, Page404, PageFictive.
 *
 * Barre d'adresse : le joueur peut y taper une adresse et appuyer sur Entrée.
 * La page est demandée au serveur (network/pages.ts) ; inconnue → 404.
 * Taper « google » (ou vider la barre) ramène à Google. ↻ recharge la page.
 *
 * Onglets : un clic sur un onglet le sélectionne (`google` : passer sur Google
 * en gardant l'onglet de la page) ; seul son × le ferme (`back`).
 */
import { computed, ref, watch } from 'vue'
import '@/styles/style_google.css'
import { normaliserAdresse } from '@/data/texte'
import { ouvrirPage } from '@/network/pages'

const props = defineProps<{
  /** Adresse affichée, ex. « leboncoin.fr/annonce/centrale-supersecure-v2 ». */
  url: string
  /** Emoji de l'onglet (champ `onglet.icone` de la page). */
  icone?: string
}>()
const emit = defineEmits<{
  /** Fermer l'onglet de la page (× de l'onglet ou de la fenêtre) : retour à Google. */
  back: []
  /** Passer sur l'onglet Google, l'onglet de la page reste ouvert. */
  google: []
}>()

// Domaine affiché dans l'onglet : début de l'url (« leboncoin.fr/annonce/… » → « leboncoin.fr »)
const domaine = computed(() => props.url.split('/')[0])

/** Texte de la barre d'adresse : suit la page affichée, modifiable par le joueur. */
const saisie = ref(props.url)
watch(() => props.url, (url) => (saisie.value = url))

function aller() {
  const url = normaliserAdresse(saisie.value)
  if (!url || url === 'google' || url.startsWith('google.')) return emit('google')
  ouvrirPage(url)
}
</script>

<template>
  <div class="browser-tabs">
    <button class="browser-tab" type="button" @click="emit('google')">
      <span class="browser-tab__logo">G</span>
      <span>Google</span>
    </button>
    <button class="browser-tab browser-tab--active" type="button">
      <span class="browser-tab__logo browser-tab__logo--site">{{ icone || '🌐' }}</span>
      <span>{{ domaine }}</span>
      <span class="browser-tab__close" role="button" aria-label="Fermer l'onglet" @click.stop="emit('back')">×</span>
    </button>
    <button class="browser-tab__new" type="button" aria-label="Nouvel onglet">+</button>
    <div class="browser-window__controls">
      <button type="button" aria-label="Réduire">−</button>
      <button type="button" aria-label="Agrandir">□</button>
      <button type="button" aria-label="Fermer" @click="emit('back')">×</button>
    </div>
  </div>

  <div class="browser-toolbar">
    <button type="button" aria-label="Retour" @click="emit('google')">←</button>
    <button type="button" aria-label="Avancer">→</button>
    <button type="button" aria-label="Actualiser" @click="ouvrirPage(url)">↻</button>
    <form class="browser-address" @submit.prevent="aller">
      <span aria-hidden="true">🔒</span>
      <input
        v-model="saisie"
        class="browser-address__saisie"
        type="text"
        aria-label="Adresse"
        spellcheck="false"
        autocomplete="off"
        @focus="($event.target as HTMLInputElement).select()"
      />
    </form>
    <button type="button" aria-label="Favoris">☆</button>
    <button type="button" aria-label="Menu">⋮</button>
  </div>
</template>

