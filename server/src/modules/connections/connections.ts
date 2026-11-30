/**
 * Branche les tablettes sur Socket.IO (namespace principal).
 * Le namespace /iot a sa propre authentification (module iot) : il n'est pas concerné.
 *
 * connections ne décide rien : il identifie la tablette, transmet ses demandes
 * à la session (le point central) et lui renvoie les réponses.
 */
import type { Logger } from 'pino'
import type { Server, Socket } from 'socket.io'
import { z } from 'zod'
import type { CommandResult, PageUpdate, PageWatchResult, PlayerRole, Welcome } from '@escape/shared'
import type { ScenarioConfig } from '../scenario-loader/index.js'
import type { SessionManager } from '../session/index.js'
import type { Seats } from './seats.js'

export type ConnectionsDeps = {
  config: ScenarioConfig
  seats: Seats
  /** Le point central : connections ne fait que lui transmettre les demandes. */
  session: Pick<SessionManager, 'page' | 'dispatch'>
  log: Logger
}

/** Ce que connections offre à la session (ses « sorties »). */
export type Connections = {
  /** L'état a changé : renvoyer aux tablettes les pages regardées qui ont changé. */
  pagesChanged(): void
}

const PageRequestSchema = z.object({ url: z.string().min(1) }).strict()
const CommandSchema = z
  .object({ node: z.string().min(1), input: z.string().min(1), payload: z.unknown().optional() })
  .strict()

type SocketData = { role: string; token: string }

/** Les pages regardées par une tablette, avec la dernière version envoyée (JSON). */
type Watcher = { socket: Socket; role: string; pages: Map<string, string> }

export function attachConnections(io: Server, { config, seats, session, log }: ConnectionsDeps): Connections {
  const watchers = new Map<string, Watcher>()

  // 1. À l'ouverture du socket : mot de passe ou jeton → rôle, ou refus.
  io.use((socket, next) => {
    const auth = (socket.handshake.auth ?? {}) as { password?: unknown; token?: unknown }

    const result =
      typeof auth.token === 'string'
        ? seats.resume(auth.token)
        : typeof auth.password === 'string'
          ? seats.login(auth.password)
          : ({ ok: false, error: 'mot de passe requis' } as const)

    if (!result.ok) {
      log.warn({ socketId: socket.id, raison: result.error }, 'connexion refusée')
      return next(new Error(result.error))
    }

    const data: SocketData = { role: result.role, token: result.token }
    socket.data = data
    next()
  })

  // 2. Connexion acceptée : salle du rôle + welcome.
  io.on('connection', (socket) => {
    const { role, token } = socket.data as SocketData
    const watcher: Watcher = { socket, role, pages: new Map() }
    watchers.set(socket.id, watcher)

    void socket.join(role)
    const welcome: Welcome = { role, ecran: config.roles[role]!.ecran, token }
    socket.emit('welcome', welcome)
    log.info({ role, socketId: socket.id, connectes: seats.connected() }, 'tablette connectée')

    // 3. Une page demandée : la session la renvoie filtrée pour ce rôle, ou rien.
    //    La tablette la regarde désormais : elle recevra ses mises à jour.
    socket.on('page:watch', (payload: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return
      const reply = ack as (result: PageWatchResult) => void

      const request = PageRequestSchema.safeParse(payload)
      if (!request.success) {
        log.warn({ role, socketId: socket.id }, 'page:watch mal formé')
        return reply({ ok: false })
      }

      const { url } = request.data
      const page = session.page(role, url)
      watcher.pages.set(url, JSON.stringify(page))
      log.debug({ role, url, trouvee: page !== null }, 'page demandée')
      reply(page ? { ok: true, page } : { ok: false })
    })

    // 4. La tablette quitte une page : plus de mises à jour pour celle-ci.
    socket.on('page:unwatch', (payload: unknown) => {
      const request = PageRequestSchema.safeParse(payload)
      if (request.success) watcher.pages.delete(request.data.url)
    })

    // 5. Une action du joueur : transmise à la session, qui vérifie tout.
    socket.on('cmd', (payload: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return
      const reply = ack as (result: CommandResult) => void

      const command = CommandSchema.safeParse(payload)
      if (!command.success) {
        log.warn({ role, socketId: socket.id }, 'cmd mal formé')
        return reply({ ok: false, message: 'Commande mal formée' })
      }

      const { node, input, payload: value } = command.data
      reply(
        session.dispatch({
          node,
          input,
          payload: value,
          // Rôle lu dans config.yaml ; le type deviendra un simple texte à l'étape 4.
          from: { kind: 'player', role: role as PlayerRole, deviceId: socket.id },
        }),
      )
    })

    // 6. Déconnexion : la place est libérée, le jeton reste valable.
    socket.on('disconnect', (reason) => {
      watchers.delete(socket.id)
      seats.leave(token)
      log.info({ role, socketId: socket.id, raison: reason, connectes: seats.connected() }, 'tablette déconnectée')
    })
  })

  return {
    pagesChanged() {
      for (const { socket, role, pages } of watchers.values()) {
        for (const [url, last] of pages) {
          const page = session.page(role, url)
          const json = JSON.stringify(page)
          if (json === last) continue
          pages.set(url, json)
          const update: PageUpdate = { url, page }
          socket.emit('page:update', update)
          log.debug({ role, url, visible: page !== null }, 'page mise à jour envoyée')
        }
      }
    },
  }
}
