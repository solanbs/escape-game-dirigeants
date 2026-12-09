/**
 * Types de la timeline (le moteur du scénario).
 *
 * Vocabulaire (cf. docs/architecture.md, sections 1 et 6) :
 * - un TYPE de nœud (PasswordLock, App…) définit une interface :
 *   des entrées, des sorties, un état, une vue ;
 * - un NŒUD est une instance d'un type dans un scénario (alarmPanel, shell…) ;
 * - un LIEN relie la sortie d'un nœud à l'entrée d'un autre ;
 * - un SCÉNARIO = des nœuds + des liens. C'est de la donnée, pas du code.
 */
import type { CommandResult, NodeView, PourJournal, Role } from '@escape/shared'
import type { CueName } from '@escape/shared/iot'
import type { z } from 'zod'

// ---------------------------------------------------------------------------
// Entrées et sorties du moteur
// ---------------------------------------------------------------------------

/** Qui est à l'origine d'une entrée. */
export type Actor =
  | { kind: 'player'; role: Role; deviceId: string }
  | { kind: 'gm' }
  | { kind: 'iot'; deviceId: string }
  | { kind: 'timer' }
  /** Entrée déclenchée par un lien ; `from` = 'noeud.sortie'. */
  | { kind: 'link'; from: string }

/** Tout ce qui arrive au moteur : « l'entrée X du nœud Y ». */
export type EngineInput = {
  node: string
  input: string
  payload?: unknown
  from: Actor
  /**
   * Heure de jeu de l'action, en ms : le temps de partie écoulé, pauses
   * exclues (horloge de la session). Le moteur ne lit jamais l'heure lui-même.
   * Défaut : 0.
   */
  at?: number
}

/** Un réveil demandé par un nœud (ctx.schedule) : son entrée `input` sera appelée à l'heure de jeu `at`. */
export type Wakeup = { node: string; input: string; at: number }

/**
 * L'heure, pour calculer une vue (fournie par la session ; le moteur reste pur).
 * Une vue doit rester la même tant que rien ne change : pas de « temps restant »
 * qui bouge à chaque calcul, mais une heure de fin.
 */
export type ViewClock = {
  /** Heure de jeu (ms de partie, pauses exclues). */
  now: number
  /** Heure du serveur (epoch ms) qui correspond à cette heure de jeu si la partie tourne ; null sinon (pause). */
  toServerTime(gameMs: number): number | null
}

/** Réponse renvoyée à celui qui a envoyé la commande. */
export type InputResult = CommandResult

/**
 * Effet de bord demandé par un nœud. Le moteur ne l'exécute pas :
 * il le renvoie, et c'est la session qui le transmet au bon module.
 */
export type Effect =
  | { type: 'cue'; name: CueName }
  /** Une entrée de journal écrite par le scénario (clé `journal:` du nœud). */
  | { type: 'journal'; node: string; output: string; texte: string; pour?: PourJournal; notifier: boolean }

/** Une ligne du journal : chaque signal qui a circulé pendant une action. */
export type TraceEntry =
  | { kind: 'input'; node: string; input: string; from: string; payload?: unknown }
  | { kind: 'output'; node: string; output: string }
  /** Une sortie déclenchée directement par le MJ (bo:force), sans passer par le nœud. */
  | { kind: 'forced'; node: string; output: string; from: string }

// ---------------------------------------------------------------------------
// Types de nœuds
// ---------------------------------------------------------------------------

/** Ce qu'un nœud reçoit quand une de ses entrées est appelée. */
export interface Ctx<C, S> {
  /** Id du nœud dans le scénario (ex. 'alarmPanel'). */
  readonly id: string
  readonly config: C
  /** État du nœud : on peut le modifier directement. */
  state: S
  readonly from: Actor
  /** Heure de jeu de l'action (ms de partie, pauses exclues). */
  readonly now: number
  /** Déclenche une sortie : le moteur suit les liens branchés dessus. */
  emit(output: string, payload?: unknown): void
  /** Demande un effet de bord (cue IoT, entrée de journal…). */
  effect(effect: Effect): void
  /**
   * Demande un réveil : l'entrée `input` (déclarée dans `wakeups`) sera appelée
   * dans `delayMs` ms de jeu, par l'acteur `timer`. Remplace un réveil déjà prévu
   * pour la même entrée. La session s'occupe de l'heure réelle et des pauses.
   */
  schedule(input: string, delayMs: number): void
  /** Annule le réveil prévu pour cette entrée, s'il y en a un. */
  cancel(input: string): void
}

export type InputHandler<C, S> = (ctx: Ctx<C, S>, payload: unknown) => InputResult | void

export type Handlers<C, S> = Record<string, InputHandler<C, S>>

/**
 * Interface d'un type de nœud.
 *
 * Les entrées `enable` et `disable` existent sur TOUS les nœuds, gérées par
 * le moteur : inutile de les déclarer.
 */
