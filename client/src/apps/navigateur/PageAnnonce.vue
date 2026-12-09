<script setup lang="ts">
/*
 * Enveloppe des pages au template « Annonce » : la barre du faux navigateur,
 * puis le template Annonce.vue qui affiche `data`.
 *
 * La page arrive TOUTE PRÊTE du serveur (PageView, via network/pages.ts et
 * state/pages.ts) : l'enveloppe ne la cherche plus, elle l'affiche.
 */
import { computed } from 'vue'
import '@/styles/style_google.css'
import BarreNavigateur from '@/apps/navigateur/BarreNavigateur.vue'
import type { AnnonceData, PageView } from '@escape/shared'
import Annonce from '@/templates/Annonce.vue'

const props = defineProps<{ page: PageView }>()
defineEmits<{ back: []; google: [] }>()

// computed (et pas const) : quand le serveur envoie un page:update, `page` change
// et l'affichage suit. Navigateur.vue ne nous donne qu'une page au template « Annonce ».
const data = computed(() => props.page.data as AnnonceData)

</script>

<template>
  <div class="browser-window browser-window--maximized fake-site-browser">
    <!-- Barre du faux navigateur, commune à toutes les pages -->
    <BarreNavigateur :url="page.url" :icone="page.onglet?.icone" @back="$emit('back')" @google="$emit('google')" />

    <!-- 3. Le contenu du site : le template reçoit uniquement `data` -->
    <Annonce :data="data" />
  </div>
</template>
