<script setup lang="ts">
import { computed, onMounted, ref, watch, type Component } from 'vue'
import MailThread from '@/components/MailThread.vue'
import Notifications from '@/components/Notifications.vue'
import Timer from '@/components/Timer.vue'
import FakeGoogle from '@/components/FakeGoogle.vue'
import FakeMail from '@/components/FakeMail.vue'
import PageAnnonce from '@/components/PageAnnonce.vue'
import PageArticle from '@/components/PageArticle.vue'
import PageFacebook from '@/components/PageFacebook.vue'
import PageFictive from '@/components/PageFictive.vue'
import PageForum from '@/components/PageForum.vue'
import PageIndexFile from '@/components/PageIndexFile.vue'
import Page404 from '@/components/Page404.vue'
import PageLinkedin from '@/components/PageLinkedin.vue'
import PageSite from '@/components/PageSite.vue'
import { ecranDe, type Appli } from '@/ecrans'
import { reprendreConnexion, seDeconnecter } from '@/network/connexion'
import { fermerPage, ouvrirPage as demanderPage } from '@/network/pages'
import { pageOuverte } from '@/state/pages'
import BackOffice from '@/shells/BackOffice.vue'
import Connexion from '@/shells/Connexion.vue'
import SalleAttente from '@/shells/SalleAttente.vue'
import { connexion } from '@/state/connexion'

/** Écran affiché dans l'application. On arrive sur le bureau. */
const page = ref<'windows' | 'google' | 'mail' | 'site'>('windows')

/**
 * Applications de cette tablette, d'après l'écran que config.yaml donne à son rôle
 * (`connexion.ecran`, voir ecrans.ts). Le front ne connaît aucun rôle.
 */
/** L'écran indiqué par config.yaml pour ce rôle (ecrans.ts) : son composant et ses applications. */
const ecran = computed(() => ecranDe(connexion.ecran))
const applis = computed(() => ecran.value.applis)

/**
 * Les nœuds de la vue (connexion.vue.nodes) : un composant par `type`, comme
 * ENVELOPPES pour les templates de page. Les nœuds App n'y sont pas : ce seront
 * les icônes du bureau (Application.vue), quand le bureau sera construit depuis la vue.
 */
const NOEUDS: Record<string, Component> = { MailThread, Timer }
/** Types affichés ailleurs : PasswordLock → une icône et une fenêtre sur le bureau ; App → plus tard. */
const TYPES_AILLEURS = ['PasswordLock', 'App']

const noeuds = computed(() => (connexion.vue?.nodes ?? []).filter((n) => n.type in NOEUDS))
/** Les champs de saisie : donnés au bureau, qui les ouvre dans des fenêtres. */
const verrous = computed(() => (connexion.vue?.nodes ?? []).filter((n) => n.type === 'PasswordLock'))

// Un type que le front ne connaît pas (nouveau nœud côté serveur) : ignoré, signalé une fois.
const typesSignales = new Set<string>()
watch(
  () => connexion.vue?.nodes,
  (nodes) => {
    for (const { type } of nodes ?? []) {
      if (type in NOEUDS || TYPES_AILLEURS.includes(type) || typesSignales.has(type)) continue
      typesSignales.add(type)
      console.warn(`Nœud de type « ${type} » inconnu du front : ajouter son composant dans la table NOEUDS de client/src/App.vue`)
    }
  },
  { immediate: true },
)
const peut = (appli: Appli) => applis.value.includes(appli)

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

/** Enveloppe de la page reçue du serveur (state/pages.ts) ; PageFictive si template inconnu. */
const enveloppe = computed(() => {
  const recue = pageOuverte.page
  return recue ? (ENVELOPPES[recue.template] ?? PageFictive) : null
})

/** Clic sur un résultat Google : on demande la page au serveur (page:watch). */
function ouvrirPage(url: string) {
  demanderPage(url)
  page.value = 'site'
}

/** Url de la page restée ouverte dans son onglet pendant qu'on est sur Google. */
const ongletSite = ref<string | null>(null)

