<script setup lang="ts">
/*
 * Journal et indices, côté MJ (back-office).
 *
 * - les indices préparés du scénario (indices/*.yml), ceux qui sont utiles
 *   maintenant en premier ; le MJ peut modifier le texte et les destinataires ;
 * - un message écrit à la main ;
 * - tout le journal de la partie, le plus récent en haut : ce que voient les
 *   joueurs, et ce que seul le MJ voit (signaux, refus, statut).
 *
 * Tout vient de `state/backoffice.ts` ; l'envoi passe par `network/backoffice.ts`.
 * Les textes sont affichés comme du texte ({{ }}), jamais interprétés.
 */
import { computed, ref } from 'vue'
import type { EnvoyerIndice, IndiceMJ, JournalEntry, JournalTypeJoueur, PourJournal } from '@escape/shared'
import { envoyerIndice } from '@/network/backoffice'
import { backoffice } from '@/state/backoffice'

const tableau = computed(() => backoffice.etat?.tableau ?? null)
const roles = computed(() => Object.keys(backoffice.etat?.roles ?? {}))
const tablettes = computed(() => backoffice.etat?.tablettes ?? [])
/** Les indices utiles maintenant d'abord. */
const indices = computed(() => [...(tableau.value?.indices ?? [])].sort((a, b) => Number(b.utile) - Number(a.utile)))

// --- Destinataires : « tous », « role:ops » ou « tablette:ops-2 » --------------
function versPour(choix: string): PourJournal {
  const [genre, valeur = ''] = choix.split(':')
  if (genre === 'role') return { roles: [valeur] }
  if (genre === 'tablette') return { tablette: valeur }
  return { tous: true }
}
function depuisPour(pour: PourJournal): string {
  if ('roles' in pour) return pour.roles.length === 1 ? `role:${pour.roles[0]}` : 'proposes'
  if ('tablette' in pour) return `tablette:${pour.tablette}`
  return 'tous'
}
function decrirePour(pour: PourJournal | undefined): string {
  if (!pour) return 'MJ seul'
  if ('tous' in pour) return 'tous'
  if ('roles' in pour) return pour.roles.join(', ')
  return pour.tablette
}

// --- Envoyer un indice préparé ---------------------------------------------------
const choisi = ref<IndiceMJ | null>(null)
const titre = ref('')
const texte = ref('')
const pourIndice = ref('tous')
const notifierIndice = ref(true)

function choisir(indice: IndiceMJ) {
  const data = indice.data as { titre?: string; texte?: string; de?: string }
  choisi.value = indice
  titre.value = indice.type === 'message' ? (data.de ?? '') : (data.titre ?? '')
  texte.value = data.texte ?? ''
  pourIndice.value = depuisPour(indice.pour)
  notifierIndice.value = indice.notifier
}

async function envoyerChoisi() {
  const indice = choisi.value
  if (!indice) return
  const champTitre = indice.type === 'message' ? 'de' : 'titre'
  const demande: EnvoyerIndice = {
    indice: indice.id,
    data: { texte: texte.value, ...(titre.value.trim() && { [champTitre]: titre.value }) },
    notifier: notifierIndice.value,
    // « proposés » : on garde les destinataires de l'indice.
    ...(pourIndice.value !== 'proposes' && { pour: versPour(pourIndice.value) }),
  }
  if ((await envoyerIndice(demande)).ok) choisi.value = null
}

// --- Écrire un message à la main -------------------------------------------------
const typeLibre = ref<JournalTypeJoueur>('message')
const auteurLibre = ref('')
const texteLibre = ref('')
const pourLibre = ref('tous')
const notifierLibre = ref(true)

async function envoyerLibre() {
  if (!texteLibre.value.trim()) return
  const champ = typeLibre.value === 'message' ? 'de' : 'titre'
  const result = await envoyerIndice({
    type: typeLibre.value,
    data: { texte: texteLibre.value, ...(auteurLibre.value.trim() && { [champ]: auteurLibre.value }) },
    pour: versPour(pourLibre.value),
    notifier: notifierLibre.value,
  })
  if (result.ok) texteLibre.value = ''
}

