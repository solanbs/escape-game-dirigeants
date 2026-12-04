/**
 * Étape 11 : la sauvegarde SQLite. Un redémarrage du serveur en pleine partie ne
 * perd rien : session, état, journal, comptes à rebours, jetons des tablettes.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Server } from 'socket.io'
import { io as connect, type Socket } from 'socket.io-client'
import { afterEach, beforeEach, describe, it } from 'vitest'
import type { JournalEntry, JournalVue, ViewState, Welcome } from '@escape/shared'
import { attachConnections, type Connections } from '../src/modules/connections/index.js'
import { MemorySessionRepo, SqliteSessionRepo } from '../src/modules/persistence/index.js'
import { SessionManager, type Session, type SessionRepo } from '../src/modules/session/index.js'
import { demoGames, fakeOutputs, silentLog } from './helpers.js'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'escape-sqlite-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const session = (id: string, status: Session['status']): Session => ({
  id,
  teamName: 'A',
  status,
  code: 'ABCD',
  scenarioId: 'demo',
  scenarioTitle: 'Démo',
  createdAt: 1,
  startedAt: null,
  endedAt: null,
  state: { nodes: { n: { enabled: true, data: { x: 1 } } }, fired: ['n.out'], wakeups: [{ node: 'n', input: 'elapse', at: 5 }] },
  clock: { ecouleMs: 10, depuis: 20 },
})
const entry = (id: string): JournalEntry => ({ id, at: 1, type: 'scenario', data: { texte: id }, pour: { tous: true }, notifier: false })

// Le même contrat pour les deux dépôts : la mémoire (tests, démo) et SQLite (le serveur).
describe.each([
  ['mémoire', () => new MemorySessionRepo()],
  ['SQLite', () => new SqliteSessionRepo(join(dir, 'a.sqlite'))],
] as [string, () => SessionRepo][])('dépôt des sessions : %s', (_nom, make) => {
  it('save, puis loadActive renvoie la dernière partie non terminée, à l’identique', () => {
    const repo = make()
    assert.equal(repo.loadActive(), null)
    repo.save(session('s1', 'running'))
    assert.deepEqual(repo.loadActive(), session('s1', 'running'))
    repo.save(session('s1', 'ended'))
    assert.equal(repo.loadActive(), null)
    repo.save(session('s2', 'lobby'))
    assert.equal(repo.loadActive()?.id, 's2')
  })

  it('le journal, dans l’ordre, par partie', () => {
    const repo = make()
    repo.appendJournal('s1', entry('j-1'))
    repo.appendJournal('s2', entry('autre'))
    repo.appendJournal('s1', entry('j-2'))
    assert.deepEqual(repo.journal('s1'), [entry('j-1'), entry('j-2')])
    assert.deepEqual(repo.journal('inconnue'), [])
  })

  it('les tablettes, dans l’ordre d’arrivée, par partie', () => {
    const repo = make()
    repo.addTablet('s1', { token: 't1', role: 'ops', id: 'ops-1' })
    repo.addTablet('s1', { token: 't2', role: 'master', id: 'master-1' })
    repo.addTablet('s2', { token: 't3', role: 'ops', id: 'ops-1' })
    assert.deepEqual(repo.tablets('s1'), [
      { token: 't1', role: 'ops', id: 'ops-1' },
      { token: 't2', role: 'master', id: 'master-1' },
    ])
  })
})

describe('SQLite : le fichier survit au processus', () => {
  it('un second dépôt sur le même fichier retrouve tout', () => {
    const file = join(dir, 'b.sqlite')
    const first = new SqliteSessionRepo(file)
    first.save(session('s1', 'paused'))
    first.appendJournal('s1', entry('j-1'))
    first.addTablet('s1', { token: 't1', role: 'ops', id: 'ops-1' })
    first.close()

    const second = new SqliteSessionRepo(file)
    assert.deepEqual(second.loadActive(), session('s1', 'paused'))
    assert.deepEqual(second.journal('s1'), [entry('j-1')])
    assert.deepEqual(second.tablets('s1'), [{ token: 't1', role: 'ops', id: 'ops-1' }])
    second.close()
  })
})

// ---------------------------------------------------------------------------
// Le vrai test : le serveur redémarre en pleine partie
// ---------------------------------------------------------------------------

describe('redémarrage du serveur en pleine partie', () => {
  /** Un « serveur » complet : session + connexions, sur le fichier SQLite donné. */
  /** L'horloge de la session, avancée à la main (les vrais minuteurs de Socket.IO restent réels). */
  let maintenant = new Date(2026, 10, 9, 14, 0).getTime()

  async function serveur(file: string) {
    const httpServer = createServer()
    const io = new Server(httpServer)
    const repo = new SqliteSessionRepo(file)
    let connections: Connections | undefined
    const game = new SessionManager({
      games: demoGames(),
      repo,
      outputs: {
        ...fakeOutputs().outputs,
        sessionChanged: () => connections?.sessionChanged(),
        pushViews: () => connections?.pushViews(),
        journal: (e) => connections?.journal(e),
      },
      log: silentLog,
      newCode: () => 'ABCD',
      now: () => new Date(maintenant),
    })
    connections = attachConnections(io, { session: game, log: silentLog })
    await new Promise<void>((resolve) => httpServer.listen(0, resolve))
    const url = `http://localhost:${(httpServer.address() as AddressInfo).port}`
    const clients: Socket[] = []
    return {
      game,
      /** Une tablette : son welcome, sa dernière vue, son journal. */
      async tablet(auth: object) {
        const socket = connect(url, { auth, reconnection: false, forceNew: true })
        clients.push(socket)
        let view: ViewState | undefined
        socket.on('view', (v: ViewState) => (view = v))
        const [welcome, journal] = await Promise.all([
          new Promise<Welcome>((resolve, reject) => {
            socket.on('welcome', resolve)
            socket.on('connect_error', reject)
          }),
          new Promise<JournalVue[]>((resolve) => socket.on('journal', resolve)),
        ])
        return { welcome, journal, view: () => view }
      },
      async stop() {
        for (const c of clients) c.disconnect()
        await new Promise<void>((resolve) => io.close(() => resolve()))
        repo.close()
      },
    }
  }

  it('partie, état, compte à rebours, journal et jetons reprennent', async () => {
    {
      const file = join(dir, 'partie.sqlite')
      const avant = await serveur(file)
      avant.game.create('Les Requins', 'demo')
      avant.game.start()
      const ops = await avant.tablet({ code: 'ABCD', password: 'ops123' })
      const master = await avant.tablet({ code: 'ABCD', password: 'master123' })
      avant.game.dispatch({ node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234', from: { kind: 'player', role: 'master', deviceId: 't' } })
      avant.game.sendHint({ indice: 'alarme-1', pour: { tablette: ops.welcome.tablette } }, [ops.welcome.tablette])
      maintenant += 5 * 60_000
      await avant.stop()

      // Le serveur redémarre (nouveau processus : nouveau dépôt sur le même fichier).
      const apres = await serveur(file)
      assert.equal(apres.game.info?.code, 'ABCD')
      assert.equal(apres.game.info?.status, 'running')
      assert.ok(apres.game.dashboard()!.fired.includes('alarmPanel.solved'))

      // Les tablettes reviennent avec leur jeton, sans mot de passe : même rôle, même identifiant.
      const ops2 = await apres.tablet({ token: ops.welcome.token })
      assert.equal(ops2.welcome.role, 'ops')
      assert.equal(ops2.welcome.tablette, ops.welcome.tablette)
      assert.equal((await apres.tablet({ token: master.welcome.token })).welcome.tablette, 'master-1')
      // Une nouvelle tablette ops reçoit le numéro suivant, pas un doublon.
      assert.equal((await apres.tablet({ code: 'ABCD', password: 'ops123' })).welcome.tablette, 'ops-2')

      // Son journal : l'annonce de l'alarme et l'indice qui lui était adressé.
      assert.deepEqual(ops2.journal.map((e) => e.type), ['scenario', 'indice'])

      // Le compte à rebours de la ronde (15 min, lancé par l'alarme) reprend là où il en était,
      // et la vue des tablettes le montre (son déclenchement après un redémarrage : temps.test.ts).
      assert.deepEqual(apres.game.dashboard()!.minuteurs, [{ noeud: 'rondeAgent', entree: 'elapse', restantMs: 10 * 60_000 }])
      assert.equal(apres.game.gameTime(), 5 * 60_000)
      await apres.stop()
    }
  })
})
