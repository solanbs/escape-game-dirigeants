/**
 * Branche les tablettes des joueurs sur Socket.IO (namespace principal).
 * Le MJ (namespace /backoffice) et le gateway (namespace /iot) ont chacun le leur.
 *
 * connections ne décide rien : il identifie la tablette, transmet ses demandes
 * à la session (le point central) et lui renvoie les réponses.
 *
 * Une tablette ne peut se connecter que si une partie est ouverte : elle donne
 * le code de la partie et le mot de passe d'un rôle (config.yaml du scénario chargé).
 */
import type { Logger } from 'pino'
import type { Server, Socket } from 'socket.io'
import { z } from 'zod'
import type {
  AppUpdate,
  CommandResult,
  EtatPartie,
  JournalEntry,
  PartieTerminee,
  PlacesRole,
  TabletteMJ,
  ViewState,
  Welcome,
} from '@escape/shared'
import type { SessionManager } from '../session/index.js'
import { createSeats, type SeatResult, type Seats } from './seats.js'

export type ConnectionsDeps = {
  /** Le point central : connections ne fait que lui transmettre les demandes. */
  session: Pick<SessionManager, 'read' | 'viewFor' | 'dispatch' | 'info' | 'config' | 'journalFor' | 'journalEntryFor' | 'tablets' | 'recordTablet'>
  log: Logger
  /** Appelé quand une tablette se connecte ou se déconnecte (ex. tableau de bord du MJ). */
  onTabletsChanged?: () => void
}

/** Ce que connections offre à la session (ses « sorties ») et au reste du serveur. */
export type Connections = {
  /** La partie s'ouvre ou se termine : recréer les places, renvoyer les joueurs d'une partie finie. */
  sessionChanged(): void
  /** L'état a changé : renvoyer à chaque tablette sa vue, si elle a changé. */
  pushViews(): void
  /** L'état a changé : renvoyer aux tablettes les lectures suivies dont la réponse a changé (app:update). */
  readsChanged(): void
  /** Une nouvelle entrée de journal : `journal:add` aux seules tablettes qu'elle concerne. */
  journal(entry: JournalEntry): void
  /** Places et tablettes connectées, par rôle (vide sans partie ouverte). */
  places(): Record<string, PlacesRole>
  /** Les tablettes de la partie (identifiant, rôle, connectée ou non). */
  tablettes(): TabletteMJ[]
}

const CommandSchema = z
  .object({ node: z.string().min(1), input: z.string().min(1), payload: z.unknown().optional() })
  .strict()

type SocketData = { role: string; token: string; tablette: string; sessionId: string }

/** Une lecture suivie : la commande, et la dernière réponse envoyée (JSON), pour n'envoyer que ce qui change. */
type Follow = { node: string; input: string; payload: unknown; last: string }

/**
 * Une tablette connectée : la dernière vue envoyée, et ses lectures suivies
 * (la dernière de chaque entrée de chaque application : la page ouverte, la
 * dernière recherche…), clé « nœud.entrée ».
 */
type Watcher = { socket: Socket; role: string; tablette: string; view: string; follows: Map<string, Follow> }

