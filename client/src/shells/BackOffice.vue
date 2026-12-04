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

<style scoped>
.bo {
  min-height: 100vh;
  padding: 2rem 1rem;
  background: #0f172a;
  color: #1e293b;
  font-family: system-ui, sans-serif;
}

.bo h1 {
  margin: 0;
  font-size: 1.4rem;
}

.bo__entete {
  display: flex;
  justify-content: space-between;
  align-items: center;
  max-width: 560px;
  margin: 0 auto 1rem;
  color: #f8fafc;
}

.bo__carte {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  max-width: 560px;
  margin: 0 auto;
  padding: 1.5rem;
  border-radius: 12px;
  background: #ffffff;
}

.bo__connexion {
  max-width: 380px;
  margin-top: 10vh;
}

.bo__aide {
  margin: 0 0 0.5rem;
  color: #64748b;
  font-size: 0.9rem;
}

.bo label,
.bo__etiquette {
  font-weight: 600;
  font-size: 0.9rem;
}

.bo input,
.bo select {
  padding: 0.6rem 0.7rem;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 1rem;
}

.bo button {
  padding: 0.65rem 1rem;
  border: none;
  border-radius: 6px;
  background: #2563eb;
  color: #ffffff;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
}

.bo button:disabled {
  background: #94a3b8;
  cursor: not-allowed;
}

.bo .bo__secondaire {
  background: #334155;
}

.bo .bo__danger {
  background: #b91c1c;
}

.bo__message {
  max-width: 560px;
  margin: 0 auto 1rem;
  padding: 0.6rem 0.8rem;
  border-radius: 6px;
  background: #e2e8f0;
}

.bo__erreur {
  margin: 0;
  padding: 0.5rem 0.7rem;
  border-radius: 6px;
  background: #fee2e2;
  color: #991b1b;
}

.bo__etiquette {
  margin: 0;
  color: #64748b;
}

.bo__code {
  margin: 0;
  font-family: ui-monospace, monospace;
  font-size: 3.5rem;
  font-weight: 700;
  letter-spacing: 0.25em;
}

.bo__infos {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.4rem 1rem;
  margin: 0.5rem 0;
}

.bo__infos dt {
  color: #64748b;
}

.bo__infos dd {
  margin: 0;
}


.bo__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.bo__invalides {
  margin-top: 0.5rem;
  color: #991b1b;
  font-size: 0.85rem;
}
</style>
