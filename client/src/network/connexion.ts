/**
 * Connexion de la tablette au serveur : l'exemple de référence de la liaison
 * front ↔ back (protocole : docs/architecture.md, sections 8 et 9).
 *
 * Le principe, pour tout ce qui suivra (pages, commandes…) :
 *   1. un composant appelle une fonction exportée ici (ex. `seConnecter`) ;
 *   2. cette fonction parle au serveur par le socket ;
 *   3. les réponses du serveur mettent à jour l'état (`state/connexion.ts`) ;
 *   4. le composant, qui lit cet état, se redessine tout seul (Vue).
 * Un composant n'importe donc jamais `socket.io-client`.
 *
 * Le déroulé d'une connexion :
 *   - le MJ a ouvert une partie depuis le back-office : elle a un code (ex. K7QX) ;
 *   - première fois : `io({ auth: { code, password } })` → le serveur répond
 *     `welcome` { role, ecran, token } ou refuse (« aucune partie ouverte »,
 *     « code de partie inconnu », « mot de passe inconnu », « nombre maximum
 *     de joueurs atteint ») ;
 *   - le jeton est gardé dans le navigateur : après un rechargement de la page
 *     ou une coupure réseau, on se reconnecte avec `{ token }`, sans mot de passe ;
 *   - si le serveur refuse le jeton (« jeton inconnu », par exemple après son
 *     redémarrage), on revient à l'écran de connexion ;
 *   - quand le MJ termine la partie, le serveur envoie `partie:terminee` : retour
 *     à l'écran de connexion ;
 *   - le serveur pousse `view` (ce que voit la tablette) à la connexion et à chaque
 *     changement : rangée dans `connexion.vue` ;
 *   - le journal de la tablette (`journal`, `journal:add`) : network/journal.ts.
 */
import type { EtatPartie, PartieTerminee, ViewState, Welcome } from '@escape/shared'
import { connexion } from '@/state/connexion'
import { socket } from './socket'
// Le journal arrive dès la connexion : on l'écoute dès maintenant.
import './journal'

/** Clé du jeton de reconnexion dans le stockage du navigateur. */
const CLE_JETON = 'escape:jeton'

// ---------------------------------------------------------------------------
// Ce qu'appellent les composants
// ---------------------------------------------------------------------------

/** Se connecter avec le code de la partie et le mot de passe d'un rôle (écran de connexion). */
export function seConnecter(code: string, motDePasse: string): void {
  if (!code.trim() || !motDePasse.trim()) {
    connexion.erreur = 'Saisissez le code de la partie et le mot de passe.'
    return
  }
  connecter({ code: code.trim().toUpperCase(), password: motDePasse })
}

/**
 * Au démarrage de l'application : si un jeton est gardé, reprendre la
 * connexion sans redemander le mot de passe. Sinon, rien (écran de connexion).
 */
export function reprendreConnexion(): void {
  const jeton = lireJeton()
  if (jeton) connecter({ token: jeton })
}

/** Se déconnecter : la place est libérée sur le serveur, le jeton est oublié. */
export function seDeconnecter(): void {
  oublierJeton()
  socket.disconnect()
  Object.assign(connexion, { statut: 'deconnectee', role: '', ecran: '', tablette: '', enLigne: false, erreur: '', partie: null, vue: null })
}

// ---------------------------------------------------------------------------
// Les réponses du serveur → l'état
// ---------------------------------------------------------------------------

/** Connexion acceptée. */
socket.on('welcome', (welcome: Welcome) => {
  garderJeton(welcome.token)
  // Les reconnexions automatiques (coupure réseau) utiliseront le jeton.
  socket.auth = { token: welcome.token }
  Object.assign(connexion, {
    statut: 'connectee',
    role: welcome.role,
    ecran: welcome.ecran,
    tablette: welcome.tablette,
    decalageServeurMs: welcome.heureServeur - Date.now(),
    enLigne: true,
    erreur: '',
  })
})

/** Connexion impossible : refus du serveur, ou serveur injoignable. */
socket.on('connect_error', (err: Error) => {
  // Serveur injoignable : socket.io réessaie tout seul, on attend.
  if (socket.active) {
    connexion.enLigne = false
    return
  }

  // Refus du serveur (définitif) : on revient à l'écran de connexion.
  if (err.message === 'jeton inconnu') {
    oublierJeton()
    connexion.erreur = 'Votre session a expiré. Reconnectez-vous.'
  } else {
    connexion.erreur = traduireRefus(err.message)
  }
  Object.assign(connexion, { statut: 'deconnectee', role: '', ecran: '', tablette: '', enLigne: false, partie: null, vue: null })
})

/**
 * Ce que voit cette tablette (son écran, les nœuds de son rôle : applications,
 * champs de saisie…). Le serveur l'envoie à la connexion, puis chaque fois
 * qu'elle change, sans qu'on la demande : action d'un autre joueur, du MJ, de l'IoT…
 */
socket.on('view', (vue: ViewState) => {
  connexion.vue = vue
})

/** État de la partie (salle d'attente, lancement, pause) : envoyé à chaque changement. */
socket.on('partie:etat', (etat: EtatPartie) => {
  connexion.partie = etat
})

/** Le MJ a terminé la partie : retour à l'écran de connexion. */
socket.on('partie:terminee', (fin: PartieTerminee) => {
  oublierJeton()
  Object.assign(connexion, { statut: 'deconnectee', role: '', ecran: '', tablette: '', enLigne: false, erreur: fin.message, partie: null, vue: null })
})

/** Coupure réseau : on reste « connectée », socket.io se reconnecte avec le jeton. */
socket.on('disconnect', () => {
  connexion.enLigne = false
})

// ---------------------------------------------------------------------------
// Détails
// ---------------------------------------------------------------------------

function connecter(auth: { code: string; password: string } | { token: string }): void {
  connexion.statut = 'en-cours'
  connexion.erreur = ''
  socket.auth = auth
  // Repartir d'une connexion propre (utile si une tentative précédente a échoué).
  socket.disconnect().connect()
}

/** Les messages du serveur, formulés pour l'écran de connexion. */
function traduireRefus(message: string): string {
  switch (message) {
    case 'aucune partie ouverte':
      return "Aucune partie n'est ouverte pour l'instant : attendez le maître du jeu."
    case 'code de partie inconnu':
      return 'Code de partie inconnu.'
    case 'mot de passe inconnu':
      return 'Mot de passe incorrect.'
    case 'nombre maximum de joueurs atteint':
      return 'Toutes les places de ce rôle sont déjà prises.'
    default:
      return `Connexion refusée : ${message}`
  }
}

// Le stockage du navigateur peut être indisponible (navigation privée…) :
// la connexion marche quand même, seul le retour sans mot de passe est perdu.
function lireJeton(): string | null {
  try {
    return localStorage.getItem(CLE_JETON)
  } catch {
    return null
  }
}

function garderJeton(jeton: string): void {
  try {
    localStorage.setItem(CLE_JETON, jeton)
  } catch {
    /* stockage indisponible */
  }
}

function oublierJeton(): void {
  try {
    localStorage.removeItem(CLE_JETON)
  } catch {
    /* stockage indisponible */
  }
}
