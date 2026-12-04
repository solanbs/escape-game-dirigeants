/**
 * Le back-office du MJ : namespace Socket.IO /backoffice, séparé de celui des
 * joueurs (portail à part, authentification à part).
 *
 * Le MJ s'y connecte avec son compte, choisit un scénario, ouvre la partie
 * (ce qui donne un code aux joueurs), la lance, la met en pause, la termine.
 * Chaque commande est transmise à la session ; le back-office ne décide rien
 * d'autre que « est-ce bien le MJ ? ».
 */
import { randomUUID } from 'node:crypto'
import type { Logger } from 'pino'
import type { Namespace } from 'socket.io'
import { z } from 'zod'
import type { BackofficeState, BackofficeWelcome, CommandResult, PlacesRole, VoirCommeResult } from '@escape/shared'
import { GameError, type SessionManager } from '../session/index.js'
import type { GmAccount } from './account.js'

export type BackofficeDeps = {
  account: GmAccount
  session: Pick<
    SessionManager,
    'info' | 'scenarios' | 'create' | 'start' | 'pause' | 'resume' | 'end' | 'dashboard' | 'seeAs' | 'force'
  >
  /** Places et tablettes connectées, par rôle (fourni par connections, via index.ts). */
  roles: () => Record<string, PlacesRole>
  log: Logger
}

export type Backoffice = {
  /** Renvoie l'état à jour au MJ (après un changement de partie ou de tablettes). */
  refresh(): void
}

const ChargerSchema = z.object({ scenario: z.string().min(1), equipe: z.string().min(1) }).strict()
const ForcerSchema = z.union([
  z.object({ node: z.string().min(1), input: z.string().min(1), payload: z.unknown().optional() }).strict(),
  z.object({ node: z.string().min(1), output: z.string().min(1) }).strict(),
])
const VoirCommeSchema = z.object({ role: z.string().min(1) }).strict()

/** Salle Socket.IO des MJ connectés. */
const ROOM = 'mj'

export function attachBackoffice(nsp: Namespace, { account, session, roles, log }: BackofficeDeps): Backoffice {
  /** Jetons des MJ connectés : une page rechargée se reconnecte sans mot de passe. */
  const tokens = new Set<string>()

  function state(): BackofficeState {
    return { scenarios: session.scenarios(), partie: session.info, roles: roles(), tableau: session.dashboard() }
  }

  // 1. À l'ouverture du socket : identifiant + mot de passe, ou jeton.
  nsp.use((socket, next) => {
    const auth = (socket.handshake.auth ?? {}) as { identifiant?: unknown; motDePasse?: unknown; token?: unknown }

    if (typeof auth.token === 'string' && tokens.has(auth.token)) {
      socket.data = { token: auth.token }
      return next()
    }
    if (typeof auth.identifiant === 'string' && typeof auth.motDePasse === 'string' && account.check(auth.identifiant, auth.motDePasse)) {
      const token = randomUUID()
      tokens.add(token)
      socket.data = { token }
      return next()
    }

    const error = typeof auth.token === 'string' ? 'jeton inconnu' : 'identifiant ou mot de passe incorrect'
    log.warn({ socketId: socket.id, raison: error }, 'back-office : connexion refusée')
    next(new Error(error))
  })

  // 2. MJ connecté : jeton + état complet, puis ses commandes.
  nsp.on('connection', (socket) => {
    void socket.join(ROOM)
    const welcome: BackofficeWelcome = { token: (socket.data as { token: string }).token }
    socket.emit('bo:welcome', welcome)
    socket.emit('bo:etat', state())
    log.info({ socketId: socket.id }, 'back-office : MJ connecté')

    /** Exécute une commande du MJ et répond ; une GameError devient un refus lisible. */
    function command(name: string, run: (payload: unknown) => string) {
      socket.on(name, (payload: unknown, ack: unknown) => {
        const reply = typeof ack === 'function' ? (ack as (r: CommandResult) => void) : () => {}
        try {
          const message = run(payload)
          log.info({ commande: name }, `back-office : ${message}`)
          reply({ ok: true, message })
        } catch (err) {
          if (err instanceof GameError) {
            log.warn({ commande: name, raison: err.message }, 'back-office : commande refusée')
            reply({ ok: false, message: err.message })
          } else {
            // Bug : on le journalise sans faire tomber le serveur.
            log.error({ err, commande: name }, 'back-office : erreur interne')
            reply({ ok: false, message: 'Erreur interne' })
          }
        }
        nsp.to(ROOM).emit('bo:etat', state())
      })
    }

    command('bo:charger', (payload) => {
      const request = ChargerSchema.safeParse(payload)
      if (!request.success) throw new GameError('Choisissez un scénario et un nom d’équipe')
      const info = session.create(request.data.equipe, request.data.scenario)
      return `partie ouverte, code ${info.code}`
    })
    command('bo:lancer', () => (session.start(), 'partie lancée'))
    command('bo:pause', () => (session.pause(), 'partie en pause'))
    command('bo:reprendre', () => (session.resume(), 'partie reprise'))
    command('bo:terminer', () => (session.end(), 'partie terminée'))

    // Forcer une étape : une entrée (avec une valeur) ou directement une sortie. Tracé dans le journal.
    command('bo:force', (payload) => {
      const request = ForcerSchema.safeParse(payload)
      if (!request.success) throw new GameError('Indiquez un nœud et une entrée (input) ou une sortie (output)')
      const result = session.force(request.data)
      if (!result.ok) throw new GameError(result.message ?? 'refusé')
      return result.message ?? 'fait'
    })

    // Voir exactement ce que reçoit une tablette de ce rôle (sans rien changer à la partie).
    socket.on('bo:seeAs', (payload: unknown, ack: unknown) => {
      if (typeof ack !== 'function') return
      const reply = ack as (r: VoirCommeResult) => void
      const request = VoirCommeSchema.safeParse(payload)
      if (!request.success) return reply({ ok: false, message: 'Indiquez un rôle' })
      try {
        reply({ ok: true, ...session.seeAs(request.data.role) })
      } catch (err) {
        if (!(err instanceof GameError)) log.error({ err }, 'back-office : erreur interne')
        reply({ ok: false, message: err instanceof GameError ? err.message : 'Erreur interne' })
      }
    })

    socket.on('disconnect', () => log.info({ socketId: socket.id }, 'back-office : MJ déconnecté'))
  })

  return {
    refresh() {
      nsp.to(ROOM).emit('bo:etat', state())
    },
  }
}
