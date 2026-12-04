import { reactive } from 'vue'
import type { EtatPartie, ViewState } from '@escape/shared'

/**
 * État de la connexion de cette tablette.
 *
 * Rempli UNIQUEMENT par network/connexion.ts ; les composants le lisent
 * (ex. `connexion.statut === 'connectee'`) et ne le modifient jamais.
 */
export type StatutConnexion =
  /** Pas connectée : on affiche l'écran de connexion. */
  | 'deconnectee'
  /** Connexion en cours (mot de passe envoyé, ou reprise avec le jeton). */
  | 'en-cours'
  /** Connectée : le serveur a envoyé `welcome`. */
  | 'connectee'

export const connexion = reactive({
  statut: 'deconnectee' as StatutConnexion,
  /** Rôle donné par le serveur (master, ops…), d'après le mot de passe. */
  role: '',
  /** Écran à afficher pour ce rôle (config.yaml du scénario), ex. « bureau ». */
  ecran: '',
  /** Identifiant de cette tablette (« ops-2 »), à montrer au MJ s'il veut lui envoyer un indice. */
  tablette: '',
  /**
   * Avance de l'horloge du serveur sur celle de la tablette (ms). Un compte à rebours
   * donne sa fin en heure du serveur (`finMs`) : restant = finMs − (Date.now() + decalageServeurMs).
   */
  decalageServeurMs: 0,
  /** Le serveur est-il joignable en ce moment ? (faux pendant une coupure réseau) */
  enLigne: false,
  /** Dernier message d'erreur à montrer à l'utilisateur, vide sinon. */
  erreur: '',
  /** État de la partie (statut, places par rôle) : sert à la salle d'attente. */
  partie: null as EtatPartie | null,
  /**
   * Ce que voit la tablette, poussé par le serveur : son écran et les nœuds de son
   * rôle (`nodes` : applications, champs de saisie…, avec leur `id` à utiliser
   * pour envoyer une commande `cmd`). Null avant la première vue.
   */
  vue: null as ViewState | null,
})
