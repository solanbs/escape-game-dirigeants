/**
 * Test d'intégration : un vrai serveur Socket.IO, une vraie session et de vrais
 * clients, comme des tablettes (scénario de démonstration du dépôt).
 */
import assert from 'node:assert/strict'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Server } from 'socket.io'
import { io as connect, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, it } from 'vitest'
import type { AppUpdate, CommandResult, EtatPartie, PageView, PartieTerminee, ViewState, Welcome } from '@escape/shared'
import { attachConnections, type Connections } from '../src/modules/connections/index.js'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { SessionManager } from '../src/modules/session/index.js'
import { demoGames, silentLog } from './helpers.js'

// Mots de passe de scenarios/demo/config.yaml
const MASTER = 'master123'
const OPS = 'ops123'

let httpServer: HttpServer
let io: Server
let url: string
let session: SessionManager
const clients: Socket[] = []

beforeEach(async () => {
  httpServer = createServer()
  io = new Server(httpServer)

  let connections: Connections | undefined
  session = new SessionManager({
    games: demoGames(),
    repo: new MemorySessionRepo(),
    outputs: {
      sessionChanged: () => connections?.sessionChanged(),
      pushViews: () => connections?.pushViews(),
      readsChanged: () => connections?.readsChanged(),
      journal: (entry) => connections?.journal(entry),
      cue() {},
    },
    log: silentLog,
    newCode: () => 'ABCD',
  })
  connections = attachConnections(io, { session, log: silentLog })
  await new Promise<void>((resolve) => httpServer.listen(0, resolve))
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`
})

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect()
  await new Promise<void>((resolve) => io.close(() => resolve()))
})

/** Le MJ ouvre une partie (code ABCD) et, par défaut, la lance. */
function openGame(start = true) {
  session.create('Test', 'demo')
  if (start) session.start()
}

/**
 * Connecte une tablette ; renvoie le welcome reçu, ou le message de refus.
 * `views` : toutes les vues reçues, dans l'ordre (écoutées dès l'ouverture du socket).
 */
function tablet(auth: object): Promise<{ welcome?: Welcome; refused?: string; socket: Socket; views: ViewState[] }> {
  const socket = connect(url, { auth, reconnection: false, forceNew: true })
  clients.push(socket)
  const views: ViewState[] = []
  socket.on('view', (view: ViewState) => views.push(view))
  return new Promise((resolve) => {
    socket.on('welcome', (welcome: Welcome) => resolve({ welcome, socket, views }))
    socket.on('connect_error', (err) => resolve({ refused: err.message, socket, views }))
  })
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('connexion des tablettes', () => {
  it('sans partie ouverte, personne ne peut se connecter', async () => {
    assert.equal((await tablet({ code: 'ABCD', password: OPS })).refused, 'aucune partie ouverte')
  })

  it('le code de la partie et le mot de passe d’un rôle donnent le rôle, l’écran et un jeton', async () => {
    openGame(false) // une partie en attente suffit pour se connecter
    const { welcome } = await tablet({ code: 'ABCD', password: OPS })
    assert.equal(welcome?.role, 'ops')
    assert.equal(welcome?.ecran, 'bureau')
    assert.ok(welcome?.token)
  })

  it('le code est accepté en minuscules et avec des espaces', async () => {
    openGame()
    assert.equal((await tablet({ code: ' abcd ', password: OPS })).welcome?.role, 'ops')
  })

  it('un mauvais code, un mauvais mot de passe ou un champ manquant sont refusés', async () => {
    openGame()
    assert.equal((await tablet({ code: 'ZZZZ', password: OPS })).refused, 'code de partie inconnu')
    assert.equal((await tablet({ code: 'ABCD', password: 'azerty' })).refused, 'mot de passe inconnu')
    assert.equal((await tablet({ password: OPS })).refused, 'code de partie et mot de passe requis')
  })

  it('une 2e tablette master est refusée, puis acceptée quand la 1re part', async () => {
    openGame()
    const first = await tablet({ code: 'ABCD', password: MASTER })
    assert.equal(first.welcome?.role, 'master')
    assert.equal((await tablet({ code: 'ABCD', password: MASTER })).refused, 'nombre maximum de joueurs atteint')

    first.socket.disconnect()
    // Le serveur libère la place dès qu'il voit la déconnexion : on réessaie jusqu'à 1 s.
    let role: string | undefined
    for (let i = 0; i < 50 && !role; i++) {
      role = (await tablet({ code: 'ABCD', password: MASTER })).welcome?.role
      if (!role) await wait(20)
    }
    assert.equal(role, 'master')
  })

  it('une tablette qui revient avec son jeton retrouve son rôle', async () => {
    openGame()
    const first = await tablet({ code: 'ABCD', password: MASTER })
    first.socket.disconnect()
    const again = await tablet({ token: first.welcome!.token })
    assert.equal(again.welcome?.role, 'master')
  })

  it('la tablette est rangée dans la salle de son rôle', async () => {
    openGame()
    const ops = await tablet({ code: 'ABCD', password: OPS })
    const master = await tablet({ code: 'ABCD', password: MASTER })
    const received: string[] = []
    ops.socket.on('test', () => received.push('ops'))
    master.socket.on('test', () => received.push('master'))

    io.to('ops').emit('test')
    await wait(50)
    assert.deepEqual(received, ['ops'])
  })
})

describe('salle d’attente (partie:etat)', () => {
  /** Attend le prochain partie:etat qui vérifie `ok`. */
  const etatQuand = (socket: Socket, ok: (e: EtatPartie) => boolean) =>
    new Promise<EtatPartie>((resolve) => {
      const handler = (e: EtatPartie) => {
        if (!ok(e)) return
        socket.off('partie:etat', handler)
        resolve(e)
      }
      socket.on('partie:etat', handler)
    })

  it('chaque tablette reçoit les places par rôle, mises à jour à chaque connexion', async () => {
    openGame(false)
    const ops = await tablet({ code: 'ABCD', password: OPS })
    const avecMaster = etatQuand(ops.socket, (e) => e.roles.master!.connectes === 1)
    await tablet({ code: 'ABCD', password: MASTER })
    assert.deepEqual(await avecMaster, {
      equipe: 'Test',
      statut: 'lobby',
      roles: { master: { max: 1, connectes: 1 }, ops: { max: 6, connectes: 1 } },
    })
  })

  it('le lancement par le MJ est annoncé aux tablettes', async () => {
    openGame(false)
    const ops = await tablet({ code: 'ABCD', password: OPS })
    const lancee = etatQuand(ops.socket, (e) => e.statut === 'running')
    session.start()
    assert.equal((await lancee).statut, 'running')
  })
})

describe('fin de partie', () => {
  it('les tablettes sont prévenues et déconnectées ; leur jeton ne marche plus', async () => {
    openGame()
    const ops = await tablet({ code: 'ABCD', password: OPS })
    const ended = new Promise<PartieTerminee>((resolve) => ops.socket.once('partie:terminee', resolve))

    session.end()
    assert.deepEqual(await ended, { message: 'La partie est terminée.' })
    await wait(50)
    assert.equal(ops.socket.connected, false)
    assert.equal((await tablet({ token: ops.welcome!.token })).refused, 'jeton inconnu')
  })

  it('un jeton d’une partie précédente ne permet pas de rejoindre la suivante', async () => {
    openGame()
    const ops = await tablet({ code: 'ABCD', password: OPS })
    session.end()
    openGame()
    assert.equal((await tablet({ token: ops.welcome!.token })).refused, 'jeton inconnu')
  })
})

/** Envoie une commande et renvoie la réponse directe du serveur. */
function command(socket: Socket, payload: unknown): Promise<CommandResult> {
  return new Promise((resolve) => socket.emit('cmd', payload, resolve))
}

/** Ouvre une page : la lecture `open` du navigateur (nœud browser de la démo), comme toute commande. */
function open(socket: Socket, payload: unknown): Promise<CommandResult> {
  return command(socket, { node: 'browser', input: 'open', payload })
}
const pageOf = (result: CommandResult | undefined) => result?.data as PageView

describe('le navigateur, une application comme les autres : cmd browser.open', () => {
  it('une ops reçoit la page publique, sans le post pas encore débloqué', async () => {
    openGame()
    const { socket } = await tablet({ code: 'ABCD', password: OPS })
    const result = await open(socket, { url: 'linkedin.com/in/david-ecnasiol' })
    assert.equal(result.ok, true)
    assert.equal(pageOf(result).template, 'Linkedin')
    assert.ok(!postIds(pageOf(result).data).includes('anciens-salaries'))
    assert.ok(!JSON.stringify(result).includes('visible'))
  })

  it('la page du master est « introuvable » pour une ops, visible pour le master', async () => {
    openGame()
    const ops = await tablet({ code: 'ABCD', password: OPS })
    assert.deepEqual(await open(ops.socket, { url: 'intranet.carbona-racing.fr/notes/acces-bureaux' }), { ok: false, message: 'Page introuvable' })
    const master = await tablet({ code: 'ABCD', password: MASTER })
    assert.equal((await open(master.socket, { url: 'intranet.carbona-racing.fr/notes/acces-bureaux' })).ok, true)
  })

  it('une demande mal formée ou une page inconnue répondent ok: false', async () => {
    openGame()
    const { socket } = await tablet({ code: 'ABCD', password: OPS })
    assert.deepEqual(await open(socket, { adresse: 'x' }), { ok: false, message: 'Demande mal formée' })
    assert.deepEqual(await open(socket, { url: 'nexiste.pas' }), { ok: false, message: 'Page introuvable' })
  })

  it('avant le lancement, pas de navigateur : aucune page', async () => {
    openGame(false)
    const { socket } = await tablet({ code: 'ABCD', password: OPS })
    const result = await open(socket, { url: 'linkedin.com/in/david-ecnasiol' })
    assert.equal(result.ok, false)
    assert.equal(result.data, undefined)
  })

  it('les anciens messages du navigateur (page:watch, search) n’existent plus : un seul protocole, cmd', async () => {
    openGame()
    const { socket } = await tablet({ code: 'ABCD', password: OPS })
    const reponse = await Promise.race([
      new Promise((resolve) => socket.emit('page:watch', { url: 'linkedin.com/in/david-ecnasiol' }, resolve)),
      new Promise((resolve) => socket.emit('search', { query: 'ecnasiol' }, resolve)),
      wait(200).then(() => 'aucune réponse'),
    ])
    assert.equal(reponse, 'aucune réponse')
  })

  it('ouvrir une page ne change pas la partie et ne laisse aucune trace dans le journal', async () => {
    openGame()
    const { socket } = await tablet({ code: 'ABCD', password: OPS })
    const avant = { fired: [...session.dashboard()!.fired], journal: session.journal().length }
    await open(socket, { url: 'linkedin.com/in/david-ecnasiol' })
    assert.deepEqual(session.dashboard()!.fired, avant.fired)
    assert.equal(session.journal().length, avant.journal)
  })
})

/** Attend le prochain app:update (ou null après `ms`). */
function nextUpdate(socket: Socket, ms = 500): Promise<AppUpdate | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms)
    socket.once('app:update', (update: AppUpdate) => {
      clearTimeout(timer)
      resolve(update)
    })
  })
}

const postIds = (data: unknown) => (data as { activite: { id: string }[] }).activite.map((p) => p.id)

describe('cmd et app:update : une page qui change en direct', () => {
  it('le master envoie le mail : la page de l’ops se met à jour toute seule', async () => {
    openGame()
    const ops = await tablet({ code: 'ABCD', password: OPS })
    const master = await tablet({ code: 'ABCD', password: MASTER })

    const avant = await open(ops.socket, { url: 'linkedin.com/in/david-ecnasiol' })
    assert.ok(avant.ok && !postIds(pageOf(avant).data).includes('anciens-salaries'))

    const update = nextUpdate(ops.socket)
    assert.deepEqual(await command(master.socket, { node: 'mailDavid', input: 'send' }), { ok: true, message: 'Mail envoyé' })

    const recu = await update
    assert.ok(recu?.result.ok, 'la tablette ops aurait dû recevoir app:update')
    assert.equal(recu.node, 'browser')
    assert.equal(recu.input, 'open')
    assert.deepEqual(recu.payload, { url: 'linkedin.com/in/david-ecnasiol' })
    assert.ok(postIds(pageOf(recu.result).data).includes('anciens-salaries'))
    assert.ok(!JSON.stringify(recu).includes('visible'))
  })

  it('une page « introuvable » qui se débloque arrive toute seule', async () => {
    openGame()
    const ops = await tablet({ code: 'ABCD', password: OPS })
    const master = await tablet({ code: 'ABCD', password: MASTER })
    // La notice n'est visible qu'après la coupure de l'alarme (pages/notice-supersecure.yml).
    assert.equal((await open(ops.socket, { url: 'supersecure-alarmes.fr/archives/notices' })).ok, false)

    const update = nextUpdate(ops.socket)
    assert.equal((await command(master.socket, { node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234' })).ok, true)
    const recu = await update
    assert.equal(recu?.result.ok, true)
    assert.equal(pageOf(recu?.result).url, 'supersecure-alarmes.fr/archives/notices')
  })

  it('avant le lancement, les joueurs connectés ne peuvent pas agir', async () => {
    openGame(false)
    const master = await tablet({ code: 'ABCD', password: MASTER })
    assert.deepEqual(await command(master.socket, { node: 'mailDavid', input: 'send' }), { ok: false, message: "La partie n'a pas commencé" })
  })

  it('une ops ne peut pas envoyer le mail (réservé au master)', async () => {
    openGame()
    const ops = await tablet({ code: 'ABCD', password: OPS })
    assert.deepEqual(await command(ops.socket, { node: 'mailDavid', input: 'send' }), { ok: false, message: 'Action non autorisée' })
  })

  it('une commande mal formée est refusée', async () => {
    openGame()
    const master = await tablet({ code: 'ABCD', password: MASTER })
    assert.deepEqual(await command(master.socket, { noeud: 'mailDavid' }), { ok: false, message: 'Commande mal formée' })
  })

  it('pas de mise à jour quand rien ne change, ni pour une page remplacée par une autre', async () => {
    openGame()
    const ops = await tablet({ code: 'ABCD', password: OPS })
    const master = await tablet({ code: 'ABCD', password: MASTER })
    await open(ops.socket, { url: 'linkedin.com/in/david-ecnasiol' })

    const rien = nextUpdate(ops.socket, 200)
    await command(master.socket, { node: 'alarmPanel', input: 'submit', payload: 'mauvais' })
    assert.equal(await rien, null)

    // Seule la dernière lecture de chaque entrée est suivie : le LinkedIn n'est plus regardé.
    await open(ops.socket, { url: 'intranet.carbona-racing.fr/notes/acces-bureaux' })
    const quittee = nextUpdate(ops.socket, 200)
    await command(master.socket, { node: 'mailDavid', input: 'send' })
    assert.equal(await quittee, null)
  })
})

/** Attend que la tablette ait reçu `count` vues (ou renvoie ce qu'elle a après `ms`). */
async function views(t: { views: ViewState[] }, count: number, ms = 1000): Promise<ViewState[]> {
  for (let waited = 0; t.views.length < count && waited < ms; waited += 10) await wait(10)
  return t.views
}
const nodeIds = (view: ViewState | undefined) => view?.nodes.map((n) => n.id) ?? []

describe('view : ce que voit chaque tablette, poussé par le serveur', () => {
  it('à la connexion, chaque rôle reçoit sa vue et son écran', async () => {
    openGame()
    const master = await tablet({ code: 'ABCD', password: MASTER })
    const ops = await tablet({ code: 'ABCD', password: OPS })
    const [vueMaster] = await views(master, 1)
    const [vueOps] = await views(ops, 1)
    assert.equal(vueMaster?.ecran, 'bureau')
    assert.deepEqual(nodeIds(vueMaster), ['browser', 'courrier', 'explorateur', 'cracker', 'mailDavid', 'alarmPanel'])
    assert.deepEqual(nodeIds(vueOps), ['browser', 'explorateur', 'cracker'])
    assert.ok(!JSON.stringify(vueMaster).includes('SuperSecure1234'), 'jamais de solution dans une vue')
  })

  it('en salle d’attente, la vue est vide ; au lancement, elle arrive sans rien demander', async () => {
    openGame(false)
    const ops = await tablet({ code: 'ABCD', password: OPS })
    assert.deepEqual(nodeIds((await views(ops, 1))[0]), [])
    session.start()
    assert.deepEqual(nodeIds((await views(ops, 2))[1]), ['browser', 'explorateur', 'cracker'])
  })

  it('l’action d’un AUTRE joueur met à jour la vue, seulement chez ceux pour qui elle change', async () => {
    openGame()
    const master = await tablet({ code: 'ABCD', password: MASTER })
    const ops = await tablet({ code: 'ABCD', password: OPS })
    await views(master, 1)
    await views(ops, 1)

    // L'alarme change la vue des deux rôles (les ops voient la ronde de l'agent) ;
    // la session de Maël ne change que celle du master.
    await command(master.socket, { node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234' })
    assert.ok(nodeIds((await views(master, 2))[1]).includes('maelSession'))
    assert.deepEqual(nodeIds((await views(ops, 2))[1]), ['browser', 'explorateur', 'cracker', 'rondeAgent'])
    await command(master.socket, { node: 'maelSession', input: 'submit', payload: 'morinm:Carbona2024' })
    assert.ok(nodeIds((await views(master, 3))[2]).includes('shell'))
    await wait(100)
    assert.equal(ops.views.length, 2, 'la vue des ops n’a pas changé : rien n’est envoyé')
  })

  it('le MJ fait avancer la partie : la vue arrive sans aucune action du joueur', async () => {
    openGame()
    const master = await tablet({ code: 'ABCD', password: MASTER })
    await views(master, 1)
    session.force({ node: 'alarmPanel', output: 'solved' })
    assert.ok(nodeIds((await views(master, 2))[1]).includes('maelSession'))
  })
})
