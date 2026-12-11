/*
 * Les actions des joueurs (champ de saisie, application…) envoyées au serveur.
 * Le front ne juge jamais la réponse : il transmet, le serveur décide et renvoie
 * { ok, message?, data? } (ex. « Accès accepté »). Les conséquences (vue, pages, journal)
 * arrivent ensuite d'elles-mêmes, par view / app:update / journal:add.
 */
import type { Command, CommandResult } from '@escape/shared'
import { socket } from './socket'

/** Délai maximum d'attente d'une réponse du serveur. */
const DELAI_MS = 5000

// ---------------------------------------------------------------------------
// Ce qu'appellent les composants
// ---------------------------------------------------------------------------

/** Envoie `input` (avec `payload`) au nœud `node` ; renvoie la réponse du serveur. */
export async function envoyer(node: string, input: string, payload?: unknown): Promise<CommandResult> {
  try {
    return await socket.timeout(DELAI_MS).emitWithAck('cmd', { node, input, payload } satisfies Command)
  } catch {
    return { ok: false, message: 'Pas de réponse du serveur' }
  }
}
