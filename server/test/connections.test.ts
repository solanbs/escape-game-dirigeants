/**
 * Test d'intégration : un vrai serveur Socket.IO et de vrais clients,
 * comme une tablette (sans le reste du serveur).
 */
import assert from 'node:assert/strict'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { Server } from 'socket.io'
import { io as connect, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, it } from 'vitest'
import type { CommandResult, PageUpdate, PageWatchResult, Welcome } from '@escape/shared'
import { attachConnections, createSeats, type Connections } from '../src/modules/connections/index.js'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { loadPages, type ScenarioConfig } from '../src/modules/scenario-loader/index.js'
import { SessionManager } from '../src/modules/session/index.js'
import { createEngine, registry } from '../src/modules/timeline/index.js'
import { demoScenario } from '../src/scenarios/demo.js'
import { silentLog } from './helpers.js'

const config: ScenarioConfig = {
  roles: {
    master: { motDePasse: 'm', ecran: 'bureau', joueurs: { min: 1, max: 1 } },
    ops: { motDePasse: 'o', ecran: 'bureau', joueurs: { min: 1, max: 6 } },
  },
}

// Les pages du scénario de démonstration.
const pages = loadPages(join(import.meta.dirname, '../../scenarios/demo'), config)

let httpServer: HttpServer
let io: Server
let url: string
const clients: Socket[] = []

