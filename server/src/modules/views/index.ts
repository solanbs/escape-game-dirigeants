/**
 * Module views : construit ce que voit chaque rôle (pages filtrées par
 * `visible`). Fonctions pures : tout ce dont elles ont besoin leur est passé
 * par la session. Seule porte d'entrée du module.
 *
 * Aujourd'hui : les pages (étape 2). À venir : les vues (étape 5), le journal
 * (étape 7), la recherche (étape 9).
 */
export { filterContent, page } from './pages.js'
export { isVisible } from './visible.js'
