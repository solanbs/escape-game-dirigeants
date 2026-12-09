/**
 * Le journal de la tablette : le seul fichier qui en parle au serveur
 * (protocole : docs/architecture.md, sections 7 et 9). Remplit state/journal.ts.
 *
 *   - `journal` : à chaque (re)connexion, TOUT le journal de cette tablette ;
 *     une tablette qui redémarre retrouve donc tout, indices compris ;
 *   - `journal:add` : une nouvelle entrée qui la concerne, poussée par le serveur
 *     (le master a coupé l'alarme, le MJ envoie un indice…).
 *
 * Le texte vient du scénario ou du MJ : l'afficher comme du texte ({{ }}),
 * jamais avec v-html.
 */
import type { JournalVue } from '@escape/shared'
import { journal } from '@/state/journal'
import { socket } from './socket'

// ---------------------------------------------------------------------------
// Ce qu'appellent les composants
// ---------------------------------------------------------------------------

/** Le joueur ferme une notification à l'écran (l'entrée reste dans le journal). */
export function fermerNotification(id: string): void {
  journal.notifications = journal.notifications.filter((e) => e.id !== id)
}

// ---------------------------------------------------------------------------
// Les messages du serveur → l'état
// ---------------------------------------------------------------------------

/** (Re)connexion : le journal complet remplace l'ancien. Pas de nouvelle notification : rien de neuf. */
socket.on('journal', (entrees: JournalVue[]) => {
  journal.entrees = entrees
  journal.notifications = journal.notifications.filter((n) => entrees.some((e) => e.id === n.id))
})

/** Une nouvelle entrée ; affichée à l'écran si le serveur le demande. */
socket.on('journal:add', (entree: JournalVue) => {
  if (journal.entrees.some((e) => e.id === entree.id)) return
  journal.entrees.push(entree)
  if (entree.notifier) journal.notifications.push(entree)
})

/** Fin de partie : on oublie tout. */
socket.on('partie:terminee', () => {
  journal.entrees = []
  journal.notifications = []
})
