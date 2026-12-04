/**
 * Ce dont le SessionManager a besoin du monde extérieur, sous forme
 * d'interfaces. Il ne connaît ni Socket.IO, ni le protocole IoT, ni SQLite :
 * les vraies implémentations sont branchées dans index.ts, et les tests
 * en fournissent de fausses.
 */
import type { JournalEntry, SessionInfo } from '@escape/shared'
import type { CueName } from '@escape/shared/iot'
import type { EngineState } from '../timeline/index.js'

/** Une session = ses infos publiques + l'état du moteur. */
export type Session = SessionInfo & { state: EngineState }

/** Les sorties du jeu. */
export interface Outputs {
  /** Une partie s'ouvre, change de statut ou se termine. */
  sessionChanged(): void
  /** L'état a changé : recalculer et envoyer la vue de chaque rôle. */
  pushViews(): void
  /** L'état a changé : recalculer les pages regardées et envoyer celles qui ont changé. */
  pagesChanged(): void
  /** Une nouvelle entrée de journal : à livrer aux tablettes concernées (`pour`) et au MJ. */
  journal(entry: JournalEntry): void
  /** Joue un cue IoT. Branché sur IotPort.cue() ; les erreurs sont gérées par l'adaptateur. */
  cue(name: CueName): void
}

/** Stockage des sessions et de leur journal. */
export interface SessionRepo {
  /** La session non terminée, s'il y en a une (reprise après redémarrage). */
  loadActive(): Session | null
  save(session: Session): void
  /** Ajoute une entrée au journal de la session. */
  appendJournal(sessionId: string, entry: JournalEntry): void
  /** Tout le journal d'une session, dans l'ordre. */
  journal(sessionId: string): JournalEntry[]
}
