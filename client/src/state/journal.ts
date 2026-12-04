import { reactive } from 'vue'
import type { JournalVue } from '@escape/shared'

/**
 * Le journal de cette tablette : les entrées que le serveur lui adresse
 * (annonces du scénario, indices et messages du MJ). Jamais la mécanique du jeu.
 *
 * Rempli UNIQUEMENT par network/journal.ts ; les composants le lisent sans le modifier.
 * Chaque entrée a un `type` (indice, message, scenario) : un template par type,
 * et un `data` dont la forme dépend du type (shared/src/journal/).
 */
export const journal = reactive({
  /** Toutes les entrées, de la plus ancienne à la plus récente (fenêtre Journal). */
  entrees: [] as JournalVue[],
  /**
   * Les entrées à afficher à l'écran (`notifier: true`), arrivées depuis la
   * connexion et pas encore fermées par le joueur (fermerNotification).
   */
  notifications: [] as JournalVue[],
})
