/**
 * Étape 8 : le temps. Timer (compte à rebours) et Delay (retard), sur l'heure
 * de jeu : elle s'arrête pendant la pause et survit à un redémarrage.
 * Horloge simulée (vi.useFakeTimers) : aucun test n'attend réellement.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it, vi } from 'vitest'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { createGameLoader, SessionManager } from '../src/modules/session/index.js'
import { createEngine, Delay, node, parseDuree, registry, Timer, type Actor, type ViewClock } from '../src/modules/timeline/index.js'
import { fakeOutputs, silentLog } from './helpers.js'

const MIN = 60_000
const master: Actor = { kind: 'player', role: 'master', deviceId: 't' }
const timer: Actor = { kind: 'timer' }

describe('durées écrites dans scenario.yaml', () => {
  it('secondes, minutes, heures, et leurs mélanges', () => {
    assert.equal(parseDuree('90'), 90_000)
    assert.equal(parseDuree('90s'), 90_000)
    assert.equal(parseDuree('15min'), 15 * MIN)
    assert.equal(parseDuree('15m'), 15 * MIN)
    assert.equal(parseDuree('1h'), 60 * MIN)
    assert.equal(parseDuree('1h30'), 90 * MIN)
    assert.equal(parseDuree('1h30min'), 90 * MIN)
    assert.equal(parseDuree('2min30s'), 150_000)
    assert.equal(parseDuree(' 2m 30s '), 150_000)
  })

  it('le reste est refusé', () => {
    for (const texte of ['', 'bientôt', '15 minutes', '1,5h', 'h']) assert.equal(parseDuree(texte), null, texte)
  })
})

describe('Timer et Delay dans le moteur (pur)', () => {
  const engine = createEngine(
    {
      id: 't',
      title: 'Temps',
      nodes: {
        ronde: node(Timer, { config: { duree: 15 * 60, titre: 'Ronde' } /* secondes */, allow: ['master'], visible: [{ roles: ['master'], after: [], before: [] }] }),
        sirene: node(Delay, { config: { duree: 30 } }),
      },
      links: [
        ['ronde.elapsed', 'sirene.in'],
      ],
    },
    registry,
  )

  it('start demande un réveil à l’heure de jeu de l’action ; le réveil déclenche elapsed', () => {
    let state = engine.init()
    state = engine.run(state, { node: 'ronde', input: 'start', from: master, at: 1000 }).state
    assert.deepEqual(state.wakeups, [{ node: 'ronde', input: 'elapse', at: 1000 + 15 * MIN }])

    const r = engine.run(state, { node: 'ronde', input: 'elapse', from: timer, at: 1000 + 15 * MIN })
    assert.ok(r.state.fired.includes('ronde.elapsed'))
    // Le réveil est consommé ; le Delay branché derrière en demande un à son tour.
    assert.deepEqual(r.state.wakeups, [{ node: 'sirene', input: 'elapse', at: 1000 + 15 * MIN + 30_000 }])
  })

  it('un joueur ne peut jamais réveiller un nœud, même s’il est dans allow', () => {
    let state = engine.init()
    state = engine.run(state, { node: 'ronde', input: 'start', from: master }).state
    const r = engine.run(state, { node: 'ronde', input: 'elapse', from: master })
    assert.deepEqual(r.result, { ok: false, message: 'Action non autorisée' })
  })

  it('start pendant qu’il tourne ne le relance pas ; stop annule le réveil ; un réveil annulé ne fait rien', () => {
    let state = engine.init()
    state = engine.run(state, { node: 'ronde', input: 'start', from: master, at: 0 }).state
    state = engine.run(state, { node: 'ronde', input: 'start', from: master, at: 5 * MIN }).state
    assert.equal(state.wakeups[0]!.at, 15 * MIN)
    state = engine.run(state, { node: 'ronde', input: 'stop', from: master, at: 6 * MIN }).state
    assert.deepEqual(state.wakeups, [])
    const r = engine.run(state, { node: 'ronde', input: 'elapse', from: timer, at: 15 * MIN })
    assert.deepEqual(r.result, { ok: false, message: 'Réveil annulé' })
    assert.equal(r.state, state)
  })

  it('la vue d’un Timer : l’heure de fin (serveur) si la partie tourne, le temps restant figé en pause', () => {
    let state = engine.init()
    // Partie lancée à l'heure serveur 1 000 000, pas de pause : heure de jeu g ↔ 1 000 000 + g.
    const enCours = (now: number): ViewClock => ({ now, toServerTime: (g) => 1_000_000 + g })
    const enPause = (now: number): ViewClock => ({ now, toServerTime: () => null })
    const vue = (clock: ViewClock) => engine.view(state, () => true, clock).find((n) => n.id === 'ronde')?.data
    assert.deepEqual(vue(enCours(0)), { titre: 'Ronde', etat: 'arrete', restantMs: 15 * MIN })
    state = engine.run(state, { node: 'ronde', input: 'start', from: master, at: MIN }).state
    // La même vue quel que soit le moment du calcul : rien n'est renvoyé aux tablettes pour rien.
    assert.deepEqual(vue(enCours(2 * MIN)), { titre: 'Ronde', etat: 'en-cours', finMs: 1_000_000 + 16 * MIN })
    assert.deepEqual(vue(enCours(9 * MIN)), vue(enCours(2 * MIN)))
    assert.deepEqual(vue(enPause(5 * MIN)), { titre: 'Ronde', etat: 'en-pause', restantMs: 11 * MIN })
  })

  it('Delay transmet la valeur reçue ; cancel annule ; un 2e in pendant l’attente est ignoré', () => {
    let state = engine.init()
    state = engine.run(state, { node: 'sirene', input: 'in', payload: 'A', from: { kind: 'gm' }, at: 0 }).state
    state = engine.run(state, { node: 'sirene', input: 'in', payload: 'B', from: { kind: 'gm' }, at: 10_000 }).state
    assert.deepEqual(state.wakeups, [{ node: 'sirene', input: 'elapse', at: 30_000 }])
    const r = engine.run(state, { node: 'sirene', input: 'elapse', from: timer, at: 30_000 })
    assert.ok(r.trace.some((t) => t.kind === 'output' && t.output === 'out'))
    assert.deepEqual(r.state.nodes.sirene!.data, { enAttente: false })

    state = engine.run(engine.init(), { node: 'sirene', input: 'in', from: { kind: 'gm' } }).state
    state = engine.run(state, { node: 'sirene', input: 'cancel', from: { kind: 'gm' } }).state
    assert.deepEqual(state.wakeups, [])
  })
})