export function attachConnections(io: Server, { session, log, onTabletsChanged }: ConnectionsDeps): Connections {
  const watchers = new Map<string, Watcher>()
  /** Les places de la partie ouverte (null sans partie). */
  let seats: Seats | null = null
  /** Id de la partie à laquelle appartiennent ces places. */
  let seatsSession: string | null = null

  /** Aligne les places sur la partie ouverte ; renvoie les joueurs d'une partie qui n'existe plus. */
  function syncSeats(): void {
    const info = session.info
    const openId = info && info.status !== 'ended' ? info.id : null
    if (openId === seatsSession) return

    for (const { socket } of watchers.values()) {
      const message: PartieTerminee = { message: 'La partie est terminée.' }
      socket.emit('partie:terminee', message)
      socket.disconnect(true)
    }
    // Les tablettes déjà venues (sauvegardées) reviennent avec leur jeton, même après un redémarrage.
    seats = openId ? createSeats(session.config!, { known: session.tablets(), onNew: (t) => session.recordTablet(t) }) : null
    seatsSession = openId
  }
  syncSeats()

  /** Places par rôle, dans l'ordre de config.yaml. */
  function places(): Record<string, PlacesRole> {
    const config = session.config
    if (!config || !seats) return {}
    const connected = seats.connected()
    return Object.fromEntries(
      Object.entries(config.roles).map(([role, r]) => [role, { max: r.joueurs.max, connectes: connected[role] ?? 0 }]),
    )
  }

  /** Envoie l'état de la partie (salle d'attente) à toutes les tablettes connectées. */
  function broadcastEtat(): void {
    const info = session.info
    if (!info || !seats) return
    const etat: EtatPartie = { equipe: info.teamName, statut: info.status, roles: places() }
    io.emit('partie:etat', etat)
  }

  /** Envoie sa vue à une tablette, si elle a changé depuis le dernier envoi. */
  function sendView(watcher: Watcher): void {
    const view: ViewState = session.viewFor(watcher.role)
    const json = JSON.stringify(view)
    if (json === watcher.view) return
    watcher.view = json
    watcher.socket.emit('view', view)
    log.debug({ role: watcher.role, noeuds: view.nodes.map((n) => n.id) }, 'vue envoyée')
  }

  // 1. À l'ouverture du socket : (code + mot de passe) ou jeton → rôle, ou refus.
  io.use((socket, next) => {
    const auth = (socket.handshake.auth ?? {}) as { code?: unknown; password?: unknown; token?: unknown }
    const result = authenticate(auth)

    if (!result.ok) {
      log.warn({ socketId: socket.id, raison: result.error }, 'connexion refusée')
      return next(new Error(result.error))
    }

    const data: SocketData = { role: result.role, token: result.token, tablette: result.tablette, sessionId: seatsSession! }
    socket.data = data
    next()
  })

  function authenticate(auth: { code?: unknown; password?: unknown; token?: unknown }): SeatResult {
    if (typeof auth.token === 'string') {
      return seats ? seats.resume(auth.token) : { ok: false, error: 'jeton inconnu' }
    }
    if (typeof auth.code !== 'string' || typeof auth.password !== 'string') {
      return { ok: false, error: 'code de partie et mot de passe requis' }
    }
    if (!seats) return { ok: false, error: 'aucune partie ouverte' }
    if (auth.code.trim().toUpperCase() !== session.info!.code) return { ok: false, error: 'code de partie inconnu' }
    return seats.login(auth.password)
  }

  // 2. Connexion acceptée : salle du rôle + welcome.
  io.on('connection', (socket) => {
    const { role, token, tablette } = socket.data as SocketData
    const watcher: Watcher = { socket, role, tablette, view: '', follows: new Map() }
    watchers.set(socket.id, watcher)

    void socket.join(role)
    const welcome: Welcome = { role, ecran: session.config!.roles[role]!.ecran, token, tablette, heureServeur: Date.now() }
    socket.emit('welcome', welcome)
    sendView(watcher)
    // Tout son journal : une tablette qui redémarre retrouve tout.
    socket.emit('journal', session.journalFor(role, tablette))
    log.info({ role, tablette, socketId: socket.id, connectes: seats?.connected() }, 'tablette connectée')
    broadcastEtat()
    onTabletsChanged?.()

    // 3. Une commande d'une application, quelle qu'elle soit : le seul message des tablettes.
    //    Une LECTURE (une page, une recherche…) est répondue par la session et
    //    désormais suivie : si sa réponse change, app:update. Une ACTION va au
    //    moteur, qui vérifie tout.
    socket.on('cmd', (payload: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return
      const reply = ack as (result: CommandResult) => void

      const command = CommandSchema.safeParse(payload)
      if (!command.success) {
        log.warn({ role, socketId: socket.id }, 'cmd mal formé')
        return reply({ ok: false, message: 'Commande mal formée' })
      }

      const { node, input, payload: value } = command.data
      const read = session.read(role, tablette, { node, input, payload: value })
      if (read) {
        watcher.follows.set(`${node}.${input}`, { node, input, payload: value, last: JSON.stringify(read) })
        log.debug({ role, node, input, ok: read.ok }, 'lecture')
        return reply(read)
      }

      reply(
        session.dispatch({
          node,
          input,
          payload: value,
          from: { kind: 'player', role, deviceId: socket.id },
        }),
      )
    })

    // 6. Déconnexion : la place est libérée, le jeton reste valable (pour cette partie).
    socket.on('disconnect', (reason) => {
      watchers.delete(socket.id)
      if ((socket.data as SocketData).sessionId === seatsSession) seats?.leave(token)
      log.info({ role, socketId: socket.id, raison: reason, connectes: seats?.connected() }, 'tablette déconnectée')
      broadcastEtat()
      onTabletsChanged?.()
    })
  })

  return {
    sessionChanged() {
      syncSeats()
      broadcastEtat()
    },

    journal(entry) {
      for (const { socket, role, tablette } of watchers.values()) {
        const vue = session.journalEntryFor(entry, role, tablette)
        if (vue) socket.emit('journal:add', vue)
      }
    },

    tablettes() {
      return seats?.tablets() ?? []
    },

    pushViews() {
      for (const watcher of watchers.values()) sendView(watcher)
    },

    readsChanged() {
      for (const { socket, role, tablette, follows } of watchers.values()) {
        for (const follow of follows.values()) {
          // Sans trace dans le journal : ce n'est pas le joueur qui redemande.
          // null : l'application n'est plus visible pour cette tablette.
          const result = session.read(role, tablette, follow, false) ?? { ok: false, message: 'Indisponible pour le moment' }
          const json = JSON.stringify(result)
          if (json === follow.last) continue
          follow.last = json
          const update: AppUpdate = { node: follow.node, input: follow.input, payload: follow.payload, result }
          socket.emit('app:update', update)
          log.debug({ role, node: follow.node, input: follow.input, ok: result.ok }, 'lecture mise à jour envoyée')
        }
      }
    },

    places,
  }
}
