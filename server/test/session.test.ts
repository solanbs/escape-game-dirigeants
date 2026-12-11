import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'vitest'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { ScenarioError } from '../src/modules/scenario-loader/index.js'
import { CODE_ALPHABET, GameError, makeGameCode, makeSessionId, SessionManager } from '../src/modules/session/index.js'
import { demoGames, fakeOutputs, gamesWithBrokenScenario, gm, master, ops, silentLog } from './helpers.js'

const fixedNow = () => new Date(2026, 10, 9, 14, 30)

function setup() {
  const repo = new MemorySessionRepo()
  const { outputs, calls } = fakeOutputs()
  const game = new SessionManager({ games: demoGames(), repo, outputs, log: silentLog, now: fixedNow, newCode: () => 'K7QX' })
  const play = (from: typeof master, nodeId: string, input: string, payload?: unknown) =>
    game.dispatch({ node: nodeId, input, payload, from })
  const visible = (role: string) => game.viewFor(role).nodes.map((e) => e.id)
  return { repo, calls, game, play, visible }
}

describe('identifiants', () => {
  it('id de session : date + heure + nom d’équipe', () => {
    assert.equal(makeSessionId(fixedNow(), "Les Élèves d'Été !"), '2026-11-09_14h30_les-eleves-d-ete')
  })

  it('code de partie : 4 caractères, sans caractères ambigus', () => {
    for (let i = 0; i < 200; i++) {
      const code = makeGameCode()
      assert.match(code, /^[A-Z0-9]{4}$/)
      for (const c of code) assert.ok(CODE_ALPHABET.includes(c))
      assert.ok(!/[01OIL]/.test(code))
    }
  })
})

describe('ouverture d’une partie (le MJ charge un scénario)', () => {
  let t: ReturnType<typeof setup>
  beforeEach(() => {
    t = setup()
  })

  it('sans partie : pas de config, pas de page, aucune action', () => {
    assert.equal(t.game.isOpen, false)
    assert.equal(t.game.config, null)
    assert.equal(t.game.page('ops', 'linkedin.com/in/david-ecnasiol'), null)
    assert.deepEqual(t.play(master, 'mailDavid', 'send'), { ok: false, message: 'Aucune partie en cours' })
  })

  it('charger un scénario ouvre une partie en attente, avec un code et la config des rôles', () => {
    const info = t.game.create('Les Requins', 'demo')
    assert.equal(info.code, 'K7QX')
    assert.equal(info.status, 'lobby')
    assert.equal(info.scenarioId, 'demo')
    assert.deepEqual(Object.keys(t.game.config!.roles), ['master', 'ops'])
    assert.ok(t.calls.sessionChanged > 0)
  })

  it('le code peut être imposé (partie de démonstration)', () => {
    assert.equal(t.game.create('A', 'demo', { code: 'DEMO' }).code, 'DEMO')
  })

  it('un scénario inconnu est refusé avec un message clair', () => {
    assert.throws(() => t.game.create('A', 'nexiste-pas'), /scénario inconnu/)
    assert.throws(() => t.game.create('A', '../server'), /scénario inconnu/)
    assert.equal(t.game.isOpen, false)
  })

  it('le scénario Carbona (red team) se charge : 1 master, 4 ops', () => {
    t.game.create('A', 'scenario1_red_team')
    const roles = t.game.config!.roles
    assert.deepEqual(Object.keys(roles), ['master', 'ops'])
    assert.equal(roles.master!.joueurs.max, 1)
    assert.equal(roles.ops!.joueurs.max, 4)
    assert.ok(t.game.page('ops', 'linkedin.com/in/david-ecnasiol'))
  })
})

describe('scénario invalide', () => {
  let broken: ReturnType<typeof gamesWithBrokenScenario>
  let game: SessionManager
  beforeEach(() => {
    broken = gamesWithBrokenScenario()
    game = new SessionManager({ games: broken.games, repo: new MemorySessionRepo(), outputs: fakeOutputs().outputs, log: silentLog })
  })
  afterEach(() => broken.cleanup())

  it('est refusé au chargement, avec le fichier en cause', () => {
    assert.throws(() => game.create('A', 'casse'), (err) => err instanceof GameError && /config\.yaml/.test(err.message))
    assert.equal(game.isOpen, false)
  })

  it('apparaît dans la liste, invalide, avec ses erreurs', () => {
    const list = game.scenarios()
    assert.ok(list.find((s) => s.id === 'demo')?.valide)
    const casse = list.find((s) => s.id === 'casse')
    assert.equal(casse?.valide, false)
    assert.ok(casse!.erreurs.some((e) => e.includes('config.yaml')))
  })
})

