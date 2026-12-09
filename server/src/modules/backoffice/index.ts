/**
 * Module backoffice : le portail du MJ (compte, connexion, commandes de partie).
 * Le seul module qui connaît le MJ. Seule porte d'entrée du module.
 *
 * Aujourd'hui : compte, charger un scénario (ouvrir une partie), lancer,
 * pause, reprise, fin. À venir : tableau de bord, « voir comme… », forcer une
 * action, indices (docs/plan-back.md).
 */
export { createGmAccount, GM_LOGIN, GmAccountError } from './account.js'
export type { GmAccount } from './account.js'
export { attachBackoffice } from './backoffice.js'
export type { Backoffice, BackofficeDeps } from './backoffice.js'