// --- Le journal ------------------------------------------------------------------
const toutVoir = ref(false)
const entrees = computed(() =>
  [...backoffice.journal].reverse().filter((e) => toutVoir.value || e.pour !== undefined || e.type === 'mj'),
)
const heure = (at: number) => new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** Une entrée sur une ligne, selon son type. */
function resume(e: JournalEntry): string {
  const d = e.data as Record<string, unknown>
  switch (e.type) {
    case 'signal':
      return `${d.de} → ${d.commande} : ${d.ok ? '✅' : '❌'} ${d.message ?? ''}`
    case 'refus':
      return `${d.de} → ${d.commande} : refusé (${d.message})`
    case 'session':
      return `partie : ${d.statut}`
    case 'recherche':
      return `${d.de} cherche « ${d.saisie} » : ${d.resultats} résultat(s)`
    case 'indice':
      return `${d.titre ? `${d.titre} — ` : ''}${d.texte}`
    case 'message':
      return `${d.de ? `${d.de} : ` : ''}${d.texte}`
    default:
      return String(d.texte ?? JSON.stringify(d))
  }
}
</script>

<template>
  <section v-if="tableau" class="jmj">
    <h2>Journal et indices</h2>

    <!-- Indices préparés -->
    <div class="jmj__bloc">
      <h3>Indices préparés</h3>
      <p v-if="indices.length === 0" class="jmj__gris">Aucun indice dans ce scénario (dossier indices/).</p>
      <div class="jmj__indices">
        <button
          v-for="i in indices"
          :key="i.id"
          type="button"
          class="jmj__indice"
          :class="{ 'jmj__indice--utile': i.utile, 'jmj__indice--choisi': choisi?.id === i.id }"
          :title="i.utile ? 'Utile maintenant' : 'Pas utile pour l’instant'"
          @click="choisir(i)"
        >
          {{ i.utile ? '💡' : '' }} {{ i.id }} <span class="jmj__gris">({{ i.type }})</span>
        </button>
      </div>

      <form v-if="choisi" class="jmj__form" @submit.prevent="envoyerChoisi">
        <strong>{{ choisi.id }}</strong>
        <input v-model="titre" :placeholder="choisi.type === 'message' ? 'de (facultatif)' : 'titre (facultatif)'" aria-label="Titre" />
        <textarea v-model="texte" rows="3" aria-label="Texte" />
        <div class="jmj__ligne">
          <select v-model="pourIndice" aria-label="Destinataires">
            <option value="proposes" :disabled="depuisPour(choisi.pour) !== 'proposes'">proposés : {{ decrirePour(choisi.pour) }}</option>
            <option value="tous">tous les joueurs</option>
            <option v-for="r in roles" :key="r" :value="`role:${r}`">rôle {{ r }}</option>
            <option v-for="t in tablettes" :key="t.id" :value="`tablette:${t.id}`">tablette {{ t.id }}{{ t.connectee ? '' : ' (déconnectée)' }}</option>
          </select>
          <label><input v-model="notifierIndice" type="checkbox" /> afficher à l'écran</label>
          <button type="submit" :disabled="!texte.trim()">Envoyer</button>
          <button type="button" class="jmj__secondaire" @click="choisi = null">Annuler</button>
        </div>
      </form>
    </div>

    <!-- Message libre -->
    <div class="jmj__bloc">
      <h3>Écrire aux joueurs</h3>
      <form class="jmj__form" @submit.prevent="envoyerLibre">
        <div class="jmj__ligne">
          <select v-model="typeLibre" aria-label="Type">
            <option value="message">message</option>
            <option value="indice">indice</option>
          </select>
          <input v-model="auteurLibre" :placeholder="typeLibre === 'message' ? 'de (facultatif)' : 'titre (facultatif)'" aria-label="Auteur ou titre" />
        </div>
        <textarea v-model="texteLibre" rows="2" placeholder="Texte" aria-label="Texte" />
        <div class="jmj__ligne">
          <select v-model="pourLibre" aria-label="Destinataires">
            <option value="tous">tous les joueurs</option>
            <option v-for="r in roles" :key="r" :value="`role:${r}`">rôle {{ r }}</option>
            <option v-for="t in tablettes" :key="t.id" :value="`tablette:${t.id}`">tablette {{ t.id }}{{ t.connectee ? '' : ' (déconnectée)' }}</option>
          </select>
          <label><input v-model="notifierLibre" type="checkbox" /> afficher à l'écran</label>
          <button type="submit" :disabled="!texteLibre.trim()">Envoyer</button>
        </div>
      </form>
    </div>

    <!-- Le journal -->
    <div class="jmj__bloc">
      <h3>Journal ({{ backoffice.journal.length }})</h3>
      <label class="jmj__gris">
        <input v-model="toutVoir" type="checkbox" /> tout voir (signaux, refus, statut : la mécanique, jamais montrée aux joueurs)
      </label>
      <ol class="jmj__journal">
        <li v-for="e in entrees" :key="e.id" :class="{ 'jmj__mj': e.pour === undefined }">
          <span class="jmj__gris">{{ heure(e.at) }}</span>
          <span class="jmj__type">{{ e.type }}</span>
          <span class="jmj__pour">{{ decrirePour(e.pour) }}{{ e.notifier ? ' · écran' : '' }}</span>
          <span>{{ resume(e) }}</span>
          <details v-if="e.type === 'signal'" class="jmj__trace">
            <summary>trace</summary>
            <code v-for="(l, i) in (e.data as { trace: string[] }).trace" :key="i">{{ l }}</code>
          </details>
        </li>
      </ol>
      <p v-if="entrees.length === 0" class="jmj__gris">Rien pour l'instant.</p>
    </div>
  </section>
