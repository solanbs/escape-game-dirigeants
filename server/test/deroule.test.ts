/**
 * scenario.yaml : le déroulé lu depuis le dossier du scénario (étape 5).
 * On fabrique de petits scénarios dans un dossier jetable, et on les charge
 * comme le fait le back-office (createGameLoader).
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'vitest'
import { MemorySessionRepo } from '../src/modules/persistence/index.js'
import { createGameLoader, SessionManager } from '../src/modules/session/index.js'
import { fakeOutputs, silentLog } from './helpers.js'

const CONFIG = `
roles:
  master: { mot_de_passe: m, ecran: bureau, joueurs: { min: 1, max: 1 } }
  ops: { mot_de_passe: o, ecran: bureau-lecture, joueurs: { min: 1, max: 4 } }
`

const PAGE = `
url: site.fr
template: Site
visible: { roles: [master, ops] }
data: { nom: Site, corps: [] }
`

/** Un cadenas qui débloque un outil : la base de la plupart des tests. */
const DEROULE = `
title: Test
nodes:
  lock:
    type: PasswordLock
    config: { label: Code, answer: secret }
    allow: [master]
    visible: { roles: [master] }
  tool:
    type: App
    enabled: false
    config: { title: Outil, app: X }
    visible: { roles: [master, ops] }
links:
  - [lock.solved, tool.enable]
`

let roots: string[] = []
afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
  roots = []
})

/** Écrit un scénario « s » dans un dossier jetable ; renvoie son chargeur. */
function scenario(files: { config?: string; deroule?: string | null; pages?: Record<string, string> }) {
  const root = mkdtempSync(join(tmpdir(), 'escape-deroule-'))
  roots.push(root)
  const dir = join(root, 's')
  mkdirSync(join(dir, 'pages'), { recursive: true })
  writeFileSync(join(dir, 'config.yaml'), files.config ?? CONFIG)
  if (files.deroule !== null) writeFileSync(join(dir, 'scenario.yaml'), files.deroule ?? DEROULE)
  for (const [name, text] of Object.entries(files.pages ?? { 'site.yml': PAGE })) writeFileSync(join(dir, 'pages', name), text)
  return createGameLoader(root)
}

/** Le chargement doit échouer, avec un message qui nomme scenario.yaml et correspond à `pattern`. */
function assertRejected(files: Parameters<typeof scenario>[0], pattern: RegExp) {
  const games = scenario(files)
  assert.throws(() => games.load('s'), (err: Error) => {
    assert.match(err.message, /scenario\.yaml/)
    assert.match(err.message, pattern)
    return true
  })
  // Le back-office le montre invalide, avec la même raison.
  const summary = games.list().find((s) => s.id === 's')
  assert.equal(summary?.valide, false)
  assert.ok(summary!.erreurs.some((e) => pattern.test(e)), summary!.erreurs.join('\n'))
}

describe('scenario.yaml valide', () => {
  it('se charge : titre, nœuds et liens', () => {
    const game = scenario({}).load('s')
    assert.equal(game.title, 'Test')
    assert.deepEqual(game.engine.outputs(), { lock: ['solved', 'failed'], tool: [] })
  })

  it('les deux scénarios du dépôt sont valides', () => {
    const games = createGameLoader(join(import.meta.dirname, '../../scenarios'))
    for (const s of games.list()) assert.ok(s.valide, `${s.id} : ${s.erreurs.join(' / ')}`)
  })
})

