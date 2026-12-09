/**
 * Module session : le point central. Il reçoit toutes les demandes, décide si
 * elles sont permises, appelle les autres modules et transmet les résultats.
 * Seule porte d'entrée du module : les autres modules n'importent que ce fichier.
 */
export { GameError, SessionManager } from './SessionManager.js'
export type { SessionDeps } from './SessionManager.js'
export { CODE_ALPHABET, makeGameCode, makeSessionId, slugify } from './sessionId.js'
export { createGameLoader } from './games.js'
export type { GameLoader, LoadedGame } from './games.js'
export type { GameClock, Outputs, Session, SessionRepo, TabletRecord } from './ports.js'
