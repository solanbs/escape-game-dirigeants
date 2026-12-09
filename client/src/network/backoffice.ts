/**
 * Liaison du back-office du MJ avec le serveur (namespace Socket.IO /backoffice).
 *
 * Même modèle que network/connexion.ts : les composants appellent ces fonctions
 * et lisent `state/backoffice.ts`. Le back-office a sa propre connexion, séparée
 * de celle des joueurs : un autre portail, une autre authentification.
 *
 * Messages (docs/architecture.md, section 9) :
 *   - connexion : `{ identifiant, motDePasse }` ou `{ token }` ;
 *   - le serveur envoie `bo:welcome` { token } puis `bo:etat` après chaque changement ;
 *   - commandes : `bo:charger` { scenario, equipe }, `bo:lancer`, `bo:pause`,
 *     `bo:reprendre`, `bo:terminer`, `bo:force` (une entrée ou une sortie d'un nœud),
 *     avec une réponse { ok, message } ;
 *   - `bo:seeAs` { role } : ce que reçoit une tablette de ce rôle (sa vue, ses pages) ;
 *   - `bo:indice` : envoyer un indice préparé ou écrit à la main ;
 *   - `bo:journal` (tout le journal, à la connexion) puis `bo:journal:add` (chaque entrée).
 */
import { io } from 'socket.io-client'
import type {
  BackofficeState,
  BackofficeWelcome,
  ChargerPartie,
  CommandResult,
  EnvoyerIndice,
  Forcer,
  JournalEntry,
  VoirCommeResult,
} from '@escape/shared'
import { backoffice } from '@/state/backoffice'

const CLE_JETON = 'escape:jeton-mj'

/** Connexion du back-office (même origine que la page, namespace /backoffice). */
const socket = io('/backoffice', { autoConnect: false })

// ---------------------------------------------------------------------------
// Ce qu'appellent les composants
// ---------------------------------------------------------------------------

export function connecterMJ(identifiant: string, motDePasse: string): void {
  connecter({ identifiant: identifiant.trim(), motDePasse })
}

/** Au chargement de la page : reprendre la connexion avec le jeton gardé, s'il existe. */
export function reprendreMJ(): void {
  const jeton = lire()
  if (jeton) connecter({ token: jeton })
}

export function deconnecterMJ(): void {
  oublier()
  socket.disconnect()
  Object.assign(backoffice, { statut: 'deconnecte', etat: null, vueComme: null, journal: [], message: '', erreur: '' })
}

export const chargerScenario = (scenario: string, equipe: string) =>
  commande('bo:charger', { scenario, equipe } satisfies ChargerPartie)
export const lancerPartie = () => commande('bo:lancer')
export const mettreEnPause = () => commande('bo:pause')
export const reprendrePartie = () => commande('bo:reprendre')
export const terminerPartie = () => commande('bo:terminer')
export const forcer = (cible: Forcer) => commande('bo:force', cible)
/** Un indice préparé (`indice`, éventuellement modifié) ou écrit à la main (`type` + `data`). */
export const envoyerIndice = (demande: EnvoyerIndice) => commande('bo:indice', demande)

/** Ce que voit une tablette de ce rôle, rangé dans `backoffice.vueComme`. */
export function voirComme(role: string): void {
  socket.emit('bo:seeAs', { role }, (result: VoirCommeResult) => {
    if (result.ok) backoffice.vueComme = { role, vue: result.vue, pages: result.pages }
    else backoffice.message = `❌ ${result.message}`
  })
}

// ---------------------------------------------------------------------------
// Les réponses du serveur → l'état
// ---------------------------------------------------------------------------

socket.on('bo:welcome', (welcome: BackofficeWelcome) => {
  garder(welcome.token)
  socket.auth = { token: welcome.token }
  Object.assign(backoffice, { statut: 'connecte', erreur: '' })
})

socket.on('bo:etat', (etat: BackofficeState) => {
  backoffice.etat = etat
})

/** À la connexion, et quand le MJ ouvre une nouvelle partie : tout le journal. */
socket.on('bo:journal', (entrees: JournalEntry[]) => {
  backoffice.journal = entrees
})

socket.on('bo:journal:add', (entree: JournalEntry) => {
  backoffice.journal.push(entree)
})

socket.on('connect_error', (err: Error) => {
  if (socket.active) return // serveur injoignable : socket.io réessaie
  if (err.message === 'jeton inconnu') oublier()
  Object.assign(backoffice, {
    statut: 'deconnecte',
    erreur: err.message === 'jeton inconnu' ? 'Session expirée, reconnectez-vous.' : 'Identifiant ou mot de passe incorrect.',
  })
})

// ---------------------------------------------------------------------------
// Détails
// ---------------------------------------------------------------------------

function connecter(auth: object): void {
  Object.assign(backoffice, { statut: 'en-cours', erreur: '' })
  socket.auth = auth
  socket.disconnect().connect()
}

/** Envoie une commande ; la réponse du serveur est affichée dans `backoffice.message`. */
function commande(event: string, payload?: unknown): Promise<CommandResult> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (result: CommandResult) => {
      backoffice.message = result.ok ? `✅ ${result.message ?? ''}` : `❌ ${result.message ?? 'refusé'}`
      resolve(result)
    })
  })
}

function lire(): string | null {
  try {
    return localStorage.getItem(CLE_JETON)
  } catch {
    return null
  }
}
function garder(jeton: string): void {
  try {
    localStorage.setItem(CLE_JETON, jeton)
  } catch {
    /* stockage indisponible */
  }
}
function oublier(): void {
  try {
    localStorage.removeItem(CLE_JETON)
  } catch {
    /* stockage indisponible */
  }
}
