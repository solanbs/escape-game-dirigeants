<script setup lang="ts">
/*
 * Tableau de bord du MJ (back-office) : tout le scénario et où en est la partie.
 *
 * - les nœuds : actifs ou non, leur état, leur config (réponses comprises),
 *   qui les voit ; un bouton par sortie pour la déclencher (bo:force) ;
 * - forcer une entrée avec une valeur (ex. submit d'un code) ;
 * - le temps de jeu et les comptes à rebours en cours (Timer, Delay) ;
 * - les sorties déjà déclenchées, dans l'ordre ;
 * - les pages : qui voit chaque page et chaque partie, et sous quelle condition ;
 * - « voir comme » : exactement ce que reçoit une tablette d'un rôle.
 *
 * Tout vient de `state/backoffice.ts` (bo:etat, poussé à chaque changement) ;
 * les actions passent par `network/backoffice.ts`.
 */
import { computed, ref, watch } from 'vue'
import type { RegleExpliquee } from '@escape/shared'
import { forcer, voirComme } from '@/network/backoffice'
import { backoffice } from '@/state/backoffice'

const tableau = computed(() => backoffice.etat?.tableau ?? null)
const roles = computed(() => Object.keys(backoffice.etat?.roles ?? {}))

// --- Forcer une entrée -------------------------------------------------------
const noeudChoisi = ref('')
const entreeChoisie = ref('')
const valeur = ref('')
const entrees = computed(() => tableau.value?.noeuds.find((n) => n.id === noeudChoisi.value)?.entrees ?? [])
watch(entrees, (liste) => {
  if (!liste.includes(entreeChoisie.value)) entreeChoisie.value = liste[0] ?? ''
})

function forcerEntree() {
  if (!noeudChoisi.value || !entreeChoisie.value) return
  void forcer({ node: noeudChoisi.value, input: entreeChoisie.value, ...(valeur.value && { payload: valeur.value }) })
  valeur.value = ''
}

// --- Pages ----------------------------------------------------------------------
const filtre = ref('')
/** Par défaut, seulement les pages qui ont des parties conditionnelles (les plus utiles à suivre). */
const toutesLesPages = ref(false)
const pages = computed(() =>
  (tableau.value?.pages ?? []).filter(
    (p) => (toutesLesPages.value || p.parties.length > 0) && p.url.includes(filtre.value.trim()),
  ),
)

// --- Affichage ------------------------------------------------------------------
const ETATS: Record<RegleExpliquee['etat'], string> = { visible: 'visible', 'a-venir': 'à venir', disparu: 'disparu' }

function regle(r: RegleExpliquee): string {
  const qui = r.roles.length ? r.roles.join(', ') : 'personne'
  const quand = [
    ...(r.after.length ? [`après ${r.after.join(' + ')}`] : []),
    ...(r.before.length ? [`jusqu'à ${r.before.join(' ou ')}`] : []),
  ]
  return `${qui}${quand.length ? ` · ${quand.join(' · ')}` : ''} : ${ETATS[r.etat]}`
}

