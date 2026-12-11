/**
 * Étape 9 : le faux Google (search.yaml), côté serveur.
 * Le joueur n'a pas à taper exactement un mot-clé ; les mots-clés ne quittent jamais le serveur.
 */
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Server } from 'socket.io'
import { io as connect } from 'socket.io-client'
import { afterEach, beforeEach, describe, it } from 'vitest'
import type { CommandResult, RechercheResult } from '@escape/shared'
import { attachConnections } from '../src/modules/connections/index.js'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { loadSearch, normalizeSearch, type PageDef } from '../src/modules/scenario-loader/index.js'
import { createGameLoader, SessionManager } from '../src/modules/session/index.js'
import { search } from '../src/modules/views/index.js'
import { demoGames, fakeOutputs, silentLog } from './helpers.js'

const SCENARIOS = join(import.meta.dirname, '../../scenarios')

/** Une page minimale, visible des rôles donnés (après `after`, s'il y en a). */
const pageDef = (url: string, roles = ['master', 'ops'], after: string[] = []): PageDef => ({
  url,
  template: 'Site',
  visible: [{ roles, after, before: [] }],
  data: {},
  file: `${url}.yml`,
})

const PAGES = [
  pageDef('actu.fr/carbona-proces'),
  pageDef('actu.fr/prudhommes'),
  pageDef('carbona-racing.fr'),
  pageDef('carbona-racing.fr/recrutement'),
  pageDef('archives.fr/plans', ['master', 'ops'], ['alarme.solved']),
  pageDef('intranet.fr', ['master']),
]

const SEARCH_YAML = `
- query: ["carbona"]
  results:
    - { url: carbona-racing.fr, title: Carbona Racing Team, snippet: Le site officiel }
- query: ["carbona proces", "carbona tribunal"]
  results:
    - { url: actu.fr/carbona-proces, title: Le procès, snippet: L'écurie au tribunal }
- query: ["carbona prudhommes", "/prud.?hom/"]
  results:
    - { url: actu.fr/prudhommes, title: Prud'hommes, snippet: Licenciement abusif }
- query: ["carbona offre"]
  results:
    - { url: carbona-racing.fr/recrutement, title: Recrutement, snippet: Nos offres }
- query: ["plans aero"]
  results:
    - { url: archives.fr/plans, title: Archives, snippet: Des plans }
- query: ["intranet"]
  results:
    - { url: intranet.fr, title: Intranet, snippet: Réservé }
`

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'escape-search-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function searches(yaml = SEARCH_YAML, pages = PAGES) {
  writeFileSync(join(root, 'search.yaml'), yaml)
  return loadSearch(root, pages)
}

describe('normalisation', () => {
  it('minuscules, sans accents, sans apostrophes ni tirets, ponctuation → espaces', () => {
    assert.equal(normalizeSearch("  Prud'hommes, CARBONA-Racing !  "), 'prudhommes carbonaracing')
    assert.equal(normalizeSearch('Procès   à   Barcelone?'), 'proces a barcelone')
    assert.equal(normalizeSearch('l’écurie « n°8 »'), 'lecurie n 8')
  })
})