describe('lancement', () => {
  it('un scénario devenu invalide depuis son chargement empêche le lancement', () => {
    const real = demoGames()
    let cassé = false
    const games = { list: real.list, assetsDir: real.assetsDir, load: (id: string) => {
      if (cassé) throw new ScenarioError(`${id}/config.yaml`, ['YAML invalide'])
      return real.load(id)
    } }
    const game = new SessionManager({ games, repo: new MemorySessionRepo(), outputs: fakeOutputs().outputs, log: silentLog })
    game.create('A', 'demo')
    cassé = true
    assert.throws(() => game.start(), /devenu invalide, partie non lancée/)
    assert.equal(game.info?.status, 'lobby')
  })
})

describe('cycle de vie', () => {
  let t: ReturnType<typeof setup>
  beforeEach(() => {
    t = setup()
  })

  it('refuse les actions tant que la partie n’a pas démarré', () => {
    t.game.create('Les Requins', 'demo')
    assert.equal(t.play(master, 'alarmPanel', 'submit', 'SuperSecure1234').ok, false)
    assert.deepEqual(t.visible('master'), [])
  })

  it('une seule partie ouverte à la fois', () => {
    t.game.create('A', 'demo')
    assert.throws(() => t.game.create('B', 'demo'), GameError)
    t.game.end()
    assert.equal(t.game.isOpen, false)
    assert.doesNotThrow(() => t.game.create('B', 'demo'))
  })

  it('en pause, seuls les joueurs sont bloqués', () => {
    t.game.create('A', 'demo')
    t.game.start()
    t.game.pause()
    assert.deepEqual(t.play(master, 'alarmPanel', 'submit', 'x'), { ok: false, message: 'Partie en pause' })
    assert.equal(t.play(gm, 'shell', 'enable').ok, true)
  })

  it('reprend la partie active au redémarrage, avec son scénario', () => {
    t.game.create('A', 'demo')
    t.game.start()
    t.play(master, 'alarmPanel', 'submit', 'SuperSecure1234')

    const restarted = new SessionManager({ games: demoGames(), repo: t.repo, outputs: fakeOutputs().outputs, log: silentLog, now: fixedNow })
    assert.equal(restarted.info?.id, '2026-11-09_14h30_a')
    assert.equal(restarted.info?.code, 'K7QX')
    assert.ok(restarted.viewFor('master').nodes.some((e) => e.id === 'maelSession'))
  })
})

describe('scénario de démo, de bout en bout', () => {
  it('alarme → session de Maël → (root + plans) → exfiltration', () => {
    const { game, play, visible, calls, repo } = setup()
    game.create('Les Requins', 'demo')
    game.start()

    assert.deepEqual(visible('master'), ['browser', 'courrier', 'explorateur', 'cracker', 'mailDavid', 'alarmPanel'])
    assert.deepEqual(visible('ops'), ['browser', 'explorateur', 'cracker'])

    // L'opé n'a pas le champ à l'écran ; une commande forgée est quand même refusée.
    assert.equal(play(ops, 'alarmPanel', 'submit', 'SuperSecure1234').ok, false)
    assert.equal(play(master, 'alarmPanel', 'submit', 'mauvais').ok, false)
    assert.equal(play(master, 'alarmPanel', 'submit', 'supersecure1234').ok, true)

    assert.deepEqual(calls.cue, ['alarm-off'])
    // L'entrée « journal: » du nœud, adressée aux joueurs et affichée à l'écran.
    const annonces = calls.journal.filter((e) => e.type === 'scenario')
    assert.equal(annonces.length, 1)
    assert.deepEqual(annonces[0]!.pour, { roles: ['master', 'ops'] })
    assert.equal(annonces[0]!.notifier, true)
    assert.match((annonces[0]!.data as { texte: string }).texte, /^Alarme désactivée à \d\dh\d\d\./)
    assert.ok(visible('master').includes('maelSession'))

    play(master, 'maelSession', 'submit', 'morinm:Carbona2024')
    assert.ok(visible('master').includes('shell'))

    // Énigmes parallèles : une seule ne suffit pas.
    play(master, 'rootPassword', 'submit', 'gtfobins')
    assert.ok(!visible('master').includes('exfil'))
    play(master, 'plansPath', 'submit', '/srv/aero/plans.zip')
    assert.ok(visible('master').includes('exfil'))

    // Les opé n'ont jamais vu les outils offensifs (seulement le compte à rebours de la ronde).
    assert.deepEqual(visible('ops'), ['browser', 'explorateur', 'cracker', 'rondeAgent'])

    // Le MJ voit tout, y compris les nœuds sans vue joueur (cue IoT, AllOf…).
    assert.ok(game.gmView().some((n) => n.id === 'alarmOffCue'))

    // Tout est journalisé sous l'id de session : une entrée par action (MJ seul).
    const journal = repo.journal('2026-11-09_14h30_les-requins')
    assert.equal(journal.filter((e) => e.type === 'refus').length, 1) // l'opé
    assert.equal(journal.filter((e) => e.type === 'signal').length, 5) // mauvais code + 4 bons
    assert.ok(journal.filter((e) => e.type !== 'scenario').every((e) => e.pour === undefined))
  })
})