export interface NodeType<C, S> {
  readonly name: string
  /**
   * Forme de la config, vérifiée au chargement du scénario (scenario.yaml) :
   * une config incomplète ou mal écrite rend le scénario invalide.
   */
  readonly config: z.ZodType<C>
  /** Sorties que le nœud peut émettre. Émettre une sortie non déclarée = erreur. */
  readonly outputs: readonly string[]
  /** État initial. */
  init(config: C): S
  /** Entrées. Une fonction si les noms dépendent de la config (ex. AllOf). */
  readonly inputs: Handlers<C, S> | ((config: C) => Handlers<C, S>)
  /**
   * Entrées réservées aux réveils (ctx.schedule) : un joueur ne peut jamais les
   * appeler, même s'il est dans `allow`. Le MJ peut (bo:force).
   */
  readonly wakeups?: readonly string[]
  /**
   * Ce que voient les joueurs. Absent = jamais affiché aux joueurs.
   * Ne JAMAIS y mettre de solution : ces données partent vers les tablettes.
   * `clock` : pour les comptes à rebours (voir ViewClock).
   */
  view?(state: S, config: C, clock: ViewClock): unknown
}

/** Le registre mélange des types aux configs différentes, d'où le `any`. */
export type AnyNodeType = NodeType<any, any>

/** Aide au typage : `defineNode<Config, State>({ ... })`. */
export function defineNode<C, S>(type: NodeType<C, S>): NodeType<C, S> {
  return type
}

// ---------------------------------------------------------------------------
// Scénario
// ---------------------------------------------------------------------------

/**
 * Qui voit un nœud, et quand : la condition `visible` déjà normalisée
 * (docs/architecture.md, section 5.6). Le moteur ne la lit pas : la session
 * la fait évaluer par le module views.
 */
export type NodeVisible = { roles?: string[]; after: string[]; before: string[] }[]

/** L'entrée de journal à écrire quand une sortie du nœud est déclenchée. */
export type NodeJournal = { texte: string; pour?: PourJournal; notifier: boolean }

/** Un nœud tel que déclaré dans un scénario. */
export type NodeDef = {
  type: string
  config: unknown
  /** Actif au démarrage ? (défaut : oui). Un nœud inactif est invisible et ignore ses entrées. */
  enabled?: boolean
  /** Rôles autorisés à envoyer des commandes à ce nœud (défaut : aucun). */
  allow?: Role[]
  /** Qui voit ce nœud, et quand (défaut : personne). Le MJ voit tout. */
  visible?: NodeVisible
  /** Par sortie : l'entrée écrite dans le journal quand elle est déclenchée. */
  journal?: Record<string, NodeJournal>
}

/** Déclare un nœud avec une config typée selon son type. */
export function node<C, S>(
  type: NodeType<C, S>,
  def: Omit<NodeDef, 'type' | 'config'> & { config: NoInfer<C> },
): NodeDef {
  return { ...def, type: type.name }
}

/** Lien : ['emetteur.sortie', 'recepteur.entree']. */
export type Link = readonly [from: string, to: string]

export type Scenario = {
  id: string
  title: string
  nodes: Record<string, NodeDef>
  links: readonly Link[]
}

// ---------------------------------------------------------------------------
// État et moteur
// ---------------------------------------------------------------------------

export type NodeRuntime = { enabled: boolean; data: unknown }

/** État complet d'une partie : un objet JSON, facile à sauvegarder et recharger. */
export type EngineState = {
  /** État de chaque nœud. */
  nodes: Record<string, NodeRuntime>
  /** Sorties déjà déclenchées ('alarmPanel.solved', 'mailDavid.sent'…), dans l'ordre, sans doublon. */
  fired: string[]
  /** Réveils en attente, triés par heure. Sauvegardés avec l'état : ils survivent à un redémarrage. */
  wakeups: Wakeup[]
}

export type RunResult = {
  state: EngineState
  effects: Effect[]
  trace: TraceEntry[]
  /** Réponse à l'entrée initiale (pas aux entrées déclenchées par les liens). */
  result: InputResult
}

export interface Engine {
  readonly scenario: Scenario
  init(): EngineState
  /** Fonction pure : ne modifie pas `state`, n'a aucun effet de bord. */
  run(state: EngineState, input: EngineInput): RunResult
  /**
   * Déclenche directement la sortie `node.output` (le MJ force une étape) : elle
   * entre dans `fired` et les liens branchés dessus sont suivis. Le nœud lui-même
   * ne change pas d'état. Fonction pure, comme `run`.
   */
  fire(state: EngineState, node: string, output: string, from: Actor, at?: number): RunResult
  /**
   * Ce que voient les joueurs : les nœuds actifs, qui ont une vue, et que
   * `canSee` laisse passer (la session y évalue `visible`). `clock` : l'heure (défaut : 0, en pause).
   */
  view(state: EngineState, canSee: (def: NodeDef) => boolean, clock?: ViewClock): NodeView[]
  /** Ce que voit le MJ : tout, y compris l'état brut et les nœuds inactifs. */
  gmView(state: EngineState): NodeView[]
  /** Les sorties déclarées par chaque nœud : sert à vérifier les `after` / `before` au démarrage. */
  outputs(): Record<string, readonly string[]>
  /** Entrées (communes comprises) et sorties de chaque nœud. */
  ports(): Record<string, { inputs: string[]; outputs: readonly string[] }>
}

/** Scénario refusé par le moteur : chaque problème nomme le nœud ou le lien en cause. */
export class EngineError extends Error {
  constructor(readonly problems: string[]) {
    super(`déroulé invalide :\n  - ${problems.join('\n  - ')}`)
    this.name = 'EngineError'
  }
}
