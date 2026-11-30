import assert from 'node:assert/strict'
import { join } from 'node:path'
import { beforeEach, describe, it } from 'vitest'
import { loadConfig, loadPages } from '../src/modules/scenario-loader/index.js'
import { createEngine } from '../src/modules/timeline/index.js'
import { registry } from '../src/modules/timeline/index.js'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { demoScenario } from '../src/scenarios/demo.js'
import { GameError, SessionManager } from '../src/modules/session/index.js'
import { makeSessionId } from '../src/modules/session/index.js'
import { fakeOutputs, gm, master, ops, silentLog } from './helpers.js'

const engine = createEngine(demoScenario, registry)
const fixedNow = () => new Date(2026, 10, 9, 14, 30)

function setup() {
  const repo = new MemorySessionRepo()
  const { outputs, calls } = fakeOutputs()
  const game = new SessionManager({ engine, repo, outputs, log: silentLog, now: fixedNow })
  const play = (from: typeof master, nodeId: string, input: string, payload?: unknown) =>
    game.dispatch({ node: nodeId, input, payload, from })
  const visible = (role: 'master' | 'ops' | 'gm') => game.viewFor(role).nodes.map((e) => e.id)
  return { repo, calls, game, play, visible }
}

describe('id de session', () => {
  it('date + heure + nom d’équipe', () => {
    assert.equal(makeSessionId(fixedNow(), "Les Élèves d'Été !"), '2026-11-09_14h30_les-eleves-d-ete')
  })
})

describe('cycle de vie', () => {
  let t: ReturnType<typeof setup>
  beforeEach(() => {
    t = setup()
  })

  it('refuse les actions tant que la partie n’a pas démarré', () => {
    t.game.create('Les Requins')
    assert.equal(t.play(master, 'alarmPanel', 'submit', 'SuperSecure1234').ok, false)
    assert.deepEqual(t.visible('master'), [])
  })

  it('une seule partie ouverte à la fois', () => {
    t.game.create('A')
    assert.throws(() => t.game.create('B'), GameError)
    t.game.end()
    assert.doesNotThrow(() => t.game.create('B'))
  })

  it('en pause, seuls les joueurs sont bloqués', () => {
    t.game.create('A')
    t.game.start()
    t.game.pause()
    assert.deepEqual(t.play(master, 'alarmPanel', 'submit', 'x'), { ok: false, message: 'Partie en pause' })
    assert.equal(t.play(gm, 'shell', 'enable').ok, true)
  })

  it('reprend la session active au redémarrage', () => {
    t.game.create('A')
    t.game.start()
    t.play(master, 'alarmPanel', 'submit', 'SuperSecure1234')

    const restarted = new SessionManager({ engine, repo: t.repo, outputs: fakeOutputs().outputs, log: silentLog, now: fixedNow })
    assert.equal(restarted.info?.id, '2026-11-09_14h30_a')
    assert.ok(restarted.viewFor('master').nodes.some((e) => e.id === 'maelSession'))
  })
})

describe('scénario de démo, de bout en bout', () => {
  it('alarme → session de Maël → (root + plans) → exfiltration', () => {
    const { game, play, visible, calls, repo } = setup()
    game.create('Les Requins')
    game.start()

    assert.deepEqual(visible('master'), ['browser', 'cracker', 'mailDavid', 'alarmPanel'])
    assert.deepEqual(visible('ops'), ['browser', 'cracker'])

    // L'opé n'a pas le champ à l'écran ; une commande forgée est quand même refusée.
    assert.equal(play(ops, 'alarmPanel', 'submit', 'SuperSecure1234').ok, false)
    assert.equal(play(master, 'alarmPanel', 'submit', 'mauvais').ok, false)
    assert.equal(play(master, 'alarmPanel', 'submit', 'supersecure1234').ok, true)

    assert.deepEqual(calls.cue, ['alarm-off'])
    assert.equal(calls.notify.length, 1)
    assert.ok(visible('master').includes('maelSession'))

    play(master, 'maelSession', 'submit', 'morinm:Carbona2024')
    assert.ok(visible('master').includes('shell'))

    // Énigmes parallèles : une seule ne suffit pas.
    play(master, 'rootPassword', 'submit', 'gtfobins')
    assert.ok(!visible('master').includes('exfil'))
    play(master, 'plansPath', 'submit', '/srv/aero/plans.zip')
    assert.ok(visible('master').includes('exfil'))

    // Les opé n'ont jamais vu les outils offensifs.
    assert.deepEqual(visible('ops'), ['browser', 'cracker'])

    // Tout est journalisé sous l'id de session.
    assert.ok((repo.journal.get('2026-11-09_14h30_les-requins')?.length ?? 0) > 10)
  })
})

describe('pages et sorties déclenchées', () => {
  it('une page change quand le master envoie le mail, et les sorties sont prévenues', () => {
    const dir = join(import.meta.dirname, '../../scenarios/demo')
    const pages = loadPages(dir, loadConfig(dir))
    const { outputs, calls } = fakeOutputs()
    const game = new SessionManager({ engine, repo: new MemorySessionRepo(), outputs, log: silentLog, now: fixedNow, pages })
    game.create('A')
    game.start()

    const ids = () => (game.page('ops', 'linkedin.com/in/david-ecnasiol')!.data as { activite: { id: string }[] }).activite.map((p) => p.id)
    assert.ok(!ids().includes('anciens-salaries'))

    const avant = calls.pagesChanged
    game.dispatch({ node: 'mailDavid', input: 'send', from: master })
    assert.ok(ids().includes('anciens-salaries'))
    assert.ok(calls.pagesChanged > avant)
  })
})