</template>

<style scoped>
.jmj {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  max-width: 1100px;
  margin: 1rem auto 0;
  padding: 1.5rem;
  border-radius: 12px;
  background: #ffffff;
}

.jmj h2,
.jmj h3 {
  margin: 0;
}

.jmj h3 {
  margin-bottom: 0.5rem;
  font-size: 1rem;
}

.jmj__bloc {
  border-top: 1px solid #e2e8f0;
  padding-top: 0.8rem;
  font-size: 0.85rem;
}

.jmj__gris {
  color: #64748b;
  font-size: 0.8rem;
}

.jmj__indices,
.jmj__ligne {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.jmj__form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.6rem;
}

.jmj button {
  padding: 0.35rem 0.7rem;
  border: none;
  border-radius: 6px;
  background: #2563eb;
  color: #ffffff;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.jmj button:disabled {
  background: #94a3b8;
  cursor: not-allowed;
}

.jmj .jmj__secondaire,
.jmj .jmj__indice {
  background: #e2e8f0;
  color: #1e293b;
}

.jmj .jmj__indice--utile {
  background: #fef3c7;
}

.jmj .jmj__indice--choisi {
  outline: 2px solid #2563eb;
}

.jmj input,
.jmj select,
.jmj textarea {
  padding: 0.35rem 0.5rem;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font: inherit;
}

.jmj__journal {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin: 0.5rem 0 0;
  padding: 0;
  list-style: none;
}

.jmj__journal li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  align-items: baseline;
}

.jmj__mj {
  color: #64748b;
}

.jmj__type {
  min-width: 4.5rem;
  font-family: ui-monospace, monospace;
  font-size: 0.75rem;
}

.jmj__pour {
  padding: 0.05rem 0.4rem;
  border-radius: 4px;
  background: #f1f5f9;
  font-size: 0.75rem;
}

.jmj__trace code {
  display: block;
  font-size: 0.75rem;
}
</style>