beforeEach(async () => {
  httpServer = createServer()
  io = new Server(httpServer)

  // Une vraie session, avec une partie lancée, comme sur le serveur.
  let connections: Connections | undefined
  const session = new SessionManager({
    engine: createEngine(demoScenario, registry),
    repo: new MemorySessionRepo(),
    outputs: { pushViews() {}, pagesChanged: () => connections?.pagesChanged(), notify() {}, cue() {} },
    log: silentLog,
    pages,
  })
  session.create('Test')
  session.start()
  connections = attachConnections(io, { config, seats: createSeats(config), session, log: silentLog })
  await new Promise<void>((resolve) => httpServer.listen(0, resolve))
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`
})

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect()
  await new Promise<void>((resolve) => io.close(() => resolve()))
})

/** Connecte une tablette ; renvoie le welcome reçu, ou le message de refus. */
function tablet(auth: object): Promise<{ welcome?: Welcome; refused?: string; socket: Socket }> {
  const socket = connect(url, { auth, reconnection: false, forceNew: true })
  clients.push(socket)
  return new Promise((resolve) => {
    socket.on('welcome', (welcome: Welcome) => resolve({ welcome, socket }))
    socket.on('connect_error', (err) => resolve({ refused: err.message, socket }))
  })
}

describe('connexion des tablettes', () => {
  it('un mot de passe de rôle donne le rôle, l’écran et un jeton', async () => {
    const { welcome } = await tablet({ password: 'o' })
    assert.equal(welcome?.role, 'ops')
    assert.equal(welcome?.ecran, 'bureau')
    assert.ok(welcome?.token)
  })

  it('un mot de passe inconnu ou absent est refusé', async () => {
    assert.equal((await tablet({ password: 'azerty' })).refused, 'mot de passe inconnu')
    assert.equal((await tablet({})).refused, 'mot de passe requis')
  })

  it('une 2e tablette master est refusée, puis acceptée quand la 1re part', async () => {
    const first = await tablet({ password: 'm' })
    assert.equal(first.welcome?.role, 'master')
    assert.equal((await tablet({ password: 'm' })).refused, 'nombre maximum de joueurs atteint')

    first.socket.disconnect()
    // Le serveur libère la place dès qu'il voit la déconnexion : on réessaie jusqu'à 1 s.
    let role: string | undefined
    for (let i = 0; i < 50 && !role; i++) {
      role = (await tablet({ password: 'm' })).welcome?.role
      if (!role) await new Promise((resolve) => setTimeout(resolve, 20))
    }
    assert.equal(role, 'master')
  })

  it('une tablette qui revient avec son jeton retrouve son rôle', async () => {
    const first = await tablet({ password: 'm' })
    first.socket.disconnect()
    const again = await tablet({ token: first.welcome!.token })
    assert.equal(again.welcome?.role, 'master')
    assert.equal(again.welcome?.token, first.welcome!.token)
  })

  it('la tablette est rangée dans la salle de son rôle', async () => {
    const ops = await tablet({ password: 'o' })
    const master = await tablet({ password: 'm' })
    const received: string[] = []
    ops.socket.on('test', () => received.push('ops'))
    master.socket.on('test', () => received.push('master'))

    io.to('ops').emit('test')
    await new Promise((resolve) => setTimeout(resolve, 50))
    assert.deepEqual(received, ['ops'])
  })
})

/** Demande une page et renvoie la réponse directe du serveur. */
function watch(socket: Socket, payload: unknown): Promise<PageWatchResult> {
  return new Promise((resolve) => socket.emit('page:watch', payload, resolve))
}

describe('page:watch', () => {
  it('une ops reçoit la page publique, sans le post pas encore débloqué', async () => {
    const { socket } = await tablet({ password: 'o' })
    const result = await watch(socket, { url: 'linkedin.com/in/david-ecnasiol' })
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.page.template, 'Linkedin')
    const ids = (result.page.data as { activite: { id: string }[] }).activite.map((p) => p.id)
    assert.ok(!ids.includes('anciens-salaries'))
    assert.ok(!JSON.stringify(result.page).includes('visible'))
  })

  it('la page du master est « introuvable » pour une ops, visible pour le master', async () => {
    const ops = await tablet({ password: 'o' })
    assert.deepEqual(await watch(ops.socket, { url: 'intranet.carbona-racing.fr/notes/acces-bureaux' }), { ok: false })
    const master = await tablet({ password: 'm' })
    assert.equal((await watch(master.socket, { url: 'intranet.carbona-racing.fr/notes/acces-bureaux' })).ok, true)
  })

  it('une demande mal formée ou une page inconnue répondent { ok: false }', async () => {
    const { socket } = await tablet({ password: 'o' })
    assert.deepEqual(await watch(socket, { adresse: 'x' }), { ok: false })
    assert.deepEqual(await watch(socket, { url: 'nexiste.pas' }), { ok: false })
  })
})

/** Envoie une commande et renvoie la réponse directe du serveur. */
function command(socket: Socket, payload: unknown): Promise<CommandResult> {
  return new Promise((resolve) => socket.emit('cmd', payload, resolve))
}

/** Attend le prochain page:update (ou null après `ms`). */
function nextUpdate(socket: Socket, ms = 500): Promise<PageUpdate | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms)
    socket.once('page:update', (update: PageUpdate) => {
      clearTimeout(timer)
      resolve(update)
    })
  })
}

const postIds = (data: unknown) => (data as { activite: { id: string }[] }).activite.map((p) => p.id)

describe('cmd et page:update : une page qui change en direct', () => {
  it('le master envoie le mail : la page de l’ops se met à jour toute seule', async () => {
    const ops = await tablet({ password: 'o' })
    const master = await tablet({ password: 'm' })

    const avant = await watch(ops.socket, { url: 'linkedin.com/in/david-ecnasiol' })
    assert.ok(avant.ok && !postIds(avant.page.data).includes('anciens-salaries'))

    const update = nextUpdate(ops.socket)
    assert.deepEqual(await command(master.socket, { node: 'mailDavid', input: 'send' }), { ok: true, message: 'Mail envoyé' })

    const recu = await update
    assert.ok(recu?.page, 'la tablette ops aurait dû recevoir page:update')
    assert.equal(recu.url, 'linkedin.com/in/david-ecnasiol')
    assert.ok(postIds(recu.page.data).includes('anciens-salaries'))
    assert.ok(!JSON.stringify(recu).includes('visible'))
  })

  it('une ops ne peut pas envoyer le mail (réservé au master)', async () => {
    const ops = await tablet({ password: 'o' })
    assert.deepEqual(await command(ops.socket, { node: 'mailDavid', input: 'send' }), { ok: false, message: 'Action non autorisée' })
  })

  it('une commande mal formée est refusée', async () => {
    const master = await tablet({ password: 'm' })
    assert.deepEqual(await command(master.socket, { noeud: 'mailDavid' }), { ok: false, message: 'Commande mal formée' })
  })

  it('pas de mise à jour pour une page quittée (page:unwatch), ni quand rien ne change', async () => {
    const ops = await tablet({ password: 'o' })
    const master = await tablet({ password: 'm' })
    await watch(ops.socket, { url: 'linkedin.com/in/david-ecnasiol' })

    // Une action qui ne change pas la page : aucun envoi.
    const rien = nextUpdate(ops.socket, 200)
    await command(master.socket, { node: 'alarmPanel', input: 'submit', payload: 'mauvais' })
    assert.equal(await rien, null)

    // La page quittée : aucun envoi, même quand elle change.
    ops.socket.emit('page:unwatch', { url: 'linkedin.com/in/david-ecnasiol' })
    await new Promise((resolve) => setTimeout(resolve, 50))
    const quittee = nextUpdate(ops.socket, 200)
    await command(master.socket, { node: 'mailDavid', input: 'send' })
    assert.equal(await quittee, null)
  })
})
