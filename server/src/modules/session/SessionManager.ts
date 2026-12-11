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
import { JOURNAL_TYPES_JOUEURS } from '@escape/shared'
import type {
  EnvoyerIndice,
  Forcer,
  JournalEntry,
  JournalVue,
  NodeView,
  PourJournal,
  PageView,
  CommandResult,
  Role,
  ScenarioSummary,
  SessionInfo,
  SessionStatus,
  TableauDeBord,
  ViewState,
} from '@escape/shared'
import { JOURNAL_DATA, PourSchema, rolesOf, ScenarioError, type IndiceDef, type ScenarioConfig } from '../scenario-loader/index.js'
import { describeActor, formatTrace } from '../timeline/index.js'
import type { Effect, EngineInput, InputResult, RunResult, ViewClock } from '../timeline/index.js'
import {
  appRead,
  explainCondition,
  explainPages,
  isVisible,
  journalEntryFor,
  journalFor,
  page as pageFor,
  visiblePages,
} from '../views/index.js'
import type { GameLoader, LoadedGame } from './games.js'
import type { Outputs, Session, SessionRepo, TabletRecord } from './ports.js'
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
  /** Les vrais minuteurs (setTimeout) des réveils de l'état, armés seulement pendant `running`. */
  private timers: ReturnType<typeof setTimeout>[] = []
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
        // Les réveils sont dans l'état sauvegardé : on les réarme.
        this.armTimers()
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
    const { state: _state, clock: _clock, ...info } = this.session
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

  /**
   * Une LECTURE d'application : ce qu'une app demande sans rien changer à la
   * partie (le navigateur : `open` une page, `search` dans le faux Google ;
   * module views, apps.ts). Renvoie null si ce n'est pas une lecture : c'est
   * alors une action, à passer au moteur (`dispatch`).
   *
   * La tablette doit voir l'application (nœud visible pour son rôle et actif,
   * partie lancée ou en pause). `trace` : écrire la trace éventuelle dans le
   * journal du MJ (faux si on recalcule une lecture suivie, pour app:update).
   */
  read(role: Role, tablette: string, command: { node: string; input: string; payload?: unknown }, trace = true): CommandResult | null {
    const node = this.viewFor(role).nodes.find((n) => n.id === command.node)
    if (!node || node.type !== 'App') return null
    const lecture = appRead((node.data as { app?: unknown }).app, command.input)
    if (!lecture) return null

    const { pages, searches } = this.game!
    const { journal, ...result } = lecture({ pages, searches, role, fired: this.session!.state.fired }, command.payload)
    if (journal && trace) this.writeJournal(journal.type, { de: tablette, ...journal.data })
    return result
  }

  /** Vue complète pour un rôle : c'est ce qui part vers les tablettes. */
  viewFor(role: Role): ViewState {
    const s = this.session
    const started = this.isOpen && (s!.status === 'running' || s!.status === 'paused')
    const fired = s?.state.fired ?? []
    return {
      role,
      ecran: this.config?.roles[role]?.ecran ?? '',
      session: this.info,
      // `visible` du nœud, évalué par le module views (même règle que les pages).
      nodes: started ? this.game!.engine.view(s!.state, (def) => isVisible(def.visible ?? [], role, fired), this.viewClock()) : [],
    }
  }

  /** Ce que voit le MJ : tous les nœuds, actifs ou non, avec leur état brut. */
  gmView(): NodeView[] {
    return this.isOpen ? this.game!.engine.gmView(this.session!.state) : []
  }

  /**
   * Le tableau de bord du MJ : chaque nœud (état, config, qui le voit, entrées
   * et sorties), les sorties déclenchées, et chaque page expliquée.
   */
  dashboard(): TableauDeBord | null {
    if (!this.isOpen) return null
    const { engine, pages } = this.game!
    const fired = this.session!.state.fired
    const ports = engine.ports()
    return {
      fired: [...fired],
      noeuds: engine.gmView(this.session!.state).map((node) => {
        const def = engine.scenario.nodes[node.id]!
        return {
          id: node.id,
          type: node.type,
          enabled: node.enabled,
          etat: node.data,
          config: def.config,
          allow: def.allow ?? [],
          visibilite: explainCondition(def.visible ?? [], fired),
          entrees: ports[node.id]?.inputs ?? [],
          sorties: [...(ports[node.id]?.outputs ?? [])],
        }
      }),
      pages: explainPages(pages, fired),
      indices: this.game!.indices.map((i) => ({
        id: i.id,
        type: i.type,
        pour: i.pour,
        notifier: i.notifier,
        data: i.data,
        utile: i.utile.after.every((o) => fired.includes(o)) && !i.utile.before.some((o) => fired.includes(o)),
      })),
      tempsDeJeuMs: this.gameTime(),
      minuteurs: this.session!.state.wakeups.map((w) => ({ noeud: w.node, entree: w.input, restantMs: Math.max(0, w.at - this.gameTime()) })),
    }
  }

  /** Les tablettes venues dans la partie ouverte, avec leur jeton (pour les places : module connections). */
  tablets(): TabletRecord[] {
    return this.isOpen ? this.repo.tablets(this.session!.id) : []
  }

  /** Une nouvelle tablette : sauvegardée, pour qu'elle revienne avec son jeton après un redémarrage. */
  recordTablet(tablet: TabletRecord): void {
    if (this.isOpen) this.repo.addTablet(this.session!.id, tablet)
  }

  /** Les indices préparés du scénario (indices/*.yml). */
  indices(): readonly IndiceDef[] {
    return this.isOpen ? this.game!.indices : []
  }

  // -------------------------------------------------------------------------
  // Le journal (un seul par partie ; docs/architecture.md, section 7)
  // -------------------------------------------------------------------------

  /** Tout le journal de la partie ouverte : ce que voit le MJ. */
  journal(): JournalEntry[] {
    return this.isOpen ? this.repo.journal(this.session!.id) : []
  }

  /** Le journal d'une tablette : les entrées adressées à son rôle ou à elle. */
  journalFor(role: Role, tablette: string): JournalVue[] {
    return journalFor(this.journal(), role, tablette)
  }

  /** Une entrée telle que la voit une tablette, ou null si elle ne la concerne pas. */
  journalEntryFor(entry: JournalEntry, role: Role, tablette: string): JournalVue | null {
    return journalEntryFor(entry, role, tablette)
  }

  /**
   * La seule façon d'écrire dans le journal. Sans `pour`, l'entrée n'est vue
   * que par le MJ (signaux, statut, refus…). `{heure}` dans un texte est
   * remplacé par l'heure de l'entrée.
   */
  writeJournal(type: string, data: unknown, options: { pour?: PourJournal; notifier?: boolean } = {}): JournalEntry {
    const s = this.session
    if (!s) throw new GameError('Aucune partie ouverte')
    const now = this.now()
    const heure = `${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`
    const entry: JournalEntry = {
      id: `j-${this.repo.journal(s.id).length + 1}`,
      at: now.getTime(),
      type,
      data: withHour(data, heure),
      ...(options.pour && { pour: options.pour }),
      notifier: options.notifier ?? false,
    }
    this.repo.appendJournal(s.id, entry)
    this.out.journal(entry)
    return entry
  }

  /**
   * Le MJ envoie un indice : préparé (`indice`, éventuellement modifié) ou écrit
   * à la main (`type` + `data`). Tout est vérifié ici ; une note MJ seul trace l'envoi.
   *
   * @param tablettes identifiants des tablettes de la partie (pour `pour: { tablette }`)
   * @returns l'entrée écrite, adressée aux joueurs
   */
  sendHint(request: Omit<EnvoyerIndice, 'pour'> & { pour?: unknown }, tablettes: readonly string[]): JournalEntry {
    if (!this.isOpen) throw new GameError('Aucune partie ouverte')

    let type: string
    let data: Record<string, unknown>
    let pour: unknown
    let notifier: boolean
    if (request.indice !== undefined) {
      const def = this.game!.indices.find((i) => i.id === request.indice)
      if (!def) throw new GameError(`Indice inconnu « ${request.indice} »`)
      if (request.type !== undefined && request.type !== def.type) {
        throw new GameError(`L'indice « ${def.id} » est de type ${def.type}, pas ${request.type}`)
      }
      type = def.type
      data = { ...(def.data as Record<string, unknown>), ...request.data }
      pour = request.pour ?? def.pour
      notifier = request.notifier ?? def.notifier
    } else {
      if (!request.type || !request.data) throw new GameError('Choisissez un indice préparé, ou un type et un texte')
      type = request.type
      data = request.data
      pour = request.pour ?? { tous: true }
      notifier = request.notifier ?? true
    }

    if (!(JOURNAL_TYPES_JOUEURS as readonly string[]).includes(type)) throw new GameError(`Type inconnu « ${type} »`)
    const checkedData = JOURNAL_DATA[type as keyof typeof JOURNAL_DATA].safeParse(data)
    if (!checkedData.success) {
      const issue = checkedData.error.issues[0]!
      throw new GameError(`Contenu invalide : ${issue.path.join('.') || 'data'} : ${issue.message}`)
    }
    const checkedPour = PourSchema.safeParse(pour)
    if (!checkedPour.success) throw new GameError('Destinataires invalides : tous, des rôles ou une tablette')
    const roles = Object.keys(this.config!.roles)
    const unknown = rolesOf(checkedPour.data).filter((r) => !roles.includes(r))
    if (unknown.length > 0) throw new GameError(`Rôle inconnu « ${unknown[0]} » (rôles : ${roles.join(', ')})`)
    if ('tablette' in checkedPour.data && !tablettes.includes(checkedPour.data.tablette)) {
      throw new GameError(`Tablette inconnue « ${checkedPour.data.tablette} »`)
    }

    const entry = this.writeJournal(type, checkedData.data, { pour: checkedPour.data, notifier })
    this.writeJournal('mj', { texte: `${request.indice ? `indice ${request.indice}` : type} → ${describePour(checkedPour.data)}` })
    return entry
  }

  /** Exactement ce que reçoit une tablette de ce rôle : sa vue et les pages qu'elle peut ouvrir. */
  seeAs(role: Role): { vue: ViewState; pages: PageView[] } {
    if (!this.isOpen) throw new GameError('Aucune partie ouverte')
    if (!this.config!.roles[role]) {
      throw new GameError(`Rôle inconnu « ${role} » (rôles : ${Object.keys(this.config!.roles).join(', ')})`)
    }
    return { vue: this.viewFor(role), pages: visiblePages(this.game!.pages, role, this.session!.state.fired) }
  }

  /**
   * Le MJ force une étape : une entrée (avec une valeur, comme si un joueur
   * l'envoyait, mais sans contrôle de droits) ou directement une sortie.
   * Tracé dans le journal comme venant du MJ.
   */
  force(target: Forcer): InputResult {
    if (!this.isOpen) throw new GameError('Aucune partie ouverte')
    if ('input' in target) return this.dispatch({ ...target, from: { kind: 'gm' } })

    let run
    try {
      run = this.game!.engine.fire(this.session!.state, target.node, target.output, { kind: 'gm' }, this.gameTime())
    } catch (err) {
      this.log.error({ err, target }, 'erreur du moteur, action annulée')
      return { ok: false, message: 'Erreur interne' }
    }
    return this.applyRun(run, 'mj', `${target.node}.${target.output} (forcée)`)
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
    // Même équipe, même minute (une partie relancée aussitôt) : -2, -3… jamais d'écrasement.
    const base = makeSessionId(now, name)
    let id = base
    for (let n = 2; this.repo.exists(id); n++) id = `${base}-${n}`
    this.session = {
      id,
      teamName: name,
      status: 'lobby',
      code: options.code ?? this.newCode(),
      scenarioId: game.scenarioId,
      scenarioTitle: game.title,
      createdAt: now.getTime(),
      startedAt: null,
      endedAt: null,
      state: game.engine.init(),
      clock: { ecouleMs: 0, depuis: null },
    }
    this.log = this.sessionLog(this.session)
    this.log.info({ scenario: game.scenarioId, code: this.session.code }, 'partie ouverte')
    this.writeJournal('session', { statut: 'lobby' })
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
      const message = s.status === 'paused' ? 'Partie en pause' : "La partie n'a pas commencé"
      this.writeJournal('refus', { de: describeActor(input.from), commande: `${input.node}.${input.input}`, message })
      return { ok: false, message }
    }

    let run
    try {
      run = this.game!.engine.run(s.state, { ...input, at: this.gameTime() })
    } catch (err) {
      // Bug de scénario ou de type de nœud : on annule l'action, l'état reste intact.
      this.log.error({ err, input }, 'erreur du moteur, action annulée')
      return { ok: false, message: 'Erreur interne' }
    }
    return this.applyRun(run, describeActor(input.from), `${input.node}.${input.input}`)
  }

  /**
   * Garde le résultat du moteur : nouvel état, journal, effets, puis envoi des
   * vues et des pages à toutes les tablettes concernées (pas seulement à celle
   * qui a agi).
   */
  private applyRun(run: RunResult, who: string, what: string): InputResult {
    const s = this.session!

    // Refusé avant même d'entrer dans le moteur (droits, nœud inconnu…).
    if (run.trace.length === 0) {
      this.log.warn({ from: who, command: what }, `refusé : ${run.result.message}`)
      this.writeJournal('refus', { de: who, commande: what, message: run.result.message ?? 'refusé' })
      return run.result
    }

    this.log.info({ from: who, command: what, ok: run.result.ok }, run.result.message ?? 'action')
    const trace = run.trace.map(formatTrace)
    for (const line of trace) this.log.debug(line)

    s.state = run.state
    this.writeJournal('signal', {
      de: who,
      commande: what,
      ok: run.result.ok,
      ...(run.result.message && { message: run.result.message }),
      trace,
    })
    for (const effect of run.effects) this.apply(effect)
    this.armTimers()
    this.commit(false)

    return run.result
  }

  // -------------------------------------------------------------------------

  private apply(effect: Effect) {
    switch (effect.type) {
      case 'cue':
        this.out.cue(effect.name)
        break
      case 'journal':
        this.writeJournal('scenario', { texte: effect.texte }, {
          ...(effect.pour && { pour: effect.pour }),
          notifier: effect.notifier,
        })
        break
    }
  }

  private transition(from: SessionStatus[], to: SessionStatus) {
    const s = this.session
    if (!s) throw new GameError('Aucune partie ouverte')
    if (!from.includes(s.status)) {
      throw new GameError(`Impossible de passer de « ${s.status} » à « ${to} »`)
    }

    // L'horloge de jeu : elle tourne pendant `running`, s'arrête sinon.
    const now = this.now().getTime()
    if (s.status === 'running') s.clock = { ecouleMs: this.gameTime(), depuis: null }
    s.status = to
    if (to === 'running') s.clock = { ...s.clock, depuis: now }
    if (to === 'running' && s.startedAt === null) s.startedAt = now
    if (to === 'ended') s.endedAt = now
    this.armTimers()

    this.log.info({ status: to }, 'changement de statut')
    this.writeJournal('session', { statut: to })
    this.commit(true)
  }

  /**
   * Sauvegarde + envoi des nouvelles vues et des lectures suivies qui ont changé.
   * `lifecycle` : la partie s'ouvre, change de statut ou se termine.
   */
  private commit(lifecycle: boolean) {
    if (this.session) this.repo.save(this.session)
    if (lifecycle) this.out.sessionChanged()
    this.out.pushViews()
    this.out.readsChanged()
  }

  /** Temps de partie écoulé (ms), pauses exclues. C'est l'heure que voit le moteur. */
  gameTime(): number {
    const clock = this.session?.clock
    if (!clock) return 0
    return clock.ecouleMs + (clock.depuis === null ? 0 : this.now().getTime() - clock.depuis)
  }

  /** L'heure pour les vues : heure de jeu, et sa correspondance en heure du serveur si la partie tourne. */
  private viewClock(): ViewClock {
    const clock = this.session?.clock
    return {
      now: this.gameTime(),
      toServerTime: (gameMs) =>
        clock && clock.depuis !== null && this.session!.status === 'running' ? clock.depuis + (gameMs - clock.ecouleMs) : null,
    }
  }

  /**
   * Arme un vrai minuteur par réveil de l'état, seulement pendant `running`.
   * Appelé après chaque changement : on repart de zéro, c'est simple et il y en a peu.
   * À l'échéance, le réveil entre par `dispatch`, comme toute action (acteur `timer`).
   */
  private armTimers() {
    for (const timer of this.timers) clearTimeout(timer)
    this.timers = []
    const s = this.session
    if (!s || s.status !== 'running') return
    const now = this.gameTime()
    for (const w of s.state.wakeups) {
      const timer = setTimeout(() => this.dispatch({ node: w.node, input: w.input, from: { kind: 'timer' } }), Math.max(0, w.at - now))
      // Un minuteur en attente n'empêche pas le processus de s'arrêter.
      timer.unref?.()
      this.timers.push(timer)
    }
  }

  private sessionLog(s: Session): Logger {
    return this.baseLog.child({ session: s.id, team: s.teamName })
  }
}

/** Remplace `{heure}` dans les textes d'une entrée (premier niveau de `data`). */
function withHour(data: unknown, heure: string): unknown {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return data
  return Object.fromEntries(
    Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? v.replaceAll('{heure}', heure) : v]),
  )
}

/** « tous », « ops, master » ou « tablette ops-2 », pour le journal du MJ. */
function describePour(pour: PourJournal): string {
  if ('tous' in pour) return 'tous'
  if ('roles' in pour) return pour.roles.join(', ')
  return `tablette ${pour.tablette}`
}
