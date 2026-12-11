<script setup lang="ts">
import { ref } from 'vue'
import '@/styles/style_google.css'
import { estUneAdresse, normaliserAdresse } from '@/data/texte'
import { effacerRecherche, rechercher } from '@/network/recherche'
import { recherche } from '@/state/recherche'

const pesquisa = ref('')
const compteOuvert = ref(false)
const ongletCompte = ref('compte')
const estMaximisee = ref(true)
const applicationsOuvertes = ref(false)

/** `avecCourrier` : la tablette a-t-elle le courrier (écran, voir ecrans.ts) ? Sinon, pas d'accès à Gmail. */
/** `ongletSite` : url de la page restée ouverte dans un autre onglet (null : aucun). */
defineProps<{ avecCourrier: boolean; ongletSite?: string | null }>()

const emit = defineEmits<{
  close: []
  /** url de la page cliquée : Navigateur.vue la demande au serveur (lecture open). */
  openSite: [url: string]
  openMail: []
  /** × de l'onglet de la page : on ferme cet onglet. */
  fermerOnglet: []
}>()

/**
 * Barre d'adresse de Google, comme dans un vrai navigateur : une adresse
 * (« leboncoin.fr/… ») ouvre la page, un autre texte lance une recherche.
 */
const adresse = ref('google.fake')
function allerA() {
  const texte = adresse.value.trim()
  const url = normaliserAdresse(texte)
  adresse.value = 'google.fake'
  if (!texte || url.startsWith('google')) return
  if (estUneAdresse(texte)) return emit('openSite', url)
  pesquisa.value = texte
  lancerRecherche()
}

/**
 * La recherche se fait sur le SERVEUR (network/recherche.ts, message `search`) :
 * il compare la saisie aux mots-clés de search.yaml, qui ne quittent jamais le
 * serveur, et renvoie seulement les résultats que cette tablette a le droit de voir.
 * Les résultats arrivent dans state/recherche.ts.
 */
function lancerRecherche() {
  const saisie = pesquisa.value.trim()
  if (saisie) rechercher(saisie)
  else effacerRecherche()
}
</script>

