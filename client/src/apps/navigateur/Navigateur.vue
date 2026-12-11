<script setup lang="ts">
/*
 * L'application « Navigateur » : le faux Google et les pages du scénario.
 *
 * - Google (Google.vue) : recherche côté serveur, barre d'adresse ;
 * - une page : demandée au serveur (network/pages.ts → state/pages.ts), affichée
 *   par l'enveloppe de son template (table ENVELOPPES) ; Page404 pendant le
 *   chargement, si elle est introuvable ou si elle a disparu ;
 * - les onglets : la page reste dans son onglet quand on passe sur Google.
 */
import { computed, onUnmounted, ref, type Component } from 'vue'
import Google from '@/apps/navigateur/Google.vue'
import Page404 from '@/apps/navigateur/Page404.vue'
import PageAnnonce from '@/apps/navigateur/PageAnnonce.vue'
import PageArticle from '@/apps/navigateur/PageArticle.vue'
import PageFacebook from '@/apps/navigateur/PageFacebook.vue'
import PageFictive from '@/apps/navigateur/PageFictive.vue'
import PageForum from '@/apps/navigateur/PageForum.vue'
import PageIndexFile from '@/apps/navigateur/PageIndexFile.vue'
import PageLinkedin from '@/apps/navigateur/PageLinkedin.vue'
import PageSite from '@/apps/navigateur/PageSite.vue'
import { fermerPage, ouvrirPage as demanderPage } from '@/network/pages'
import { pageOuverte } from '@/state/pages'

/** `avecCourrier` : la tablette a-t-elle le courrier ? Sinon, pas de lien Gmail. */
defineProps<{ avecCourrier: boolean }>()
const emit = defineEmits<{
  /** Fermer le navigateur : retour au bureau. */
  fermer: []
  /** Lien Gmail de Google : ouvrir le courrier. */
  courrier: []
}>()

/** Ce que montre le navigateur : Google, ou une page (state/pages.ts). */
const affichage = ref<'google' | 'page'>('google')

/**
 * Enveloppe à utiliser pour chaque template (champ `template` de la page reçue).
 * Pour un nouveau template : créer son enveloppe Page<Nom>.vue (prop `page`) et l'ajouter ici.
 * Un template absent de cette table (faute de frappe…) est affiché par PageFictive,
 * qui montre un message « template inconnu » au lieu d'un écran vide.
 */
const ENVELOPPES: Record<string, Component> = {
  Annonce: PageAnnonce,
  Article: PageArticle,
  Facebook: PageFacebook,
  Forum: PageForum,
  IndexFile: PageIndexFile,
  Linkedin: PageLinkedin,
  Site: PageSite,
}

/** Enveloppe de la page reçue du serveur ; PageFictive si template inconnu. */
const enveloppe = computed(() => {
  const recue = pageOuverte.page
  return recue ? (ENVELOPPES[recue.template] ?? PageFictive) : null
})

/** Clic sur un résultat, adresse tapée, onglet de la page : on demande la page au serveur (lecture open du navigateur). */
function ouvrirPage(url: string) {
  demanderPage(url)
  affichage.value = 'page'
}

/** Url de la page restée ouverte dans son onglet pendant qu'on est sur Google. */
const ongletSite = ref<string | null>(null)

/** Clic sur l'onglet Google : l'onglet de la page reste, on la ferme (ses mises à jour seront ignorées). */
function allerSurGoogle() {
  ongletSite.value = pageOuverte.url || null
  fermerPage()
  affichage.value = 'google'
}

/** × de l'onglet de la page : l'onglet disparaît, retour à Google. */
function retourGoogle() {
  ongletSite.value = null
  fermerPage()
  affichage.value = 'google'
}

// Le navigateur disparaît (fin de partie, déconnexion) : on arrête de regarder la page.
onUnmounted(fermerPage)
</script>

<template>
  <Google
    v-if="affichage === 'google'"
    :avec-courrier="avecCourrier"
    :onglet-site="ongletSite"
    @close="emit('fermer')"
    @fermer-onglet="ongletSite = null"
    @open-mail="emit('courrier')"
    @open-site="ouvrirPage"
  />

  <!-- La page vient du serveur (state/pages.ts). :key = une nouvelle enveloppe à
       chaque page (sinon deux articles de suite garderaient l'ancienne). -->
  <component
    :is="enveloppe"
    v-else-if="enveloppe && pageOuverte.statut === 'affichee' && pageOuverte.page"
    :key="pageOuverte.page.url"
    :page="pageOuverte.page"
    @back="retourGoogle"
    @google="allerSurGoogle"
  />

  <!-- Chargement, page introuvable (ok: false) ou disparue (page: null) -->
  <Page404 v-else @back="retourGoogle" @google="allerSurGoogle" />
</template>