describe('correspondance', () => {
  const titres = (query: string, role = 'ops', fired: string[] = []) => search(searches(), PAGES, query, role, fired).map((r) => r.title)

  it.each([
    ['Procès Carbona', 'Le procès'],
    ['le procès de carbona racing', 'Le procès'],
    ['CARBONA PROCES', 'Le procès'],
    ['carbona au tribunal ?', 'Le procès'],
    ["prud'hommes carbona", "Prud'hommes"],
    ['prudhomes', "Prud'hommes"],
    ['carbona', 'Carbona Racing Team'],
    ['Carbona, le site', 'Carbona Racing Team'],
    ['offres carbona', 'Recrutement'], // pluriel accepté
  ])('« %s » → %s', (query, titre) => {
    assert.deepEqual(titres(query), [titre])
  })

  it('rien ne correspond : aucun résultat', () => {
    assert.deepEqual(titres('xyz'), [])
    assert.deepEqual(titres('   '), [])
    assert.deepEqual(titres('proces'), []) // un mot ne suffit pas, il faut tous ceux du mot-clé
  })

  it('la plus précise l’emporte, quel que soit l’ordre du fichier (« carbona proces » avant « carbona »)', () => {
    assert.equal(searches()[0]!.keywords[0]!.text, 'carbona') // « carbona » est bien écrit en premier
    assert.deepEqual(titres('carbona proces'), ['Le procès'])
  })

  it('à précision égale, la première du fichier', () => {
    const yaml = `${SEARCH_YAML}
- query: ["carbona proces"]
  results:
    - { url: carbona-racing.fr, title: Doublon, snippet: "" }
`
    assert.deepEqual(search(searches(yaml), PAGES, 'carbona proces', 'ops', []).map((r) => r.title), ['Le procès'])
  })

  it('une page pas encore visible n’apparaît pas, puis apparaît après la sortie qui la débloque', () => {
    assert.deepEqual(titres('plans aero'), [])
    assert.deepEqual(titres('plans aero', 'ops', ['alarme.solved']), ['Archives'])
  })

  it('une page réservée à un autre rôle n’apparaît pas ; on passe alors à la recherche suivante', () => {
    assert.deepEqual(titres('intranet', 'master'), ['Intranet'])
    assert.deepEqual(titres('intranet', 'ops'), [])
    // « intranet carbona » : la recherche « intranet » ne donne rien aux ops, « carbona » si.
    assert.deepEqual(titres('intranet carbona', 'ops'), ['Carbona Racing Team'])
  })

  it('les résultats ne contiennent que url, titre et extrait (jamais les mots-clés)', () => {
    const [result] = search(searches(), PAGES, 'carbona', 'ops', [])
    assert.deepEqual(Object.keys(result!).sort(), ['snippet', 'title', 'url'])
  })
})