/** Clic sur l'onglet Google : l'onglet de la page reste, on arrête de la regarder (page:unwatch). */
function allerSurGoogle() {
  ongletSite.value = pageOuverte.url || null
  fermerPage()
  page.value = 'google'
}

/** × de l'onglet de la page : l'onglet disparaît, retour à Google. */
function retourGoogle() {
  ongletSite.value = null
  fermerPage()
  page.value = 'google'
}

/** Le back-office du MJ a son propre portail : l'adresse /backoffice. */
const estBackOffice = window.location.pathname.startsWith('/backoffice')

onMounted(() => {
  if (estBackOffice) return
  // Un jeton gardé (page rechargée) : on se reconnecte sans redemander le mot de passe.
  reprendreConnexion()
})
</script>

<template>
  <!-- Portail du MJ : /backoffice -->
  <BackOffice v-if="estBackOffice" />

  <!-- Tant que le serveur n'a pas accepté la tablette : l'écran de connexion. -->
  <Connexion v-else-if="connexion.statut !== 'connectee'" />

  <!-- Connectée, partie pas encore lancée (ou en pause) : la salle d'attente. -->
  <SalleAttente v-else-if="connexion.partie?.statut !== 'running'" />

  <div v-else class="application">
    <!-- Quitter la partie : sur le bureau seulement. Les fenêtres (navigateur, courrier)
         couvrent l'écran et ont leur propre croix en haut à droite. -->
    <button
      v-if="page === 'windows'"
      class="quitter"
      type="button"
      title="Se déconnecter de la partie"
      @click="seDeconnecter"
    >
      <span aria-hidden="true">⏻</span> Quitter
    </button>

    <!-- Notifications du journal : par-dessus tout (bureau, Google, pages, courrier) -->
    <Notifications />

    <!-- Provisoire : les nœuds de la vue (mails, comptes à rebours), par-dessus le
         bureau. Plus tard, chacun ira à sa place (courrier…). Les champs de saisie,
         eux, sont des fenêtres du bureau (verrous). -->
    <aside v-if="page === 'windows' && noeuds.length" class="noeuds">
      <component :is="NOEUDS[node.type]" v-for="node in noeuds" :key="node.id" :node="node" />
    </aside>

    <!-- Écran d'arrivée : celui que config.yaml donne à ce rôle (ecrans.ts) -->
    <component
      :is="ecran.affichage"
      v-if="page === 'windows'"
      :applis="applis"
      :verrous="verrous"
      @google="page = 'google'"
      @mail="page = 'mail'"
    />

    <FakeGoogle
      v-else-if="page === 'google'"
      :avec-courrier="peut('courrier')"
      :onglet-site="ongletSite"
      @close="page = 'windows'"
      @fermer-onglet="ongletSite = null"
      @open-mail="page = 'mail'"
      @open-site="ouvrirPage"
    />

    <FakeMail
      v-else-if="page === 'mail' && peut('courrier')"
      @close="page = 'windows'"
      @badge-obtenu="() => {}"
    />

    <!-- Pages fictives : la page vient du serveur (state/pages.ts). :key = une nouvelle
         enveloppe à chaque page (sinon deux articles de suite garderaient l'ancienne). -->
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
  </div>
</template>

<style scoped>
/* Provisoire : la liste des nœuds de la vue, à droite sous « Quitter ». */
.noeuds {
  position: fixed;
  z-index: 20;
  top: 4.5rem;
  right: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  width: min(22rem, calc(100% - 2rem));
  max-height: calc(100% - 9rem);
  overflow-y: auto;
}

/* Bouton « Quitter » : en haut à droite, au-dessus du bureau (z-index du bureau : 1 à 10). */
.quitter {
  position: fixed;
  z-index: 20;
  top: calc(env(safe-area-inset-top, 0px) + 1rem);
  right: 1rem;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.9rem;
  border: 1px solid rgba(255, 255, 255, 0.25);
  border-radius: 999px;
  background: rgba(15, 23, 35, 0.8);
  color: #ffffff;
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
  backdrop-filter: blur(10px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
}

.quitter:hover {
  background: #c62828;
  border-color: #c62828;
}
</style>
