/**
 * Étape 7 : le journal et les indices.
 * - les indices préparés (indices/*.yml) sont vérifiés au chargement ;
 * - la session écrit le journal ; chaque tablette ne reçoit que ce qui lui est adressé ;
 * - le MJ voit tout, et envoie des indices (bo:indice) à tous, à un rôle ou à une tablette.
 */
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server as HttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Server } from 'socket.io'
import { io as connect, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, it } from 'vitest'
import type { BackofficeState, CommandResult, JournalEntry, JournalVue, Welcome } from '@escape/shared'
import { attachBackoffice, createGmAccount, type Backoffice } from '../src/modules/backoffice/index.js'
import { attachConnections, type Connections } from '../src/modules/connections/index.js'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { createGameLoader, GameError, SessionManager } from '../src/modules/session/index.js'
import { demoGames, fakeOutputs, silentLog } from './helpers.js'

const SCENARIOS = join(import.meta.dirname, '../../scenarios')

// ---------------------------------------------------------------------------
// indices/*.yml
// ---------------------------------------------------------------------------

describe('indices préparés (indices/*.yml)', () => {
  let root: string
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'escape-indices-'))
    cpSync(join(SCENARIOS, 'demo'), join(root, 'demo'), { recursive: true })
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  /** Remplace les indices de la démo par un seul fichier ; renvoie le chargeur. */
  function withIndices(yaml: string) {
    rmSync(join(root, 'demo/indices'), { recursive: true, force: true })
    mkdirSync(join(root, 'demo/indices'))
    writeFileSync(join(root, 'demo/indices/test.yml'), yaml)
    return createGameLoader(root)
  }

  function assertRejected(yaml: string, pattern: RegExp) {
    const games = withIndices(yaml)
    assert.throws(() => games.load('demo'), (err: Error) => {
      assert.match(err.message, /indices[\\/]test\.yml/)
      assert.match(err.message, pattern)
      return true
    })
    assert.equal(games.list().find((s) => s.id === 'demo')?.valide, false)
  }

  it('ceux de la démo se chargent, avec leurs valeurs par défaut', () => {
    const { indices } = demoGames().load('demo')
    const alarme = indices.find((i) => i.id === 'alarme-1')
    assert.equal(alarme?.type, 'indice')
    assert.deepEqual(alarme?.pour, { roles: ['master', 'ops'] })
    assert.deepEqual(alarme?.utile, { after: [], before: ['alarmPanel.solved'] })
    const message = indices.find((i) => i.id === 'commanditaire-plans')
    assert.equal(message?.type, 'message')
    assert.deepEqual(message?.pour, { tous: true }) // défaut
    assert.equal(message?.notifier, true) // défaut
  })

  it('le dossier indices/ est facultatif', () => {
    rmSync(join(root, 'demo/indices'), { recursive: true })
    assert.deepEqual(createGameLoader(root).load('demo').indices, [])
  })

  it('data qui ne correspond pas au type', () => {
    assertRejected('- id: a\n  data: { titre: Sans texte }\n', /a : data\.texte/)
    assertRejected('- id: a\n  type: message\n  data: { texte: Salut, titre: Non }\n', /titre/)
  })

  it('type inconnu, rôle inconnu, id en double', () => {
    assertRejected('- id: a\n  type: secret\n  data: { texte: x }\n', /type/)
    assertRejected('- id: a\n  pour: { roles: [hacker] }\n  data: { texte: x }\n', /rôle inconnu « hacker »/)
    assertRejected('- id: a\n  data: { texte: x }\n- id: a\n  data: { texte: y }\n', /id déjà utilisé/)
  })

  it('utile qui cite une sortie inconnue', () => {
    assertRejected('- id: a\n  utile: { before: alarmPanel.ouvert }\n  data: { texte: x }\n', /alarmPanel\.ouvert/)
  })
})

// ---------------------------------------------------------------------------
// La session : écrire le journal, envoyer un indice
// ---------------------------------------------------------------------------