describe('scenario.yaml invalide : le scénario ne peut pas être chargé', () => {
  it('fichier absent', () => {
    assertRejected({ deroule: null }, /fichier introuvable/)
  })

  it('type de nœud inconnu, avec la liste des types', () => {
    assertRejected({ deroule: DEROULE.replace('type: App', 'type: Appli') }, /tool : type inconnu « Appli » \(types : .*App/)
  })

  it('config incomplète, en nommant le champ', () => {
    assertRejected({ deroule: DEROULE.replace('{ label: Code, answer: secret }', '{ label: Code }') }, /lock\.config\.answer/)
  })

  it('champ inconnu dans la config', () => {
    assertRejected({ deroule: DEROULE.replace('{ title: Outil, app: X }', '{ title: Outil, app: X, icone: 🔧 }') }, /tool\.config.*icone/)
  })

  it('lien vers une sortie qui n’existe pas', () => {
    assertRejected({ deroule: DEROULE.replace('[lock.solved, tool.enable]', '[lock.solve, tool.enable]') }, /pas de sortie « solve » \(sorties : solved, failed\)/)
  })

  it('lien mal formé', () => {
    assertRejected({ deroule: DEROULE.replace('[lock.solved, tool.enable]', '[lock, tool.enable]') }, /attendu 'noeud\.sortie'/)
  })

  it('lien vers un nœud inconnu', () => {
    assertRejected({ deroule: DEROULE.replace('[lock.solved, tool.enable]', '[lock.solved, outil.enable]') }, /nœud « outil » inconnu/)
  })

  it('rôle inconnu dans allow, visible ou journal.pour', () => {
    assertRejected({ deroule: DEROULE.replace('allow: [master]', 'allow: [hacker]') }, /nodes\.lock\.allow : rôle inconnu « hacker »/)
    assertRejected({ deroule: DEROULE.replace('roles: [master, ops]', 'roles: [master, opps]') }, /nodes\.tool\.visible : rôle inconnu « opps »/)
    const journal = DEROULE.replace('allow: [master]', 'allow: [master]\n    journal: { solved: { texte: Bravo, pour: { roles: [tous] } } }')
    assertRejected({ deroule: journal }, /nodes\.lock\.journal\.solved\.pour : rôle inconnu « tous »/)
  })

  it('journal sur une sortie que le nœud n’a pas', () => {
    const journal = DEROULE.replace('allow: [master]', 'allow: [master]\n    journal: { ouvert: { texte: Bravo } }')
    assertRejected({ deroule: journal }, /nodes\.lock\.journal : « lock\.ouvert » : le nœud lock n'a pas de sortie « ouvert »/)
  })

  it('journal mal écrit (texte vide, clé inconnue)', () => {
    assertRejected({ deroule: DEROULE.replace('allow: [master]', 'allow: [master]\n    journal: { solved: { texte: "" } }') }, /texte vide/)
    assertRejected({ deroule: DEROULE.replace('allow: [master]', 'allow: [master]\n    journal: { solved: { texte: Bravo, to: [ops] } }') }, /to/)
  })

  it('visible sans roles', () => {
    assertRejected({ deroule: DEROULE.replace('visible: { roles: [master] }', 'visible: { after: tool.enable }') }, /roles est obligatoire/)
  })

  it('visible qui cite une sortie inconnue', () => {
    assertRejected({ deroule: DEROULE.replace('visible: { roles: [master, ops] }', 'visible: { roles: [ops], after: lock.ouvert }') }, /nodes\.tool\.visible : « lock\.ouvert »/)
  })

  it('clé inconnue sur un nœud (ancienne écriture visibleTo)', () => {
    assertRejected({ deroule: DEROULE.replace('visible: { roles: [master] }', 'visibleTo: [master]') }, /visibleTo/)
  })
})

describe('visible sur un nœud', () => {
  it('un nœud peut apparaître en cours de partie (after), pour un rôle seulement', () => {
    const deroule = DEROULE.replace(
      'links:',
      '  indice:\n    type: App\n    config: { title: Indice, app: Note }\n    visible: [ { roles: [master] }, { roles: [ops], after: lock.solved } ]\nlinks:',
    )
    const game = new SessionManager({ games: scenario({ deroule }), repo: new MemorySessionRepo(), outputs: fakeOutputs().outputs, log: silentLog })
    game.create('A', 's')
    game.start()
    const ids = (role: string) => game.viewFor(role).nodes.map((n) => n.id)

    assert.deepEqual(ids('master'), ['lock', 'indice'])
    assert.deepEqual(ids('ops'), [])
    game.dispatch({ node: 'lock', input: 'submit', payload: 'secret', from: { kind: 'player', role: 'master', deviceId: 't' } })
    assert.deepEqual(ids('ops'), ['tool', 'indice'])
  })
})

describe('un nouveau rôle, sans toucher au code', () => {
  it('ajouter « hacker » dans config.yaml puis l’utiliser dans une page et un nœud', () => {
    const config = `${CONFIG}  hacker: { mot_de_passe: h, ecran: bureau, joueurs: { min: 0, max: 2 } }\n`
    const deroule = DEROULE.replace('allow: [master]', 'allow: [master, hacker]').replace('visible: { roles: [master] }', 'visible: { roles: [master, hacker] }')
    const pages = { 'site.yml': PAGE, 'repaire.yml': PAGE.replace('site.fr', 'repaire.onion').replace('[master, ops]', '[hacker]') }

    const game = new SessionManager({ games: scenario({ config, deroule, pages }), repo: new MemorySessionRepo(), outputs: fakeOutputs().outputs, log: silentLog })
    game.create('A', 's')
    game.start()

    assert.ok(game.page('hacker', 'repaire.onion'))
    assert.equal(game.page('master', 'repaire.onion'), null)
    assert.deepEqual(game.viewFor('hacker').nodes.map((n) => n.id), ['lock'])
    const hacker = { kind: 'player' as const, role: 'hacker', deviceId: 'h' }
    assert.equal(game.dispatch({ node: 'lock', input: 'submit', payload: 'secret', from: hacker }).ok, true)
  })
})
