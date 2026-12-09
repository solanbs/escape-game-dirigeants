<script setup lang="ts">
/*
 * Le shell « Bureau » : ce que voit une tablette connectée, partie lancée.
 *
 * - l'écran que config.yaml donne à son rôle (ecrans.ts : `connexion.ecran` →
 *   son composant, dans os/) ;
 * - les icônes des applications : une par nœud App de la vue (CLAUDE.md §3.11) ;
 * - les applications ouvertes par-dessus : Navigateur, Courrier (apps/) ;
 * - les nœuds de la vue (connexion.vue.nodes) : champs de saisie donnés au bureau,
 *   mails et comptes à rebours en liste à droite (provisoire) ;
 * - les notifications du journal, par-dessus tout ;
 * - le bouton « Quitter ».
 * Le front ne connaît aucun rôle : seulement l'écran et la vue envoyés par le serveur.
 */
import { computed, ref, watch, type Component } from 'vue'
import Mail from '@/apps/courrier/Mail.vue'
import MailThread from '@/apps/courrier/MailThread.vue'
import Navigateur from '@/apps/navigateur/Navigateur.vue'
import { ecranDe } from '@/ecrans'
import { seDeconnecter } from '@/network/connexion'
import { donneesApp } from '@/os/applications'
import Notifications from '@/os/Notifications.vue'
import Timer from '@/os/Timer.vue'
import { connexion } from '@/state/connexion'

/** Ce qui est affiché : le bureau, ou une application ouverte en plein écran. */
const ouvert = ref<'bureau' | 'navigateur' | 'courrier'>('bureau')

/** L'écran indiqué par config.yaml pour ce rôle (ecrans.ts) : son composant. */
const ecran = computed(() => ecranDe(connexion.ecran))

/** Les applications de cette tablette : les nœuds App de la vue (une icône chacun). */
const applications = computed(() => (connexion.vue?.nodes ?? []).filter((n) => n.type === 'App'))
/** Le courrier n'existe que si le scénario donne un nœud App `Mail` à cette tablette. */
const aCourrier = computed(() => applications.value.some((n) => donneesApp(n).app === 'Mail'))

/**
 * Les nœuds de la vue (connexion.vue.nodes) : un composant par `type`, comme
 * ENVELOPPES pour les templates de page. Les nœuds App et PasswordLock n'y sont
 * pas : ce sont des icônes de l'écran (applications et verrous).
 */
const NOEUDS: Record<string, Component> = { MailThread, Timer }
/** Types affichés par l'écran : PasswordLock → une icône et une fenêtre ; App → une icône (os/Application.vue). */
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
      console.warn(`Nœud de type « ${type} » inconnu du front : ajouter son composant dans la table NOEUDS de client/src/shells/Bureau.vue`)
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="application">
    <!-- Quitter la partie : sur le bureau seulement. Les applications (navigateur, courrier)
         couvrent l'écran et ont leur propre croix en haut à droite. -->
    <button
      v-if="ouvert === 'bureau'"
      class="quitter"
      type="button"
      title="Se déconnecter de la partie"
      @click="seDeconnecter"
    >
      <span aria-hidden="true">⏻</span> Quitter
    </button>

    <!-- Notifications du journal : par-dessus tout (bureau, navigateur, courrier) -->
    <Notifications />

    <!-- Provisoire : les nœuds de la vue (mails, comptes à rebours), par-dessus le
         bureau. Plus tard, chacun ira à sa place (courrier…). Les champs de saisie,
         eux, sont des fenêtres du bureau (verrous). -->
    <aside v-if="ouvert === 'bureau' && noeuds.length" class="noeuds">
      <component :is="NOEUDS[node.type]" v-for="node in noeuds" :key="node.id" :node="node" />
    </aside>

    <!-- L'écran que config.yaml donne à ce rôle (ecrans.ts), dans os/ -->
    <component
      :is="ecran.affichage"
      v-if="ouvert === 'bureau'"
      :applications="applications"
      :verrous="verrous"
      @google="ouvert = 'navigateur'"
      @mail="ouvert = 'courrier'"
    />

    <Navigateur
      v-else-if="ouvert === 'navigateur'"
      :avec-courrier="aCourrier"
      @fermer="ouvert = 'bureau'"
      @courrier="ouvert = 'courrier'"
    />

    <Mail
      v-else-if="ouvert === 'courrier' && aCourrier"
      @close="ouvert = 'bureau'"
      @badge-obtenu="() => {}"
    />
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
