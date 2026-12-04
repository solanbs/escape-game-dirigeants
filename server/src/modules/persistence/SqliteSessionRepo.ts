/**
 * Stockage SQLite : un redémarrage du serveur en pleine partie ne perd rien
 * (session, état du moteur et réveils, horloge de jeu, journal, jetons des tablettes).
 *
 * SQLite intégré à Node (node:sqlite) : aucune dépendance native à compiler.
 * Même interface que MemorySessionRepo ; branché dans index.ts.
 *
 * Tables :
 *   sessions (id, status, data)     data = la session complète (JSON)
 *   journal  (session_id, seq, entry)
 *   tablets  (session_id, token, role, id)   le jeton est un secret : jamais loggé
 */
import { DatabaseSync } from 'node:sqlite'
import type { JournalEntry } from '@escape/shared'
import type { Session, SessionRepo, TabletRecord } from '../session/index.js'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id     TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  data   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS journal (
  session_id TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  entry      TEXT NOT NULL,
  PRIMARY KEY (session_id, seq)
);
CREATE TABLE IF NOT EXISTS tablets (
  session_id TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  token      TEXT NOT NULL,
  role       TEXT NOT NULL,
  id         TEXT NOT NULL,
  PRIMARY KEY (session_id, token)
);
`

export class SqliteSessionRepo implements SessionRepo {
  private readonly db: DatabaseSync

  /** @param file chemin du fichier SQLite (créé s'il n'existe pas), ou ':memory:' */
  constructor(file: string) {
    this.db = new DatabaseSync(file)
    // WAL : une écriture par action, sans bloquer les lectures ; sûr en cas d'arrêt brutal.
    if (file !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec(SCHEMA)
  }

  loadActive(): Session | null {
    const row = this.db.prepare(`SELECT data FROM sessions WHERE status != 'ended' ORDER BY rowid DESC LIMIT 1`).get() as
      | { data: string }
      | undefined
    return row ? (JSON.parse(row.data) as Session) : null
  }

  exists(sessionId: string): boolean {
    return this.db.prepare(`SELECT 1 FROM sessions WHERE id = ?`).get(sessionId) !== undefined
  }

  save(session: Session): void {
    this.db
      .prepare(`INSERT INTO sessions (id, status, data) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET status = excluded.status, data = excluded.data`)
      .run(session.id, session.status, JSON.stringify(session))
  }

  appendJournal(sessionId: string, entry: JournalEntry): void {
    this.db
      .prepare(`INSERT INTO journal (session_id, seq, entry) VALUES (?, (SELECT COUNT(*) FROM journal WHERE session_id = ?), ?)`)
      .run(sessionId, sessionId, JSON.stringify(entry))
  }

  journal(sessionId: string): JournalEntry[] {
    const rows = this.db.prepare(`SELECT entry FROM journal WHERE session_id = ? ORDER BY seq`).all(sessionId) as { entry: string }[]
    return rows.map((r) => JSON.parse(r.entry) as JournalEntry)
  }

  addTablet(sessionId: string, tablet: TabletRecord): void {
    this.db
      .prepare(`INSERT INTO tablets (session_id, seq, token, role, id) VALUES (?, (SELECT COUNT(*) FROM tablets WHERE session_id = ?), ?, ?, ?)`)
      .run(sessionId, sessionId, tablet.token, tablet.role, tablet.id)
  }

  tablets(sessionId: string): TabletRecord[] {
    const rows = this.db.prepare(`SELECT token, role, id FROM tablets WHERE session_id = ? ORDER BY seq`).all(sessionId) as TabletRecord[]
    // SQLite renvoie des objets sans prototype : on les recopie en objets ordinaires.
    return rows.map(({ token, role, id }) => ({ token, role, id }))
  }

  close(): void {
    this.db.close()
  }
}