// ---------------------------------------------------------------------------
// Dans une vraie session, horloge simulée
// ---------------------------------------------------------------------------

const CONFIG = `
roles:
  master: { mot_de_passe: m, ecran: bureau, joueurs: { min: 1, max: 1 } }
  ops: { mot_de_passe: o, ecran: bureau, joueurs: { min: 0, max: 2 } }
`
const DEROULE = `
title: Temps
nodes:
  alarme:
    type: PasswordLock
    config: { label: Code, answer: secret }
    allow: [master]
    visible: { roles: [master] }
  ronde:
    type: Timer
    config: { duree: 15min, titre: Ronde de l'agent }
    visible: { roles: [master, ops] }
    journal:
      elapsed: { texte: "L'agent de sécurité arrive !", pour: { tous: true }, notifier: true }
  renfort:
    type: Delay
    config: { duree: 2min }
links:
  - [alarme.solved, ronde.start]
  - [ronde.elapsed, renfort.in]
`

describe('le temps dans une session', () => {
  let root: string
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 10, 9, 14, 0) })
    root = mkdtempSync(join(tmpdir(), 'escape-temps-'))
    mkdirSync(join(root, 's/pages'), { recursive: true })
    writeFileSync(join(root, 's/config.yaml'), CONFIG)
    writeFileSync(join(root, 's/scenario.yaml'), DEROULE)
  })
  afterEach(() => {
    vi.useRealTimers()
    rmSync(root, { recursive: true, force: true })
  })

  function setup(repo = new MemorySessionRepo()) {
    const { outputs, calls } = fakeOutputs()
    const game = new SessionManager({ games: createGameLoader(root), repo, outputs, log: silentLog })
    return { game, calls, repo }
  }
  const fired = (game: SessionManager) => game.dashboard()!.fired
  const resolve = (game: SessionManager) => game.dispatch({ node: 'alarme', input: 'submit', payload: 'secret', from: master })

  it('le compte à rebours déclenche sa sortie au bon moment, sans action de personne', () => {
    const { game, calls } = setup()
    game.create('A', 's')
    game.start()
    vi.advanceTimersByTime(MIN)
    resolve(game)
    assert.deepEqual(game.dashboard()!.minuteurs, [{ noeud: 'ronde', entree: 'elapse', restantMs: 15 * MIN }])

    vi.advanceTimersByTime(15 * MIN - 1)
    assert.ok(!fired(game).includes('ronde.elapsed'))
    const vues = calls.pushViews
    vi.advanceTimersByTime(1)
    assert.ok(fired(game).includes('ronde.elapsed'))
    // Les vues sont poussées et l'annonce part dans le journal des joueurs.
    assert.ok(calls.pushViews > vues)
    assert.ok(calls.journal.some((e) => e.type === 'scenario' && (e.data as { texte: string }).texte === "L'agent de sécurité arrive !"))
    // Tracé comme venant du temps.
    const signal = calls.journal.filter((e) => e.type === 'signal').at(-1)!
    assert.equal((signal.data as { de: string }).de, 'timer')

    vi.advanceTimersByTime(2 * MIN)
    assert.ok(fired(game).includes('renfort.out'))
  })

  it('la pause suspend le compte à rebours ; la reprise le continue là où il en était', () => {
    const { game } = setup()
    game.create('A', 's')
    game.start()
    resolve(game)
    vi.advanceTimersByTime(10 * MIN)
    game.pause()
    vi.advanceTimersByTime(60 * MIN) // longue pause
    assert.ok(!fired(game).includes('ronde.elapsed'))
    assert.equal(game.dashboard()!.minuteurs[0]!.restantMs, 5 * MIN)

    game.resume()
    vi.advanceTimersByTime(5 * MIN - 1)
    assert.ok(!fired(game).includes('ronde.elapsed'))
    vi.advanceTimersByTime(1)
    assert.ok(fired(game).includes('ronde.elapsed'))
  })

  it('la tablette voit le temps restant (pauses exclues), et sa vue ne bouge pas toute seule', () => {
    const { game } = setup()
    game.create('A', 's')
    game.start()
    resolve(game)
    vi.advanceTimersByTime(4 * MIN)
    game.pause()
    vi.advanceTimersByTime(30 * MIN)
    const ronde = () => game.viewFor('ops').nodes.find((n) => n.id === 'ronde')?.data
    assert.deepEqual(ronde(), { titre: "Ronde de l'agent", etat: 'en-pause', restantMs: 11 * MIN })
    // Reprise : la fin, en heure du serveur, est maintenant + 11 min.
    game.resume()
    assert.deepEqual(ronde(), { titre: "Ronde de l'agent", etat: 'en-cours', finMs: Date.now() + 11 * MIN })
    vi.advanceTimersByTime(MIN)
    assert.deepEqual(ronde(), { titre: "Ronde de l'agent", etat: 'en-cours', finMs: Date.now() + 10 * MIN })
  })

  it('le temps de jeu ne compte ni l’attente avant le lancement, ni les pauses', () => {
    const { game } = setup()
    game.create('A', 's')
    vi.advanceTimersByTime(20 * MIN) // salle d'attente
    game.start()
    vi.advanceTimersByTime(3 * MIN)
    game.pause()
    vi.advanceTimersByTime(7 * MIN)
    game.resume()
    vi.advanceTimersByTime(1 * MIN)
    assert.equal(game.gameTime(), 4 * MIN)
  })

  it('après un redémarrage du serveur, les réveils sont réarmés', () => {
    const { game, repo } = setup()
    game.create('A', 's')
    game.start()
    resolve(game)
    vi.advanceTimersByTime(5 * MIN)

    // Le serveur redémarre : l'ancienne session est abandonnée (ses minuteurs avec).
    // (clearAllTimers remet aussi l'horloge simulée à zéro : on la remet à l'heure.)
    const maintenant = Date.now()
    vi.clearAllTimers()
    vi.setSystemTime(maintenant)
    const { game: restarted } = setup(repo)
    vi.advanceTimersByTime(10 * MIN - 1)
    assert.ok(!fired(restarted).includes('ronde.elapsed'))
    vi.advanceTimersByTime(1)
    assert.ok(fired(restarted).includes('ronde.elapsed'))
  })

  it('le MJ peut faire sonner un compte à rebours tout de suite (bo:force)', () => {
    const { game } = setup()
    game.create('A', 's')
    game.start()
    resolve(game)
    assert.equal(game.force({ node: 'ronde', input: 'elapse' }).ok, true)
    assert.ok(fired(game).includes('ronde.elapsed'))
    // Le vrai minuteur, déjà consommé, ne déclenche rien de plus.
    vi.advanceTimersByTime(20 * MIN)
    assert.equal(game.dashboard()!.minuteurs.length, 0)
  })

  it('fin de partie : plus aucun minuteur', () => {
    const { game, calls } = setup()
    game.create('A', 's')
    game.start()
    resolve(game)
    game.end()
    const avant = calls.journal.length
    vi.advanceTimersByTime(60 * MIN)
    assert.equal(calls.journal.length, avant)
  })

  it('une durée invalide rend le scénario invalide, en nommant le nœud', () => {
    writeFileSync(join(root, 's/scenario.yaml'), DEROULE.replace('duree: 15min', 'duree: bientôt'))
    const games = createGameLoader(root)
    assert.throws(() => games.load('s'), /ronde\.config\.duree : durée invalide « bientôt »/)
  })
})
