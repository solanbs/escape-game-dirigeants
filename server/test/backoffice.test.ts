import assert from 'node:assert/strict'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Server } from 'socket.io'
import { io as connect, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, it } from 'vitest'
import type { BackofficeState, BackofficeWelcome, CommandResult, VoirCommeResult, Welcome } from '@escape/shared'
import { attachBackoffice, createGmAccount, GmAccountError, type Backoffice } from '../src/modules/backoffice/index.js'
import { attachConnections, type Connections } from '../src/modules/connections/index.js'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { SessionManager } from '../src/modules/session/index.js'
import { gamesWithBrokenScenario, silentLog } from './helpers.js'

describe('compte du MJ', () => {
  it('le mot de passe vient de GM_PASSWORD ; identifiant mj', () => {
    const account = createGmAccount('secret-mj')
    assert.equal(account.identifiant, 'mj')
    assert.ok(account.check('mj', 'secret-mj'))
    assert.ok(!account.check('mj', 'faux'))
    assert.ok(!account.check('admin', 'secret-mj'))
  })

  it('sans GM_PASSWORD, erreur : le serveur refuse de démarrer', () => {
    assert.throws(() => createGmAccount(undefined), GmAccountError)
    assert.throws(() => createGmAccount('   '), /GM_PASSWORD manquant/)
  })
})

// ---------------------------------------------------------------------------
// Le parcours complet, sur un vrai serveur Socket.IO
// ---------------------------------------------------------------------------

let httpServer: HttpServer
let io: Server
let url: string
const clients: Socket[] = []
/** La démo et un scénario invalide (« casse »), dans un dossier jetable. */
let scenarios: ReturnType<typeof gamesWithBrokenScenario>

