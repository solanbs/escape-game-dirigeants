import type { JournalEntry } from '@escape/shared'
import type { Session, SessionRepo } from '../session/index.js'

/**
 * Stockage en mémoire : perdu au redémarrage.
 * Suffisant pour les tests et la démo ; SQLite implémentera la même interface.
 */
export class MemorySessionRepo implements SessionRepo {
  readonly sessions = new Map<string, Session>()
  readonly journals = new Map<string, JournalEntry[]>()

  loadActive(): Session | null {
    for (const session of this.sessions.values()) {
      if (session.status !== 'ended') return structuredClone(session)
    }
    return null
  }

  save(session: Session): void {
    this.sessions.set(session.id, structuredClone(session))
  }

  appendJournal(sessionId: string, entry: JournalEntry): void {
    const list = this.journals.get(sessionId) ?? []
    list.push(structuredClone(entry))
    this.journals.set(sessionId, list)
  }

  journal(sessionId: string): JournalEntry[] {
    return structuredClone(this.journals.get(sessionId) ?? [])
  }
}
