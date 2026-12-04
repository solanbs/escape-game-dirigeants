/**
 * Le point central : une partie, de son ouverture à sa fin.
 *
 * - une partie naît quand le MJ charge un scénario (back-office) : elle reçoit
 *   un code de 4 caractères que les joueurs saisissent pour la rejoindre ;
 * - garde la partie courante (une seule à la fois) et son cycle de vie ;
 * - refuse les actions des joueurs si la partie n'est pas lancée ;
 * - appelle le moteur, sauvegarde, journalise ;
 * - transmet les effets du moteur aux sorties (tablettes, IoT…).
 *
 * Toutes les actions du jeu (tablettes, MJ, IoT, timers) passent par `dispatch`.
 */
import type { Logger } from 'pino'
import type { NodeView, PageView, Role, ScenarioSummary, SessionInfo, SessionStatus, ViewState } from '@escape/shared'
import { ScenarioError, type ScenarioConfig } from '../scenario-loader/index.js'
import { describeActor, formatTrace } from '../timeline/index.js'
import type { Effect, EngineInput, InputResult } from '../timeline/index.js'
import { isVisible, page as pageFor } from '../views/index.js'
import type { GameLoader, LoadedGame } from './games.js'
import type { Outputs, Session, SessionRepo } from './ports.js'
import { makeGameCode, makeSessionId } from './sessionId.js'

/** Erreur « normale » (mauvais usage), à renvoyer telle quelle au MJ. */
export class GameError extends Error {}

export type SessionDeps = {
  /** Les scénarios disponibles et leur chargement. */
  games: GameLoader
  repo: SessionRepo
  outputs: Outputs
  log: Logger
  /** Horloge, remplaçable dans les tests. */
  now?: () => Date
  /** Générateur de code de partie, remplaçable dans les tests. */
  newCode?: () => string
}

export class SessionManager {
  private session: Session | null = null
  /** Le scénario chargé pour la partie courante. */
  private game: LoadedGame | null = null
  private log: Logger
  private readonly games: GameLoader
  private readonly repo: SessionRepo
  private readonly out: Outputs
  private readonly baseLog: Logger
  private readonly now: () => Date
  private readonly newCode: () => string

  constructor(deps: SessionDeps) {
    this.games = deps.games
    this.repo = deps.repo
    this.out = deps.outputs
    this.baseLog = deps.log
    this.log = deps.log
    this.now = deps.now ?? (() => new Date())
    this.newCode = deps.newCode ?? makeGameCode

    // Reprise après redémarrage du serveur : on recharge le scénario de la partie.
    const saved = this.repo.loadActive()
    if (saved) {
      try {
        this.game = this.games.load(saved.scenarioId)
        this.session = saved
        this.log = this.sessionLog(saved)
        this.log.info({ status: saved.status }, 'partie reprise')
      } catch (err) {
        this.baseLog.error({ err, session: saved.id }, 'partie non reprise : son scénario ne se charge plus')
      }
    }
  }

  // -------------------------------------------------------------------------
  // Lecture
  // -------------------------------------------------------------------------

  get info(): SessionInfo | null {
    if (!this.session) return null
    const { state: _state, ...info } = this.session
    return info
  }

  /** Une partie est-elle ouverte (en attente, lancée ou en pause) ? */
  get isOpen(): boolean {
    return this.session !== null && this.session.status !== 'ended'
  }

  /** La config des rôles du scénario de la partie ouverte (mots de passe, places), ou null. */
  get config(): ScenarioConfig | null {
    return this.isOpen ? this.game!.config : null
  }

  /** Les scénarios que le MJ peut charger. */
  scenarios(): ScenarioSummary[] {
    return this.games.list()
  }

  /**
   * La page `url` pour ce rôle, filtrée par `visible` (module views),
   * ou `null` si elle n'existe pas, n'est pas visible, ou s'il n'y a pas de partie.
   */
  page(role: string, url: string): PageView | null {
    if (!this.isOpen) return null
    return pageFor(this.game!.pages, role, url, this.session!.state.fired)
  }

  /** Vue complète pour un rôle : c'est ce qui part vers les tablettes. */
  viewFor(role: Role): ViewState {
    const s = this.session
    const started = this.isOpen && (s!.status === 'running' || s!.status === 'paused')
    const fired = s?.state.fired ?? []
    return {
      role,
      session: this.info,
      // `visible` du nœud, évalué par le module views (même règle que les pages).
      nodes: started ? this.game!.engine.view(s!.state, (def) => isVisible(def.visible ?? [], role, fired)) : [],
    }
  }

  /** Ce que voit le MJ : tous les nœuds, actifs ou non, avec leur état brut. */
  gmView(): NodeView[] {
    return this.isOpen ? this.game!.engine.gmView(this.session!.state) : []
  }

  // -------------------------------------------------------------------------
  // Cycle de vie (commandes du MJ, depuis le back-office)
  // -------------------------------------------------------------------------

