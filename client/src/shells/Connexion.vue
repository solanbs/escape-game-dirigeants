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

const code = ref('')
const motDePasse = ref('')

function envoyer() {
  seConnecter(code.value, motDePasse.value)
}
</script>

<template>
  <main class="connexion">
    <form class="connexion__carte" @submit.prevent="envoyer">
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

<style scoped>
.connexion {
  display: grid;
  place-items: center;
  min-height: 100vh;
  padding: 1rem;
  background: #0f172a;
  font-family: system-ui, sans-serif;
}

.connexion__carte {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  width: 100%;
  max-width: 360px;
  padding: 2rem;
  border-radius: 12px;
  background: #ffffff;
  color: #1e293b;
  box-shadow: 0 10px 30px rgb(0 0 0 / 30%);
}

.connexion__titre {
  margin: 0;
  font-size: 1.4rem;
}

.connexion__aide {
  margin: 0 0 0.6rem;
  color: #64748b;
  font-size: 0.9rem;
}

.connexion__label {
  font-weight: 600;
  font-size: 0.9rem;
}

.connexion__champ {
  padding: 0.65rem 0.8rem;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 1rem;
}

.connexion__champ--code {
  font-family: ui-monospace, monospace;
  font-size: 1.4rem;
  letter-spacing: 0.3em;
  text-transform: uppercase;
}

.connexion__champ:focus {
  outline: 2px solid #2563eb;
  outline-offset: 1px;
}

.connexion__erreur {
  margin: 0;
  padding: 0.5rem 0.7rem;
  border-radius: 6px;
  background: #fee2e2;
  color: #991b1b;
  font-size: 0.9rem;
}

.connexion__bouton {
  margin-top: 0.4rem;
  padding: 0.7rem;
  border: none;
  border-radius: 6px;
  background: #2563eb;
  color: #ffffff;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
}

.connexion__bouton:disabled {
  background: #94a3b8;
  cursor: wait;
}
</style>