describe('search.yaml invalide : le scénario ne peut pas être chargé', () => {
  it('expression régulière invalide', () => {
    assert.throws(() => searches('- query: ["/prud(hom/"]\n  results: [{ url: actu.fr/prudhommes, title: T }]\n'), /expression régulière invalide \/prud\(hom\//)
  })

  it('url qui ne correspond à aucune page', () => {
    assert.throws(() => searches('- query: ["x"]\n  results: [{ url: actu.fr/inconnue, title: T }]\n'), /aucune page n'a l'url « actu\.fr\/inconnue »/)
  })

  it('forme du fichier', () => {
    assert.throws(() => searches('- query: []\n  results: [{ url: carbona-racing.fr, title: T }]\n'), /au moins un mot-clé/)
    assert.throws(() => searches('- query: ["x"]\n  results: [{ url: carbona-racing.fr, titre: T }]\n'), /titre/)
  })

  it('dans un vrai dossier de scénario : le MJ le voit invalide, avec la raison', () => {
    cpSync(join(SCENARIOS, 'demo'), join(root, 'demo'), { recursive: true })
    writeFileSync(join(root, 'demo/search.yaml'), '- query: ["x"]\n  results: [{ url: perdu.fr, title: T }]\n')
    const summary = createGameLoader(root).list().find((s) => s.id === 'demo')
    assert.equal(summary?.valide, false)
    assert.match(summary!.erreurs.join('\n'), /search\.yaml[\s\S]*aucune page n'a l'url « perdu\.fr »/)
  })

  it('les search.yaml du dépôt sont valides', () => {
    for (const s of createGameLoader(SCENARIOS).list()) assert.ok(s.valide, `${s.id} : ${s.erreurs.join(' / ')}`)
    assert.ok(createGameLoader(SCENARIOS).load('scenario1_red_team').searches.length > 0)
  })
})

describe('dans une partie', () => {
  it('session.read browser.search : résultats du rôle, et chaque recherche notée dans le journal du MJ seulement', () => {
    const { outputs, calls } = fakeOutputs()
    const game = new SessionManager({ games: demoGames(), repo: new MemorySessionRepo(), outputs, log: silentLog })
    const chercher = (query: string, trace = true) => game.read('ops', 'ops-1', { node: 'browser', input: 'search', payload: { query } }, trace)
    const urls = (query: string) => ((chercher(query)?.data as RechercheResult).results ?? []).map((r) => r.url)

    assert.equal(chercher('ecnasiol'), null) // pas de partie : pas de navigateur
    game.create('A', 'demo')
    game.start()
    assert.deepEqual(urls('Super Secure'), [])
    game.force({ node: 'alarmPanel', output: 'solved' })
    assert.deepEqual(urls('Super Secure'), ['supersecure-alarmes.fr/archives/notices'])
    chercher('Super Secure', false) // recalculée pour la suivre (app:update) : pas de trace

    const notes = calls.journal.filter((e) => e.type === 'recherche')
    assert.deepEqual(notes.map((e) => e.data), [
      { de: 'ops-1', saisie: 'Super Secure', resultats: 0 },
      { de: 'ops-1', saisie: 'Super Secure', resultats: 1 },
    ])
    assert.ok(notes.every((e) => e.pour === undefined))
  })

  it('pas de recherche sans navigateur visible, ni sur une autre application', () => {
    const game = new SessionManager({ games: demoGames(), repo: new MemorySessionRepo(), outputs: fakeOutputs().outputs, log: silentLog })
    game.create('A', 'demo')
    game.start()
    // Le courrier est une application du master : pas de lecture « search », ni pour l'ops (invisible).
    assert.equal(game.read('master', 'master-1', { node: 'courrier', input: 'search', payload: { query: 'x' } }), null)
    assert.equal(game.read('ops', 'ops-1', { node: 'courrier', input: 'search', payload: { query: 'x' } }), null)
    assert.equal(game.read('ops', 'ops-1', { node: 'inconnu', input: 'search', payload: { query: 'x' } }), null)
  })

  it('une tablette cherche par Socket.IO et reçoit seulement les résultats', async () => {
    const httpServer = createServer()
    const io = new Server(httpServer)
    let connections: ReturnType<typeof attachConnections> | undefined
    const game = new SessionManager({
      games: demoGames(),
      repo: new MemorySessionRepo(),
      outputs: { ...fakeOutputs().outputs, sessionChanged: () => connections?.sessionChanged() },
      log: silentLog,
      newCode: () => 'ABCD',
    })
    connections = attachConnections(io, { session: game, log: silentLog })
    await new Promise<void>((resolve) => httpServer.listen(0, resolve))
    game.create('A', 'demo')
    game.start()

    const socket = connect(`http://localhost:${(httpServer.address() as AddressInfo).port}`, {
      auth: { code: 'ABCD', password: 'ops123' },
      reconnection: false,
      forceNew: true,
    })
    try {
      await new Promise((resolve) => socket.on('view', resolve))
      // Comme toute application : cmd sur la lecture « search » du navigateur.
      const ask = (payload: unknown) =>
        new Promise<CommandResult>((resolve) => socket.emit('cmd', { node: 'browser', input: 'search', payload }, resolve))
      assert.deepEqual(await ask({ query: 'linkedin de David Ecnasiol' }), {
        ok: true,
        data: {
          results: [
          {
            url: 'linkedin.com/in/david-ecnasiol',
            title: 'David Ecnasiol – Fondateur – Aérofourneau Consulting | LinkedIn',
            snippet: 'Bordeaux · Ingénieur aérodynamicien · Expérience : Carbona Racing Team',
          },
          ],
        },
      })
      assert.deepEqual(await ask({ query: 'carbona badge' }), { ok: true, data: { results: [] } }) // page du master
      assert.deepEqual(await ask({ query: 42 }), { ok: false, message: 'Demande mal formée' })
    } finally {
      socket.disconnect()
      await new Promise<void>((resolve) => io.close(() => resolve()))
    }
  })
})