describe('journal de la session', () => {
  function setup() {
    const { outputs, calls } = fakeOutputs()
    const repo = new MemorySessionRepo()
    const game = new SessionManager({ games: demoGames(), repo, outputs, log: silentLog, now: () => new Date(2026, 10, 9, 14, 32) })
    game.create('Les Requins', 'demo')
    game.start()
    return { game, calls, repo }
  }
  const master = { kind: 'player' as const, role: 'master', deviceId: 't' }

  it('une sortie avec journal: écrit une entrée pour les joueurs, {heure} remplacée', () => {
    const { game } = setup()
    game.dispatch({ node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234', from: master })
    const annonce = game.journal().find((e) => e.type === 'scenario')
    assert.deepEqual(annonce?.data, { texte: 'Alarme désactivée à 14h32. Vous pouvez fouiller les bureaux.' })
    assert.equal(annonce?.notifier, true)
  })

  it('chaque tablette ne voit que ce qui lui est adressé ; jamais les signaux', () => {
    const { game } = setup()
    game.dispatch({ node: 'alarmPanel', input: 'submit', payload: 'mauvais', from: master })
    game.dispatch({ node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234', from: master })
    game.sendHint({ type: 'message', data: { texte: 'Pour ops-2 seulement' }, pour: { tablette: 'ops-2' } }, ['ops-1', 'ops-2'])

    // Le MJ voit tout : statut, signaux, l'annonce, le message, et la trace de l'envoi.
    assert.deepEqual(
      game.journal().map((e) => e.type),
      ['session', 'session', 'signal', 'signal', 'scenario', 'message', 'mj'],
    )
    const textes = (role: string, tablette: string) => game.journalFor(role, tablette).map((e) => (e.data as { texte: string }).texte)
    assert.deepEqual(textes('ops', 'ops-1'), ['Alarme désactivée à 14h32. Vous pouvez fouiller les bureaux.'])
    assert.deepEqual(textes('ops', 'ops-2'), ['Alarme désactivée à 14h32. Vous pouvez fouiller les bureaux.', 'Pour ops-2 seulement'])
    // La vue d'une tablette ne contient pas les destinataires.
    assert.equal('pour' in game.journalFor('ops', 'ops-2')[0]!, false)
  })

  it('le code de l’alarme n’apparaît dans aucune entrée qu’un joueur peut voir', () => {
    const { game } = setup()
    game.dispatch({ node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234', from: master })
    for (const role of ['master', 'ops']) assert.doesNotMatch(JSON.stringify(game.journalFor(role, `${role}-1`)), /SuperSecure1234/)
  })

  it('indice préparé : valeurs du fichier, modifiables par le MJ ; tracé côté MJ', () => {
    const { game, calls } = setup()
    const entry = game.sendHint({ indice: 'alarme-1', data: { texte: 'Cherchez SuperSecure.' }, pour: { tous: true } }, [])
    assert.equal(entry.type, 'indice')
    assert.deepEqual(entry.data, { titre: 'Une marque, un boîtier…', texte: 'Cherchez SuperSecure.' })
    assert.deepEqual(entry.pour, { tous: true })
    assert.equal(entry.notifier, true)
    const trace = calls.journal.at(-1)!
    assert.equal(trace.type, 'mj')
    assert.equal(trace.pour, undefined)
    assert.deepEqual(trace.data, { texte: 'indice alarme-1 → tous' })
  })

  it('un indice ne touche pas au déroulé', () => {
    const { game } = setup()
    const avant = JSON.stringify(game.dashboard()!.fired)
    game.sendHint({ indice: 'alarme-1' }, [])
    assert.equal(JSON.stringify(game.dashboard()!.fired), avant)
  })

  it('refus lisibles : indice, contenu, rôle ou tablette inconnus, partie terminée', () => {
    const { game } = setup()
    const refus = (request: Parameters<SessionManager['sendHint']>[0], pattern: RegExp) =>
      assert.throws(() => game.sendHint(request, ['ops-1']), (err: Error) => err instanceof GameError && pattern.test(err.message))
    refus({ indice: 'nope' }, /Indice inconnu « nope »/)
    refus({ type: 'indice', data: { titre: 'x' } }, /Contenu invalide : texte/)
    refus({ type: 'message', data: { texte: 'x', html: '<b>' } }, /Contenu invalide/)
    refus({ type: 'message' }, /Choisissez/)
    refus({ indice: 'alarme-1', pour: { roles: ['hacker'] } }, /Rôle inconnu « hacker »/)
    refus({ indice: 'alarme-1', pour: { tablette: 'ops-9' } }, /Tablette inconnue « ops-9 »/)
    refus({ indice: 'alarme-1', pour: { tous: false } }, /Destinataires invalides/)
    game.end()
    refus({ indice: 'alarme-1' }, /Aucune partie ouverte/)
  })

  it('tableau de bord : les indices, mis en avant tant qu’ils sont utiles', () => {
    const { game } = setup()
    const utile = (id: string) => game.dashboard()!.indices.find((i) => i.id === id)?.utile
    assert.equal(utile('alarme-1'), true)
    assert.equal(utile('commanditaire-plans'), false) // after maelSession.solved
    game.dispatch({ node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234', from: master })
    assert.equal(utile('alarme-1'), false)
    game.dispatch({ node: 'maelSession', input: 'submit', payload: 'morinm:Carbona2024', from: master })
    assert.equal(utile('commanditaire-plans'), true)
  })

  it('le journal survit à un redémarrage du serveur (même dépôt)', () => {
    const { game, repo } = setup()
    game.sendHint({ indice: 'alarme-1' }, [])
    const restarted = new SessionManager({ games: demoGames(), repo, outputs: fakeOutputs().outputs, log: silentLog })
    assert.equal(restarted.journalFor('ops', 'ops-1').length, 1)
  })
})

// ---------------------------------------------------------------------------
// De bout en bout, sur un vrai serveur Socket.IO
// ---------------------------------------------------------------------------

describe('journal sur les tablettes et dans le back-office', () => {
  let httpServer: HttpServer
  let io: Server
  let url: string
  let session: SessionManager
  const clients: Socket[] = []

  beforeEach(async () => {
    httpServer = createServer()
    io = new Server(httpServer)
    let connections: Connections | undefined
    let backoffice: Backoffice | undefined
    session = new SessionManager({
      games: demoGames(),
      repo: new MemorySessionRepo(),
      outputs: {
        sessionChanged: () => connections?.sessionChanged(),
        pushViews: () => connections?.pushViews(),
        readsChanged() {},
        journal: (entry) => {
          connections?.journal(entry)
          backoffice?.journal(entry)
        },
        cue() {},
      },
      log: silentLog,
      newCode: () => 'ABCD',
    })
    connections = attachConnections(io, { session, log: silentLog })
    backoffice = attachBackoffice(io.of('/backoffice'), {
      account: createGmAccount('secret-mj'),
      session,
      roles: () => connections!.places(),
      tablettes: () => connections!.tablettes(),
      log: silentLog,
    })
    await new Promise<void>((resolve) => httpServer.listen(0, resolve))
    url = `http://localhost:${(httpServer.address() as AddressInfo).port}`
    session.create('Test', 'demo')
    session.start()
  })

  afterEach(async () => {
    for (const client of clients.splice(0)) client.disconnect()
    await new Promise<void>((resolve) => io.close(() => resolve()))
  })

  type Tablette = { socket: Socket; welcome: Welcome; journal: JournalVue[]; added: JournalVue[] }

  /** Une tablette connectée : son journal complet (« journal ») et ce qui arrive ensuite (« journal:add »). */
  function tablet(auth: object): Promise<Tablette> {
    const socket = connect(url, { auth, reconnection: false, forceNew: true })
    clients.push(socket)
    const added: JournalVue[] = []
    socket.on('journal:add', (e: JournalVue) => added.push(e))
    return new Promise((resolve, reject) => {
      let welcome: Welcome
      socket.on('welcome', (w: Welcome) => (welcome = w))
      socket.on('journal', (journal: JournalVue[]) => resolve({ socket, welcome, journal, added }))
      socket.on('connect_error', reject)
    })
  }

  function mj(): Promise<{ socket: Socket; journal: JournalEntry[]; added: JournalEntry[]; etat: () => BackofficeState }> {
    const socket = connect(`${url}/backoffice`, { auth: { identifiant: 'mj', motDePasse: 'secret-mj' }, reconnection: false, forceNew: true })
    clients.push(socket)
    const added: JournalEntry[] = []
    let etat: BackofficeState
    socket.on('bo:journal:add', (e: JournalEntry) => added.push(e))
    socket.on('bo:etat', (e: BackofficeState) => (etat = e))
    return new Promise((resolve) => socket.on('bo:journal', (journal: JournalEntry[]) => resolve({ socket, journal, added, etat: () => etat })))
  }

  const send = (socket: Socket, event: string, payload?: unknown) =>
    new Promise<CommandResult>((resolve) => socket.emit(event, payload, resolve))
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const textes = (entries: JournalVue[]) => entries.map((e) => (e.data as { texte: string }).texte)

  it('le master coupe l’alarme : master et ops reçoivent l’annonce, pas le signal', async () => {
    const master = await tablet({ code: 'ABCD', password: 'master123' })
    const ops = await tablet({ code: 'ABCD', password: 'ops123' })
    const gm = await mj()
    assert.deepEqual(master.journal, [])

    await send(master.socket, 'cmd', { node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234' })
    await wait(50)
    for (const t of [master, ops]) {
      assert.equal(t.added.length, 1)
      assert.equal(t.added[0]!.type, 'scenario')
      assert.match(textes(t.added)[0]!, /^Alarme désactivée/)
    }
    // Le MJ reçoit tout : le signal (avec la trace), puis l'annonce.
    assert.deepEqual(gm.added.map((e) => e.type), ['signal', 'scenario'])
  })

  it('une tablette qui revient avec son jeton retrouve tout son journal', async () => {
    const ops = await tablet({ code: 'ABCD', password: 'ops123' })
    session.sendHint({ indice: 'alarme-1' }, [])
    await wait(30)
    ops.socket.disconnect()
    const again = await tablet({ token: ops.welcome.token })
    assert.equal(again.welcome.tablette, ops.welcome.tablette)
    assert.deepEqual(textes(again.journal), ["Les codes d'usine sont souvent publiés dans les guides de mise en service."])
  })

  it('bo:indice : à une seule tablette, par son identifiant', async () => {
    const ops1 = await tablet({ code: 'ABCD', password: 'ops123' })
    const ops2 = await tablet({ code: 'ABCD', password: 'ops123' })
    const master = await tablet({ code: 'ABCD', password: 'master123' })
    const gm = await mj()
    assert.deepEqual(
      gm.etat().tablettes.map((t) => t.id),
      ['ops-1', 'ops-2', 'master-1'],
    )

    const reply = await send(gm.socket, 'bo:indice', { type: 'message', data: { de: 'Le commanditaire', texte: 'Plus que 10 minutes.' }, pour: { tablette: ops2.welcome.tablette } })
    assert.deepEqual(reply, { ok: true, message: 'message envoyé à 1 tablette(s) connectée(s)' })
    await wait(50)
    assert.deepEqual(textes(ops2.added), ['Plus que 10 minutes.'])
    assert.deepEqual(ops1.added, [])
    assert.deepEqual(master.added, [])
    assert.deepEqual(gm.added.map((e) => e.type), ['message', 'mj'])
  })

  it('bo:indice : un indice préparé, à un rôle ; refus lisible si inconnu', async () => {
    await tablet({ code: 'ABCD', password: 'ops123' })
    await tablet({ code: 'ABCD', password: 'ops123' })
    await tablet({ code: 'ABCD', password: 'master123' })
    const gm = await mj()
    assert.deepEqual(await send(gm.socket, 'bo:indice', { indice: 'alarme-2', pour: { roles: ['ops'] } }), {
      ok: true,
      message: 'indice alarme-2 envoyé à 2 tablette(s) connectée(s)',
    })
    assert.deepEqual(await send(gm.socket, 'bo:indice', { indice: 'alarme-9' }), { ok: false, message: 'Indice inconnu « alarme-9 »' })
    assert.deepEqual(await send(gm.socket, 'bo:indice', { indice: 'alarme-1', html: true }), { ok: false, message: 'Demande d’indice mal formée' })
  })

  it('une tablette joueur ne peut pas envoyer d’indice', async () => {
    const ops = await tablet({ code: 'ABCD', password: 'ops123' })
    const other = await tablet({ code: 'ABCD', password: 'ops123' })
    ops.socket.emit('bo:indice', { type: 'message', data: { texte: 'Piraté !' }, pour: { tous: true } })
    await wait(80)
    assert.deepEqual(other.added, [])
    assert.equal(session.journal().some((e) => e.type === 'message'), false)
  })
})
