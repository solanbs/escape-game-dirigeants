import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pino } from 'pino'
import type { Role } from '@escape/shared'
import type { CueName } from '@escape/shared/iot'
import type { Actor } from '../src/modules/timeline/index.js'
import { createGameLoader, type Outputs } from '../src/modules/session/index.js'
import { deroules } from '../src/scenarios/index.js'

export const silentLog = pino({ level: 'silent' })

export const master: Actor = { kind: 'player', role: 'master', deviceId: 'tab-fixe-1' }
export const ops: Actor = { kind: 'player', role: 'ops', deviceId: 'tab-1' }
export const gm: Actor = { kind: 'gm' }

/** Le dossier scenarios/ du dépôt. */
export const scenariosDir = join(import.meta.dirname, '../../scenarios')

/** Les scénarios du dépôt, avec leurs déroulés (comme index.ts). */
export const demoGames = () => createGameLoader(scenariosDir, deroules)

/**
 * Un dossier de scénarios jetable : une copie de la démo, plus « casse », un
 * scénario sans config.yaml (donc invalide). Appeler cleanup() à la fin.
 */
export function gamesWithBrokenScenario() {
  const root = mkdtempSync(join(tmpdir(), 'escape-scenarios-'))
  cpSync(join(scenariosDir, 'demo'), join(root, 'demo'), { recursive: true })
  mkdirSync(join(root, 'casse', 'pages'), { recursive: true })
  return {
    games: createGameLoader(root, deroules),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

/** Fausses sorties : enregistrent ce qu'on leur demande. */
export function fakeOutputs() {
  const calls = {
    sessionChanged: 0,
    pushViews: 0,
    pagesChanged: 0,
    notify: [] as { to: Role[]; message: string }[],
    cue: [] as CueName[],
  }
  const outputs: Outputs = {
    sessionChanged: () => void calls.sessionChanged++,
    pushViews: () => void calls.pushViews++,
    pagesChanged: () => void calls.pagesChanged++,
    notify: (to, message) => void calls.notify.push({ to, message }),
    cue: (name) => void calls.cue.push(name),
  }
  return { outputs, calls }
}