  /**
   * Charge un scénario et ouvre une partie (en attente). Les joueurs peuvent
   * se connecter avec le code ; ils pourront agir une fois la partie lancée.
   * `options.code` impose le code (partie de démonstration, tests).
   */
  create(teamName: string, scenarioId: string, options: { code?: string } = {}): SessionInfo {
    const name = teamName.trim()
    if (!name) throw new GameError("Nom d'équipe requis")
    if (this.isOpen) {
      throw new GameError(`Une partie est déjà ouverte (code ${this.session!.code}), terminez-la d'abord`)
    }

    let game: LoadedGame
    try {
      game = this.games.load(scenarioId)
    } catch (err) {
      if (err instanceof ScenarioError) throw new GameError(`Scénario « ${scenarioId} » invalide :\n${err.message}`)
      throw err
    }

    const now = this.now()
    this.game = game
    this.session = {
      id: makeSessionId(now, name),
      teamName: name,
      status: 'lobby',
      code: options.code ?? this.newCode(),
      scenarioId: game.scenarioId,
      scenarioTitle: game.title,
      createdAt: now.getTime(),
      startedAt: null,
      endedAt: null,
      state: game.engine.init(),
    }
    this.log = this.sessionLog(this.session)
    this.log.info({ scenario: game.scenarioId, code: this.session.code }, 'partie ouverte')
    this.commit(true)
    return this.info!
  }

  /**
   * Lance la partie. Le scénario est revérifié : s'il a été modifié depuis son
   * chargement et qu'il est devenu invalide, on ne lance pas.
   */
  start() {
    if (this.session?.status === 'lobby') {
      try {
        this.games.load(this.session.scenarioId)
      } catch (err) {
        if (err instanceof ScenarioError) {
          throw new GameError(`Scénario « ${this.session.scenarioId} » devenu invalide, partie non lancée :\n${err.message}`)
        }
        throw err
      }
    }
    this.transition(['lobby'], 'running')
  }

  pause() {
    this.transition(['running'], 'paused')
  }

  resume() {
    this.transition(['paused'], 'running')
  }

  end() {
    this.transition(['lobby', 'running', 'paused'], 'ended')
  }

  // -------------------------------------------------------------------------
  // Point d'entrée unique du jeu
  // -------------------------------------------------------------------------

  dispatch(input: EngineInput): InputResult {
    const s = this.session
    if (!s || !this.isOpen) return { ok: false, message: 'Aucune partie en cours' }

    // Le MJ peut agir à tout moment, les autres seulement pendant la partie.
    if (s.status !== 'running' && input.from.kind !== 'gm') {
      return { ok: false, message: s.status === 'paused' ? 'Partie en pause' : "La partie n'a pas commencé" }
    }

    let run
    try {
      run = this.game!.engine.run(s.state, input)
    } catch (err) {
      // Bug de scénario ou de type de nœud : on annule l'action, l'état reste intact.
      this.log.error({ err, input }, 'erreur du moteur, action annulée')
      return { ok: false, message: 'Erreur interne' }
    }

    const who = describeActor(input.from)
    const what = `${input.node}.${input.input}`

    // Refusé avant même d'entrer dans le moteur (droits, nœud inconnu…).
    if (run.trace.length === 0) {
      this.log.warn({ from: who, command: what }, `refusé : ${run.result.message}`)
      return run.result
    }

    this.log.info({ from: who, command: what, ok: run.result.ok }, run.result.message ?? 'action')
    for (const entry of run.trace) this.log.debug(formatTrace(entry))

    s.state = run.state
    this.repo.appendTrace(s.id, this.now().getTime(), run.trace)
    for (const effect of run.effects) this.apply(effect)
    this.commit(false)

    return run.result
  }

  // -------------------------------------------------------------------------

  private apply(effect: Effect) {
    switch (effect.type) {
      case 'cue':
        this.out.cue(effect.name)
        break
      case 'notify':
        this.out.notify(effect.to, effect.message)
        break
    }
  }

  private transition(from: SessionStatus[], to: SessionStatus) {
    const s = this.session
    if (!s) throw new GameError('Aucune partie ouverte')
    if (!from.includes(s.status)) {
      throw new GameError(`Impossible de passer de « ${s.status} » à « ${to} »`)
    }

    s.status = to
    if (to === 'running' && s.startedAt === null) s.startedAt = this.now().getTime()
    if (to === 'ended') s.endedAt = this.now().getTime()

    this.log.info({ status: to }, 'changement de statut')
    this.commit(true)
  }

  /**
   * Sauvegarde + envoi des nouvelles vues et pages.
   * `lifecycle` : la partie s'ouvre, change de statut ou se termine.
   */
  private commit(lifecycle: boolean) {
    if (this.session) this.repo.save(this.session)
    if (lifecycle) this.out.sessionChanged()
    this.out.pushViews()
    this.out.pagesChanged()
  }

  private sessionLog(s: Session): Logger {
    return this.baseLog.child({ session: s.id, team: s.teamName })
  }
}
