<script setup lang="ts">
/*
 * Back-office du maître du jeu (adresse /backoffice).
 *
 * Connexion du MJ, ouverture d'une partie à partir d'un scénario, code à
 * donner aux joueurs, lancer / pause / reprise / fin, tablettes connectées,
 * puis le journal et les indices (components/JournalMJ.vue) et le tableau de
 * bord de la partie (components/TableauDeBord.vue). Même modèle que l'écran de connexion des joueurs : on lit
 * `state/backoffice.ts`, on appelle `network/backoffice.ts`.
 */
import { computed, onMounted, ref } from 'vue'
import {
  chargerScenario,
  connecterMJ,
  deconnecterMJ,
  lancerPartie,
  mettreEnPause,
  reprendreMJ,
  reprendrePartie,
  terminerPartie,
} from '@/network/backoffice'
import Silhouettes from '@/components/Silhouettes.vue'
import JournalMJ from '@/components/JournalMJ.vue'
import TableauDeBord from '@/components/TableauDeBord.vue'
import { backoffice } from '@/state/backoffice'
import '@/styles/style_backoffice.css'

const identifiant = ref('mj')
const motDePasse = ref('')
const scenarioChoisi = ref('')
const equipe = ref('')

const scenariosValides = computed(() => backoffice.etat?.scenarios.filter((s) => s.valide) ?? [])
const scenariosInvalides = computed(() => backoffice.etat?.scenarios.filter((s) => !s.valide) ?? [])
/** La partie en cours, ou null si aucune n'est ouverte (une partie terminée n'est plus « en cours »). */
const partie = computed(() => {
  const p = backoffice.etat?.partie
  return p && p.status !== 'ended' ? p : null
})

const STATUTS: Record<string, string> = {
  lobby: 'En attente : les joueurs peuvent se connecter',
  running: 'Lancée',
  paused: 'En pause',
}

async function ouvrir() {
  if (!scenarioChoisi.value && scenariosValides.value[0]) scenarioChoisi.value = scenariosValides.value[0].id
  const result = await chargerScenario(scenarioChoisi.value, equipe.value)
  if (result.ok) equipe.value = ''
}

function terminer() {
  if (window.confirm('Terminer la partie ? Les tablettes seront déconnectées.')) void terminerPartie()
}

onMounted(reprendreMJ)
</script>

<template>
  <main class="bo">
    <!-- Connexion du MJ -->
    <form v-if="backoffice.statut !== 'connecte'" class="bo__carte bo__connexion" @submit.prevent="connecterMJ(identifiant, motDePasse)">
      <h1>Back-office du maître du jeu</h1>
      <p class="bo__aide">Identifiant <code>mj</code> ; le mot de passe est <code>GM_PASSWORD</code>, dans le fichier <code>.env</code> du serveur.</p>
      <label for="bo-identifiant">Identifiant</label>
      <input id="bo-identifiant" v-model="identifiant" autocomplete="username" />
      <label for="bo-mdp">Mot de passe</label>
      <input id="bo-mdp" v-model="motDePasse" type="password" autocomplete="current-password" autofocus />
      <p v-if="backoffice.erreur" class="bo__erreur" role="alert">{{ backoffice.erreur }}</p>
      <button type="submit" :disabled="backoffice.statut === 'en-cours'">Se connecter</button>
    </form>

    <!-- Panneau du MJ -->
    <template v-else>
      <header class="bo__entete">
        <h1>Back-office du maître du jeu</h1>
        <button type="button" class="bo__secondaire" @click="deconnecterMJ">Se déconnecter</button>
      </header>

      <p v-if="backoffice.message" class="bo__message">{{ backoffice.message }}</p>

      <!-- Une partie est ouverte -->
      <section v-if="partie" class="bo__carte">
        <p class="bo__etiquette">Code à donner aux joueurs</p>
        <p class="bo__code">{{ partie.code }}</p>
        <dl class="bo__infos">
          <dt>Équipe</dt>
          <dd>{{ partie.teamName }}</dd>
          <dt>Scénario</dt>
          <dd>{{ partie.scenarioTitle }}</dd>
          <dt>État</dt>
          <dd>{{ STATUTS[partie.status] ?? partie.status }}</dd>
        </dl>
        <Silhouettes v-if="backoffice.etat" :roles="backoffice.etat.roles" />
        <div class="bo__actions">
          <button v-if="partie.status === 'lobby'" type="button" @click="lancerPartie">Lancer la partie</button>
          <button v-if="partie.status === 'running'" type="button" @click="mettreEnPause">Mettre en pause</button>
          <button v-if="partie.status === 'paused'" type="button" @click="reprendrePartie">Reprendre</button>
          <button type="button" class="bo__danger" @click="terminer">Terminer la partie</button>
        </div>
      </section>

      <template v-if="partie">
        <JournalMJ />
        <TableauDeBord />
      </template>

      <!-- Aucune partie : en ouvrir une -->
      <form v-else class="bo__carte" @submit.prevent="ouvrir">
        <h2>Ouvrir une partie</h2>
        <label for="bo-scenario">Scénario</label>
        <select id="bo-scenario" v-model="scenarioChoisi">
          <option v-for="s in scenariosValides" :key="s.id" :value="s.id">{{ s.titre }} ({{ s.id }})</option>
          <!-- Les invalides sont montrés, mais impossibles à choisir : on sait qu'ils existent et pourquoi ils sont refusés. -->
          <option v-for="s in scenariosInvalides" :key="s.id" :value="s.id" disabled>{{ s.id }} : invalide, voir ci-dessous</option>
        </select>
        <label for="bo-equipe">Nom de l'équipe</label>
        <input id="bo-equipe" v-model="equipe" placeholder="Les Requins" />
        <button type="submit" :disabled="!equipe.trim() || scenariosValides.length === 0">Charger le scénario</button>

        <details v-if="scenariosInvalides.length" class="bo__invalides">
          <summary>{{ scenariosInvalides.length }} scénario(s) invalide(s), impossible(s) à charger</summary>
          <div v-for="s in scenariosInvalides" :key="s.id">
            <strong>{{ s.id }}</strong>
            <ul>
              <li v-for="(e, i) in s.erreurs" :key="i">{{ e }}</li>
            </ul>
          </div>
        </details>
      </form>
    </template>
  </main>
</template>