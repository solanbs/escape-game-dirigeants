<script setup lang="ts">
/*
 * Écran de connexion d'une tablette.
 *
 * Exemple de composant relié au serveur :
 *   - il LIT l'état (`connexion`, dans state/) pour s'afficher ;
 *   - il APPELLE une fonction du réseau (`seConnecter`, dans network/) pour agir ;
 *   - il ne connaît ni socket.io, ni le protocole.
 * Le rôle (master, ops…) n'est pas choisi ici : c'est le serveur qui le donne,
 * d'après le mot de passe.
 */
import { ref } from 'vue'
import { seConnecter } from '@/network/connexion'
import { connexion } from '@/state/connexion'
import '@/styles/style_connexion.css'

const code = ref('')
const motDePasse = ref('')

function envoyer() {
  seConnecter(code.value, motDePasse.value)
}
</script>

<template>
  <main class="connexion">
    <form class="connexion__carte" @submit.prevent="envoyer">
      <p class="connexion__surtitre"><span aria-hidden="true">◆</span> Accès sécurisé</p>
      <h1 class="connexion__titre">Connexion du poste</h1>
      <p class="connexion__aide">Saisissez le code de la partie et le mot de passe donnés par le maître du jeu.</p>

      <label class="connexion__label" for="code">Code de la partie</label>
      <input
        id="code"
        v-model="code"
        class="connexion__champ connexion__champ--code"
        type="text"
        maxlength="4"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        placeholder="K7QX"
        autofocus
        :disabled="connexion.statut === 'en-cours'"
      />

      <label class="connexion__label" for="mot-de-passe">Mot de passe</label>
      <input
        id="mot-de-passe"
        v-model="motDePasse"
        class="connexion__champ"
        type="password"
        autocomplete="off"
        :disabled="connexion.statut === 'en-cours'"
      />

      <p v-if="connexion.erreur" class="connexion__erreur" role="alert">{{ connexion.erreur }}</p>

      <button class="connexion__bouton" type="submit" :disabled="connexion.statut === 'en-cours'">
        {{ connexion.statut === 'en-cours' ? 'Connexion…' : 'Se connecter' }}
      </button>
    </form>
  </main>
</template>