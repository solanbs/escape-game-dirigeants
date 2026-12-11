import { reactive } from 'vue'
import type { PageView } from '@escape/shared'

/**
 * Page affichée dans le faux navigateur.
 * Remplie UNIQUEMENT par network/pages.ts ; les composants la lisent sans la modifier.
 */
export type StatutPage =
  | 'aucune' // rien d'ouvert
  | 'chargement' // lecture open envoyée au navigateur, en attente de la réponse
  | 'affichee' // le serveur a répondu ok: true
  | 'introuvable' // le serveur a répondu ok: false (404)
  | 'disparue' // app:update avec ok: false (plus visible pour cette tablette)

export const pageOuverte = reactive({
  statut: 'aucune' as StatutPage,
  /** Adresse demandée par le joueur (gardée même sans page, pour la 404). */
  url: '',
  /** Page reçue du serveur ; null si aucune, introuvable ou disparue. */
  page: null as PageView | null,
})