beforeEach(async () => {
  httpServer = createServer()
  io = new Server(httpServer)
  scenarios = gamesWithBrokenScenario()
  let connections: Connections | undefined
  const session = new SessionManager({
    games: scenarios.games,
    repo: new MemorySessionRepo(),
    outputs: {
      sessionChanged: () => connections?.sessionChanged(),
      pushViews() {},
      pagesChanged() {},
      journal: (entry) => {
        connections?.journal(entry)
        backoffice?.journal(entry)
      },
      cue() {},
    },
    log: silentLog,
    newCode: () => 'K7QX',
  })
  // Comme index.ts : une tablette qui arrive ou part rafraîchit l'état du MJ.
  let backoffice: Backoffice | undefined
  connections = attachConnections(io, { session, log: silentLog, onTabletsChanged: () => backoffice?.refresh() })
  backoffice = attachBackoffice(io.of('/backoffice'), {
    account: createGmAccount('secret-mj'),
    session,
    roles: () => connections!.places(),
    tablettes: () => connections!.tablettes(),
    log: silentLog,
  })
  await new Promise<void>((resolve) => httpServer.listen(0, resolve))
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`
})

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect()
  await new Promise<void>((resolve) => io.close(() => resolve()))
  scenarios.cleanup()
})

/** Connecte le back-office ; renvoie le jeton et le premier état, ou le refus. */
function mj(auth: object): Promise<{ socket: Socket; token?: string; state?: BackofficeState; refused?: string }> {
  const socket = connect(`${url}/backoffice`, { auth, reconnection: false, forceNew: true })
  clients.push(socket)
  return new Promise((resolve) => {
    let token: string | undefined
    socket.on('bo:welcome', (w: BackofficeWelcome) => (token = w.token))
    socket.once('bo:etat', (state: BackofficeState) => resolve({ socket, token, state }))
    socket.on('connect_error', (err) => resolve({ socket, refused: err.message }))
  })
}

function send(socket: Socket, event: string, payload?: unknown): Promise<CommandResult> {
  return new Promise((resolve) => socket.emit(event, payload, resolve))
}

function tablet(auth: object): Promise<{ welcome?: Welcome; refused?: string }> {
  const socket = connect(url, { auth, reconnection: false, forceNew: true })
  clients.push(socket)
  return new Promise((resolve) => {
    socket.on('welcome', (welcome: Welcome) => resolve({ welcome }))
    socket.on('connect_error', (err) => resolve({ refused: err.message }))
  })
}

describe('back-office', () => {
  it('refuse un mauvais mot de passe ou un jeton inconnu', async () => {
    assert.equal((await mj({ identifiant: 'mj', motDePasse: 'faux' })).refused, 'identifiant ou mot de passe incorrect')
    assert.equal((await mj({ token: 'faux' })).refused, 'jeton inconnu')
  })

  it('le MJ connecté reçoit un jeton et l’état : scénarios disponibles, pas de partie', async () => {
    const { token, state } = await mj({ identifiant: 'mj', motDePasse: 'secret-mj' })
    assert.ok(token)
    assert.equal(state?.partie, null)
    assert.ok(state?.scenarios.find((s) => s.id === 'demo')?.valide)
    // Reconnexion avec le jeton, sans mot de passe.
    assert.ok((await mj({ token })).state)
  })

  it('parcours complet : charger, rejoindre avec le code, lancer, terminer', async () => {
    const { socket } = await mj({ identifiant: 'mj', motDePasse: 'secret-mj' })

    // Avant que le MJ charge un scénario : impossible de rejoindre.
    assert.equal((await tablet({ code: 'K7QX', password: 'ops123' })).refused, 'aucune partie ouverte')

    assert.deepEqual(await send(socket, 'bo:charger', { scenario: 'demo', equipe: 'Les Requins' }), {
      ok: true,
      message: 'partie ouverte, code K7QX',
    })
    // L'état du MJ montre les places : 1 ops connectée sur 6, 0 master sur 1.
    const avecOps = new Promise<BackofficeState>((resolve) => {
      const handler = (e: BackofficeState) => {
        if (e.roles.ops?.connectes !== 1) return
        socket.off('bo:etat', handler)
        resolve(e)
      }
      socket.on('bo:etat', handler)
    })
    assert.equal((await tablet({ code: 'K7QX', password: 'ops123' })).welcome?.role, 'ops')
    assert.deepEqual((await avecOps).roles, { master: { max: 1, connectes: 0 }, ops: { max: 6, connectes: 1 } })

    assert.deepEqual(await send(socket, 'bo:lancer'), { ok: true, message: 'partie lancée' })
    assert.equal((await send(socket, 'bo:lancer')).ok, false) // déjà lancée

    const etat = new Promise<BackofficeState>((resolve) => socket.once('bo:etat', resolve))
    assert.deepEqual(await send(socket, 'bo:terminer'), { ok: true, message: 'partie terminée' })
    assert.equal((await etat).partie?.status, 'ended')
    assert.equal((await tablet({ code: 'K7QX', password: 'ops123' })).refused, 'aucune partie ouverte')
  })

  it('refuse de charger un scénario invalide ou inconnu, avec la raison', async () => {
    const { socket } = await mj({ identifiant: 'mj', motDePasse: 'secret-mj' })
    const result = await send(socket, 'bo:charger', { scenario: 'casse', equipe: 'A' })
    assert.equal(result.ok, false)
    assert.match(result.message!, /config\.yaml/)
    assert.equal((await send(socket, 'bo:charger', { scenario: 'x' })).ok, false)
  })

  it('tableau de bord, forcer une étape, voir comme un rôle', async () => {
    const { socket } = await mj({ identifiant: 'mj', motDePasse: 'secret-mj' })
    const ouverte = new Promise<BackofficeState>((resolve) => socket.once('bo:etat', resolve))
    await send(socket, 'bo:charger', { scenario: 'demo', equipe: 'A' })
    const etat = await ouverte
    assert.ok(etat.tableau?.noeuds.some((n) => n.id === 'alarmPanel'))
    assert.deepEqual(etat.tableau?.fired, [])
    await send(socket, 'bo:lancer')

    const apres = new Promise<BackofficeState>((resolve) => socket.once('bo:etat', resolve))
    assert.deepEqual(await send(socket, 'bo:force', { node: 'alarmPanel', output: 'solved' }), {
      ok: true,
      message: 'alarmPanel.solved déclenchée',
    })
    assert.ok((await apres).tableau?.fired.includes('alarmPanel.solved'))
    assert.equal((await send(socket, 'bo:force', { node: 'alarmPanel', output: 'ouvert' })).ok, false)
    assert.equal((await send(socket, 'bo:force', { node: 'alarmPanel' })).ok, false)

    const voir = (role: string) => new Promise<VoirCommeResult>((resolve) => socket.emit('bo:seeAs', { role }, resolve))
    const master = await voir('master')
    assert.ok(master.ok && master.vue.nodes.some((n) => n.id === 'maelSession'))
    const ops = await voir('ops')
    assert.ok(ops.ok && !ops.vue.nodes.some((n) => n.id === 'maelSession'))
    assert.deepEqual(await voir('hacker'), { ok: false, message: 'Rôle inconnu « hacker » (rôles : master, ops)' })
  })

  it('une tablette joueur ne peut pas se connecter au back-office avec un mot de passe de rôle', async () => {
    assert.ok((await mj({ identifiant: 'mj', motDePasse: 'master123' })).refused)
  })
})