describe('pages et sorties déclenchées', () => {
  it('une page change quand le master envoie le mail, et les sorties sont prévenues', () => {
    const { game, calls } = setup()
    game.create('A', 'demo')
    game.start()

    const ids = () => (game.page('ops', 'linkedin.com/in/david-ecnasiol')!.data as { activite: { id: string }[] }).activite.map((p) => p.id)
    assert.ok(!ids().includes('anciens-salaries'))

    const avant = calls.pagesChanged
    game.dispatch({ node: 'mailDavid', input: 'send', from: master })
    assert.ok(ids().includes('anciens-salaries'))
    assert.ok(calls.pagesChanged > avant)
  })

  it('après la fin de la partie, plus aucune page', () => {
    const { game } = setup()
    game.create('A', 'demo')
    game.end()
    assert.equal(game.page('ops', 'linkedin.com/in/david-ecnasiol'), null)
  })
})

describe('vue, tableau de bord et commandes du MJ', () => {
  let t: ReturnType<typeof setup>
  beforeEach(() => {
    t = setup()
    t.game.create('Les Requins', 'demo')
    t.game.start()
  })

  it('la vue d’un rôle contient son écran (config.yaml)', () => {
    assert.equal(t.game.viewFor('ops').ecran, 'bureau')
  })

  it('forcer une sortie fait avancer la partie, et c’est tracé comme venant du MJ', () => {
    assert.equal(t.game.force({ node: 'alarmPanel', output: 'solved' }).ok, true)
    assert.ok(t.visible('master').includes('maelSession'))
    assert.deepEqual(t.calls.cue, ['alarm-off'])
    const signaux = t.repo.journal(t.game.info!.id).filter((e) => e.type === 'signal')
    const trace = signaux.flatMap((e) => (e.data as { trace: string[] }).trace)
    assert.ok(trace.some((ligne) => /^mj ⇒ alarmPanel\.solved .*forcée/.test(ligne)), trace.join('\n'))
  })

  it('forcer une entrée, sans contrôle de droits (le MJ peut tout)', () => {
    assert.equal(t.game.force({ node: 'alarmPanel', input: 'submit', payload: 'SuperSecure1234' }).ok, true)
    assert.ok(t.visible('master').includes('maelSession'))
  })

  it('forcer une sortie inconnue est refusé', () => {
    assert.equal(t.game.force({ node: 'alarmPanel', output: 'ouvert' }).ok, false)
  })

  it('voir comme un rôle : exactement sa vue, et seulement ses pages', () => {
    const ops = t.game.seeAs('ops')
    assert.deepEqual(ops.vue, t.game.viewFor('ops'))
    const urls = ops.pages.map((p) => p.url)
    assert.ok(urls.includes('linkedin.com/in/david-ecnasiol'))
    for (const url of urls) assert.deepEqual(t.game.page('ops', url), ops.pages.find((p) => p.url === url))
    assert.throws(() => t.game.seeAs('hacker'), /Rôle inconnu « hacker »/)
  })

  it('le tableau de bord : nœuds avec config et entrées, fired, pages expliquées', () => {
    const avant = t.game.dashboard()!
    const alarme = avant.noeuds.find((n) => n.id === 'alarmPanel')!
    assert.deepEqual(alarme.allow, ['master'])
    assert.ok(JSON.stringify(alarme.config).includes('SuperSecure1234'), 'le MJ voit la réponse')
    assert.deepEqual(alarme.sorties, ['solved', 'failed'])
    assert.ok(alarme.entrees.includes('submit'))
    assert.ok(avant.noeuds.some((n) => n.id === 'readyToExfil'), 'le MJ voit aussi les nœuds sans vue')

    const post = (d: typeof avant) =>
      d.pages.find((p) => p.url === 'linkedin.com/in/david-ecnasiol')!.parties.find((p) => p.regles.some((r) => r.after.includes('mailDavid.sent')))!
    assert.equal(post(avant).regles[0]?.etat, 'a-venir')

    t.play(master, 'mailDavid', 'send')
    const apres = t.game.dashboard()!
    assert.ok(apres.fired.includes('mailDavid.sent'))
    assert.equal(post(apres).regles[0]?.etat, 'visible')
  })
})
