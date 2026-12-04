/**
 * Ce qu'une tablette voit du journal : seulement les entrées qui lui sont
 * adressées (`pour` : tous, son rôle ou elle-même), sans le `pour`.
 * Une entrée sans `pour` (signaux, statut, refus…) n'est vue que par le MJ.
 */
import type { JournalEntry, JournalTypeJoueur, JournalVue } from '@escape/shared'

/** L'entrée telle que la voit cette tablette, ou null si elle ne la concerne pas. */
export function journalEntryFor(entry: JournalEntry, role: string, tablette: string): JournalVue | null {
  const pour = entry.pour
  if (!pour) return null
  const concerne = 'tous' in pour || ('roles' in pour && pour.roles.includes(role)) || ('tablette' in pour && pour.tablette === tablette)
  if (!concerne) return null
  return { id: entry.id, at: entry.at, type: entry.type as JournalTypeJoueur, data: entry.data, notifier: entry.notifier }
}

/** Tout le journal de cette tablette, dans l'ordre. */
export function journalFor(entries: readonly JournalEntry[], role: string, tablette: string): JournalVue[] {
  return entries.flatMap((entry) => journalEntryFor(entry, role, tablette) ?? [])
}
