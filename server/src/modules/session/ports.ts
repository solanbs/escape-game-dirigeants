/**
 * Ce dont le SessionManager a besoin du monde extérieur, sous forme
 * d'interfaces. Il ne connaît ni Socket.IO, ni le protocole IoT, ni SQLite :
 * les vraies implémentations sont branchées dans index.ts, et les tests
 * en fournissent de fausses.
 */
import type { JournalEntry, SessionInfo } from '@escape/shared'
import type { CueName } from '@escape/shared/iot'
import type { EngineState } from '../timeline/index.js'

/**
 * L'horloge de la partie : le temps de jeu ne compte que pendant `running`.
 * Temps de jeu = `ecouleMs` + (maintenant − `depuis`) si la partie tourne.
 */
export type GameClock = {
  /** Temps de jeu accumulé jusqu'à la dernière pause (ms). */
  ecouleMs: number
  /** Heure réelle (epoch ms) du dernier lancement ou de la dernière reprise ; null hors `running`. */
  depuis: number | null
}

/** Une session = ses infos publiques + l'état du moteur + son horloge. */
export type Session = SessionInfo & { state: EngineState; clock: GameClock }

/**
 * Une tablette venue dans la partie : son jeton (SECRET : jamais dans un log ni
 * dans SessionInfo), son rôle et son identifiant lisible (« ops-2 »).
 * Sauvegardée pour qu'après un redémarrage du serveur, elle revienne avec son jeton.
 */
export type TabletRecord = { token: string; role: string; id: string }

/** Les sorties du jeu. */
export interface Outputs {
  /** Une partie s'ouvre, change de statut ou se termine. */
  sessionChanged(): void
  /** L'état a changé : recalculer et envoyer la vue de chaque rôle. */
  pushViews(): void
  /** L'état a changé : recalculer les lectures suivies par les tablettes (pages ouvertes…) et envoyer celles qui ont changé (app:update). */
  readsChanged(): void
  /** Une nouvelle entrée de journal : à livrer aux tablettes concernées (`pour`) et au MJ. */
  journal(entry: JournalEntry): void
  /** Joue un cue IoT. Branché sur IotPort.cue() ; les erreurs sont gérées par l'adaptateur. */
  cue(name: CueName): void
}

/** Stockage des sessions et de leur journal. */
export interface SessionRepo {
  /** La session non terminée, s'il y en a une (reprise après redémarrage). */
  loadActive(): Session | null
  /** Une session de cet id existe-t-elle déjà (même terminée) ? Pour ne jamais écraser un historique. */
  exists(sessionId: string): boolean
  save(session: Session): void
  /** Ajoute une entrée au journal de la session. */
  appendJournal(sessionId: string, entry: JournalEntry): void
  /** Tout le journal d'une session, dans l'ordre. */
  journal(sessionId: string): JournalEntry[]
  /** Une nouvelle tablette dans la partie (son jeton). */
  addTablet(sessionId: string, tablet: TabletRecord): void
  /** Les tablettes de la partie, dans l'ordre d'arrivée. */
  tablets(sessionId: string): TabletRecord[]
}