<template>
  <div class="browser-window" :class="{ 'browser-window--maximized': estMaximisee }">
    <div class="browser-tabs">
      <!-- Un clic sur un onglet le sélectionne ; seul son × le ferme. -->
      <button class="browser-tab browser-tab--active" type="button">
        <span class="browser-tab__logo">G</span>
        <span>Google</span>
        <span class="browser-tab__close" role="button" aria-label="Fermer l'onglet" @click.stop="$emit('close')">×</span>
      </button>
      <button v-if="ongletSite" class="browser-tab" type="button" @click="$emit('openSite', ongletSite)">
        <span class="browser-tab__logo browser-tab__logo--site">🌐</span>
        <span>{{ ongletSite.split('/')[0] }}</span>
        <span class="browser-tab__close" role="button" aria-label="Fermer l'onglet" @click.stop="$emit('fermerOnglet')">×</span>
      </button>
      <button class="browser-tab__new" type="button" aria-label="Nouvel onglet">+</button>
      <div class="browser-window__controls">
        <button type="button" aria-label="Réduire">−</button>
        <button type="button" aria-label="Agrandir" @click="estMaximisee = !estMaximisee">□</button>
        <button type="button" aria-label="Fermer" @click="$emit('close')">×</button>
      </div>
    </div>

    <div class="browser-toolbar">
      <button type="button" aria-label="Retour">←</button>
      <button type="button" aria-label="Avancer">→</button>
      <button type="button" aria-label="Actualiser">↻</button>
      <form class="browser-address" @submit.prevent="allerA">
        <span aria-hidden="true">🔒</span>
        <input
          v-model="adresse"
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

    <div class="google-page">
      <header class="google-header">
        <a v-if="avecCourrier" href="#" class="header-link" @click.prevent="$emit('openMail')">Gmail</a>
        <a href="#" class="header-link">Images</a>
        <!-- La grille d'applications ne contient que Gmail : masquée sans courrier. -->
        <button v-if="avecCourrier" class="apps-button" type="button" aria-label="Applications Google" @click="applicationsOuvertes = !applicationsOuvertes">
          <svg focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
            <path d="M6,8c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM12,20c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM6,20c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM6,14c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM12,14c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM16,6c0,1.1 0.9,2 2,2s2,-0.9 2,-2 -0.9,-2 -2,-2 -2,0.9 -2,2zM12,8c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM18,14c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM18,20c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2z"></path>
          </svg>
        </button>
        <section v-if="avecCourrier && applicationsOuvertes" class="google-apps" aria-label="Applications Google">
          <button type="button" @click="$emit('openMail'); applicationsOuvertes = false">
            <strong>✉️</strong>
            <span>Gmail</span>
          </button>
        </section>
        <button
          class="profile-avatar"
          type="button"
          aria-label="Ouvrir le compte des attaquants"
          @click="compteOuvert = !compteOuvert"
        >
          A
        </button>

        <section v-if="compteOuvert" class="account-panel" aria-label="Compte Google des attaquants">
          <div class="account-panel__identity">
            <div class="account-panel__avatar">A</div>
            <strong>Les attaquants</strong>
            <span>attaquants@google.fake</span>
          </div>

          <div class="account-panel__tabs" role="tablist" aria-label="Options du compte">
            <button
              v-for="onglet in [
                { id: 'compte', label: 'Compte' },
                { id: 'activite', label: 'Activité' },
                { id: 'securite', label: 'Sécurité' },
              ]"
              :key="onglet.id"
              class="account-panel__tab"
              :class="{ 'account-panel__tab--active': ongletCompte === onglet.id }"
              type="button"
              role="tab"
              :aria-selected="ongletCompte === onglet.id"
              @click="ongletCompte = onglet.id"
            >
              {{ onglet.label }}
            </button>
          </div>

          <p v-if="ongletCompte === 'compte'" class="account-panel__content">
            Compte utilisé par l'équipe des attaquants.
          </p>
          <p v-else-if="ongletCompte === 'activite'" class="account-panel__content">
            Dernière activité : recherche confidentielle.
          </p>
          <p v-else class="account-panel__content">
            La sécurité du compte est renforcée.
          </p>
        </section>
      </header>

      <main class="google-main">
        <div class="logo-container">
          <h1 class="google-logo">Google</h1>
        </div>

        <div class="search-container">
          <div class="search-bar">
            <span class="search-icon-left">+</span>
            <input
              type="text"
              v-model="pesquisa"
              class="search-input"
              placeholder="Rechercher"
              aria-label="Recherche Google"
              @keyup.enter="lancerRecherche"
              autofocus
            />
            <button class="search-submit" type="button" @click="lancerRecherche">Rechercher</button>
          </div>
        </div>

        <div class="search-buttons">
          <button class="btn" type="button" @click="lancerRecherche">Recherche Google</button>
          <!-- Décoratif (décision d'équipe) : les mots-clés restent sur le serveur, rien à tirer au hasard. -->
          <button class="btn" type="button">J'ai de la chance</button>
        </div>

        <section v-if="recherche.statut !== 'aucune'" class="search-results" aria-label="Résultats de recherche">
          <p class="search-feedback">
            Résultats de recherche pour : <strong>{{ recherche.saisie }}</strong>
          </p>
          <p v-if="recherche.statut === 'en-cours'" class="search-no-result">Recherche…</p>
          <!-- Le serveur décide si la page existe : sinon, le navigateur affiche une 404. -->
          <button
            v-for="r in recherche.statut === 'faite' ? recherche.resultats : []"
            :key="r.url"
            class="search-result"
            type="button"
            @click="$emit('openSite', r.url)"
          >
            <span class="search-result__url">{{ r.url }}</span>
            <strong>{{ r.title }}</strong>
            <span>{{ r.snippet }}</span>
          </button>
          <p v-if="recherche.statut === 'faite' && recherche.resultats.length === 0" class="search-no-result">
            Aucun résultat pertinent trouvé pour cette recherche.
          </p>
        </section>

        <div class="language-offer">
          Disponible sur Google en : <a href="#">français</a>
        </div>
      </main>

      <footer class="google-footer">
        <div class="footer-location">France</div>
      </footer>
    </div>
  </div>
</template>