const court = (v: unknown) => (v === undefined ? '' : JSON.stringify(v))
const mmss = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, '0')}`
</script>

<template>
  <section v-if="tableau" class="tdb">
    <h2>Tableau de bord</h2>

    <!-- Les nœuds -->
    <div class="tdb__bloc">
      <h3>Nœuds du scénario</h3>
      <div class="tdb__defile">
        <table class="tdb__table">
          <thead>
            <tr>
              <th>Nœud</th>
              <th>État</th>
              <th>Config</th>
              <th>Qui le voit</th>
              <th>Déclencher une sortie</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="n in tableau.noeuds" :key="n.id" :class="{ 'tdb__inactif': !n.enabled }">
              <td>
                <strong>{{ n.id }}</strong>
                <span class="tdb__type">{{ n.type }}{{ n.enabled ? '' : ' · inactif' }}</span>
                <span v-if="n.allow.length" class="tdb__type">agit : {{ n.allow.join(', ') }}</span>
              </td>
              <td><code>{{ court(n.etat) }}</code></td>
              <td><code>{{ court(n.config) }}</code></td>
              <td>
                <span v-for="(r, i) in n.visibilite" :key="i" class="tdb__regle" :class="`tdb__regle--${r.etat}`">{{ regle(r) }}</span>
                <span v-if="n.visibilite.length === 0" class="tdb__type">MJ seulement</span>
              </td>
              <td>
                <button
                  v-for="s in n.sorties"
                  :key="s"
                  type="button"
                  class="tdb__sortie"
                  :class="{ 'tdb__sortie--faite': tableau.fired.includes(`${n.id}.${s}`) }"
                  :title="`Déclencher ${n.id}.${s} et suivre ses liens`"
                  @click="forcer({ node: n.id, output: s })"
                >
                  ⚡ {{ s }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <form class="tdb__forcer" @submit.prevent="forcerEntree">
        <span>Forcer une entrée :</span>
        <select v-model="noeudChoisi" aria-label="Nœud">
          <option value="" disabled>nœud…</option>
          <option v-for="n in tableau.noeuds" :key="n.id" :value="n.id">{{ n.id }}</option>
        </select>
        <select v-model="entreeChoisie" aria-label="Entrée" :disabled="!noeudChoisi">
          <option v-for="e in entrees" :key="e" :value="e">{{ e }}</option>
        </select>
        <input v-model="valeur" placeholder="valeur (facultatif)" aria-label="Valeur" />
        <button type="submit" :disabled="!noeudChoisi">▶ Envoyer</button>
      </form>
    </div>

    <!-- Le temps -->
    <div class="tdb__bloc">
      <h3>Temps de jeu : {{ mmss(tableau.tempsDeJeuMs) }} <span class="tdb__type">(pauses exclues, au dernier changement)</span></h3>
      <p v-if="tableau.minuteurs.length === 0" class="tdb__type">Aucun compte à rebours en cours.</p>
      <ul>
        <li v-for="m in tableau.minuteurs" :key="`${m.noeud}.${m.entree}`">
          ⏱ <strong>{{ m.noeud }}</strong> dans {{ mmss(m.restantMs) }}
          <button type="button" class="tdb__sortie" :title="`Déclencher ${m.noeud}.${m.entree} tout de suite`" @click="forcer({ node: m.noeud, input: m.entree })">
            ⚡ maintenant
          </button>
        </li>
      </ul>
    </div>

    <!-- Sorties déclenchées -->
    <div class="tdb__bloc">
      <h3>Sorties déclenchées ({{ tableau.fired.length }})</h3>
      <p v-if="tableau.fired.length === 0" class="tdb__type">Rien pour l'instant.</p>
      <ol class="tdb__fired">
        <li v-for="f in tableau.fired" :key="f">{{ f }}</li>
      </ol>
    </div>

    <!-- Voir comme -->
    <div class="tdb__bloc">
      <h3>Voir comme</h3>
      <div class="tdb__roles">
        <button v-for="r in roles" :key="r" type="button" class="tdb__secondaire" @click="voirComme(r)">{{ r }}</button>
      </div>
      <div v-if="backoffice.vueComme" class="tdb__vuecomme">
        <p>
          Une tablette <strong>{{ backoffice.vueComme.role }}</strong> (écran « {{ backoffice.vueComme.vue.ecran }} ») voit
          <strong>{{ backoffice.vueComme.vue.nodes.length }}</strong> nœud(s) et peut ouvrir
          <strong>{{ backoffice.vueComme.pages.length }}</strong> page(s).
          <span class="tdb__type">(au moment du clic)</span>
        </p>
        <p>Nœuds : <code v-for="n in backoffice.vueComme.vue.nodes" :key="n.id" class="tdb__puce">{{ n.id }}</code></p>
        <details>
          <summary>Pages</summary>
          <ul>
            <li v-for="p in backoffice.vueComme.pages" :key="p.url">{{ p.url }} <span class="tdb__type">{{ p.template }}</span></li>
          </ul>
        </details>
      </div>
    </div>

    <!-- Pages -->
    <div class="tdb__bloc">
      <h3>Pages</h3>
      <div class="tdb__filtres">
        <input v-model="filtre" placeholder="filtrer par url" aria-label="Filtrer les pages" />
        <label><input v-model="toutesLesPages" type="checkbox" /> toutes les pages (sinon : celles qui changent en cours de partie)</label>
      </div>
      <div v-for="p in pages" :key="p.url" class="tdb__page">
        <p>
          <strong>{{ p.url }}</strong> <span class="tdb__type">{{ p.template }}</span>
          <span v-for="(r, i) in p.regles" :key="i" class="tdb__regle" :class="`tdb__regle--${r.etat}`">{{ regle(r) }}</span>
        </p>
        <ul v-if="p.parties.length">
          <li v-for="part in p.parties" :key="part.chemin">
            <code>{{ part.id ?? part.chemin }}</code>
            <span v-for="(r, i) in part.regles" :key="i" class="tdb__regle" :class="`tdb__regle--${r.etat}`">{{ regle(r) }}</span>
          </li>
        </ul>
      </div>
      <p v-if="pages.length === 0" class="tdb__type">Aucune page.</p>
    </div>
  </section>
</template>

<style scoped>
.tdb {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  max-width: 1100px;
  margin: 1rem auto 0;
  padding: 1.5rem;
  border-radius: 12px;
  background: #ffffff;
}

.tdb h2,
.tdb h3 {
  margin: 0;
}

.tdb h3 {
  margin-bottom: 0.5rem;
  font-size: 1rem;
}

.tdb__bloc {
  border-top: 1px solid #e2e8f0;
  padding-top: 0.8rem;
}

.tdb__defile {
  overflow-x: auto;
}

.tdb__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.tdb__table th,
.tdb__table td {
  padding: 0.4rem 0.5rem;
  border-bottom: 1px solid #f1f5f9;
  text-align: left;
  vertical-align: top;
}

.tdb__table code {
  font-size: 0.75rem;
  word-break: break-all;
}

.tdb__inactif td {
  color: #94a3b8;
}

.tdb__type {
  display: block;
  color: #64748b;
  font-size: 0.75rem;
}

.tdb__regle {
  display: inline-block;
  margin: 0.1rem 0.2rem 0.1rem 0;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
  font-size: 0.75rem;
}

.tdb__regle--visible {
  background: #dcfce7;
  color: #166534;
}

.tdb__regle--a-venir {
  background: #f1f5f9;
  color: #475569;
}

.tdb__regle--disparu {
  background: #fee2e2;
  color: #991b1b;
}

.tdb button {
  padding: 0.35rem 0.7rem;
  border: none;
  border-radius: 6px;
  background: #2563eb;
  color: #ffffff;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.tdb button:disabled {
  background: #94a3b8;
  cursor: not-allowed;
}

.tdb .tdb__sortie {
  margin: 0 0.25rem 0.25rem 0;
  background: #f59e0b;
}

.tdb .tdb__sortie--faite {
  background: #16a34a;
}

.tdb .tdb__secondaire {
  background: #334155;
}

.tdb input,
.tdb select {
  padding: 0.35rem 0.5rem;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-size: 0.85rem;
}

.tdb__forcer,
.tdb__filtres,
.tdb__roles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.6rem;
  font-size: 0.85rem;
}

.tdb__fired {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 1.6rem;
  margin: 0;
  padding-left: 1.2rem;
  font-family: ui-monospace, monospace;
  font-size: 0.8rem;
}

.tdb__vuecomme {
  margin-top: 0.6rem;
  font-size: 0.85rem;
}

.tdb__puce {
  margin-right: 0.3rem;
}

.tdb__page {
  margin-bottom: 0.5rem;
  font-size: 0.85rem;
}

.tdb__page p {
  margin: 0.2rem 0;
}

.tdb__page ul {
  margin: 0;
}
</style>
