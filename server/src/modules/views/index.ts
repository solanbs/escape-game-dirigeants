/**
 * Module views : construit ce que voit chaque rôle (pages et nœuds filtrés par
 * `visible`) et l'explique pour le tableau de bord du MJ. Fonctions pures :
 * tout ce dont elles ont besoin leur est passé par la session. Seule porte
 * d'entrée du module.
 *
 * Aussi : le journal de chaque tablette et le faux Google.
 */
export { explainCondition, explainPages } from './explain.js'
export { journalEntryFor, journalFor } from './journal.js'
export { filterContent, page, visiblePages } from './pages.js'
export { search } from './search.js'
export { isVisible } from './visible.js'
