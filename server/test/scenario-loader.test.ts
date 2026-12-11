import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, describe, it } from 'vitest'
import { checkPageReferences, loadConfig, loadDeroule, loadPages, ScenarioError } from '../src/modules/scenario-loader/index.js'
import { createEngine, registry } from '../src/modules/timeline/index.js'

const dirs: string[] = []

/** Crée un dossier de scénario temporaire avec ce config.yaml. */
function scenarioWith(configYaml: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'scenario-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'config.yaml'), configYaml)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const valid = `
roles:
  master:
    mot_de_passe: "m"
    ecran: bureau
    joueurs: { min: 1, max: 1 }
  ops:
    mot_de_passe: "o"
    ecran: bureau
    joueurs: { min: 1, max: 6 }
`

/** Vérifie que loadConfig refuse le fichier avec un message contenant `expected`. */
function assertRejected(configYaml: string, expected: RegExp) {
  assert.throws(
    () => loadConfig(scenarioWith(configYaml)),
    (err: unknown) => {
      assert.ok(err instanceof ScenarioError)
      assert.match(err.message, /config\.yaml/)
      assert.match(err.message, expected)
      return true
    },
  )
}

describe('loadConfig', () => {
  it('lit une config correcte', () => {
    const config = loadConfig(scenarioWith(valid))
    assert.deepEqual(Object.keys(config.roles), ['master', 'ops'])
    assert.deepEqual(config.roles.ops, { motDePasse: 'o', ecran: 'bureau', joueurs: { min: 1, max: 6 } })
  })

  it('lit le scénario de démonstration du dépôt', () => {
    const config = loadConfig(join(import.meta.dirname, '../../scenarios/demo'))
    assert.ok(config.roles.master && config.roles.ops)
  })

  it('refuse un dossier sans config.yaml', () => {
    assert.throws(() => loadConfig(join(tmpdir(), 'nexiste-pas')), /fichier introuvable/)
  })

  it('refuse un YAML mal formé', () => {
    assertRejected('roles: [oups', /YAML invalide/)
  })

  it('refuse un mot de passe manquant', () => {
    assertRejected(valid.replace('mot_de_passe: "o"', ''), /roles\.ops\.mot_de_passe/)
  })

  it('refuse deux rôles avec le même mot de passe', () => {
    assertRejected(valid.replace('mot_de_passe: "o"', 'mot_de_passe: "m"'), /même mot de passe/)
  })

  it('refuse min plus grand que max', () => {
    assertRejected(valid.replace('{ min: 1, max: 6 }', '{ min: 7, max: 6 }'), /min \(7\) est plus grand que max \(6\)/)
  })

  it('refuse un rôle « gm » : le MJ n’est pas un rôle', () => {
    assertRejected(valid.replace('  ops:', '  gm:'), /le MJ n'est pas un rôle/)
  })

  it('refuse un champ inconnu (faute de frappe)', () => {
    assertRejected(valid.replace('ecran: bureau\n    joueurs: { min: 1, max: 6 }', 'ecrna: bureau\n    joueurs: { min: 1, max: 6 }'), /roles\.ops/)
  })
})

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

const roles = {
  roles: {
    master: { motDePasse: 'm', ecran: 'bureau', joueurs: { min: 1, max: 1 } },
    ops: { motDePasse: 'o', ecran: 'bureau', joueurs: { min: 1, max: 6 } },
  },
}

/** Crée un dossier de scénario temporaire avec ces pages (nom de fichier → YAML). */
function scenarioWithPages(pages: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'scenario-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'pages'))
  for (const [name, yaml] of Object.entries(pages)) writeFileSync(join(dir, 'pages', name), yaml)
  return dir
}

const page = (url: string, extra = '') => `
url: ${url}
template: Article
visible: { roles: [master, ops] }
onglet: { icone: "📰" }
data:
  site: { nom: Journal }
  titre: Titre
  corps: []
${extra}`

function assertPagesRejected(pages: Record<string, string>, expected: RegExp) {
  assert.throws(
    () => loadPages(scenarioWithPages(pages), roles),
    (err: unknown) => {
      assert.ok(err instanceof ScenarioError)
      assert.match(err.message, expected)
      return true
    },
  )
}

describe('loadPages', () => {
  it('lit les pages du scénario de démonstration', () => {
    const dir = join(import.meta.dirname, '../../scenarios/demo')
    const pages = loadPages(dir, loadConfig(dir))
    assert.ok(pages.some((p) => p.url === 'linkedin.com/in/david-ecnasiol'))
  })

  it('accepte les 24 pages du scénario Carbona écrites par l’équipe', () => {
    const pages = loadPages(join(import.meta.dirname, '../../scenarios/scenario1_red_team'), roles)
    assert.ok(pages.length >= 24)
  })

  it('normalise visible : after et before deviennent des listes', () => {
    const [def] = loadPages(
      scenarioWithPages({ 'a.yml': page('a.fr').replace('visible: { roles: [master, ops] }', 'visible: { roles: [ops], after: x.done }') }),
      roles,
    )
    assert.deepEqual(def!.visible, [{ roles: ['ops'], after: ['x.done'], before: [] }])
  })

  it('normalise aussi le visible des parties de page', () => {
    const yaml = page('a.fr').replace('corps: []', 'corps:\n    - type: paragraphe\n      texte: secret\n      visible: { before: x.done }')
    const [def] = loadPages(scenarioWithPages({ 'a.yml': yaml }), roles)
    const corps = (def!.data as { corps: { visible: unknown }[] }).corps
    assert.deepEqual(corps[0]!.visible, [{ after: [], before: ['x.done'] }])
  })

  it('refuse deux pages avec la même url, en nommant les deux fichiers', () => {
    assertPagesRejected({ 'a.yml': page('meme.fr'), 'b.yml': page('meme.fr') }, /b\.yml : url « meme\.fr » déjà utilisée par a\.yml/)
  })

  it('refuse un template inconnu', () => {
    assertPagesRejected({ 'a.yml': page('a.fr').replace('template: Article', 'template: Blog') }, /a\.yml : template : template inconnu/)
  })

  it('refuse une page sans roles', () => {
    assertPagesRejected({ 'a.yml': page('a.fr').replace('visible: { roles: [master, ops] }', 'visible: { after: x.done }') }, /roles est obligatoire sur une page/)
  })

  it('refuse un rôle inconnu, sur la page ou sur une partie', () => {
    assertPagesRejected({ 'a.yml': page('a.fr').replace('[master, ops]', '[master, hacker]') }, /rôle inconnu « hacker »/)
    const yaml = page('b.fr').replace('corps: []', 'corps:\n    - type: paragraphe\n      texte: t\n      visible: { roles: [gm] }')
    assertPagesRejected({ 'b.yml': yaml }, /data\.corps\[0\]\.visible : rôle inconnu « gm »/)
  })

  it('refuse une clé inconnue dans l’enveloppe (faute de frappe)', () => {
    assertPagesRejected({ 'a.yml': page('a.fr').replace('visible:', 'visibleTo:') }, /a\.yml/)
  })

  it('refuse une condition visible mal écrite dans une partie', () => {
    const yaml = page('a.fr').replace('corps: []', 'corps:\n    - type: paragraphe\n      texte: t\n      visible: { aftr: x.done }')
    assertPagesRejected({ 'a.yml': yaml }, /data\.corps\[0\]\.visible/)
  })
})

describe('loadPages : les images (assets/)', () => {
  /** Un scénario avec ces pages et ces fichiers dans assets/ (chemin → contenu). */
  function withAssets(pages: Record<string, string>, assets: string[]): string {
    const dir = scenarioWithPages(pages)
    for (const file of assets) {
      mkdirSync(join(dir, 'assets', file, '..'), { recursive: true })
      writeFileSync(join(dir, 'assets', file), 'image')
    }
    return dir
  }
  const imageBloc = (fichier: string) => page('a.fr').replace('corps: []', `corps:\n    - type: image\n      fichier: ${JSON.stringify(fichier)}`)
  const corpsOf = (def: { data: unknown } | undefined) => (def!.data as { corps: Record<string, unknown>[] }).corps

  it('remplace le chemin par l’adresse où le serveur sert l’image', () => {
    const dir = withAssets({ 'a.yml': imageBloc('facebook/potager.jpg') }, ['facebook/potager.jpg'])
    const [def] = loadPages(dir, roles)
    assert.equal(corpsOf(def)[0]!.fichier, `/medias/${basename(dir)}/facebook/potager.jpg`)
  })

  it('traite photo, couverture et image partout dans la page, et laisse les champs vides', () => {
    const yaml = `
url: fb.fr
template: Facebook
visible: { roles: [ops] }
data:
  profil: { nom: David, photo: david.png, couverture: "" }
  publications:
    - { date: hier, texte: t, image: "sapin.webp" }
`
    const dir = withAssets({ 'a.yml': yaml }, ['david.png', 'sapin.webp'])
    const data = loadPages(dir, roles)[0]!.data as { profil: Record<string, string>; publications: Record<string, string>[] }
    assert.equal(data.profil.photo, `/medias/${basename(dir)}/david.png`)
    assert.equal(data.profil.couverture, '')
    assert.equal(data.publications[0]!.image, `/medias/${basename(dir)}/sapin.webp`)
  })

  it('banniere est une image ; logo seulement s’il finit par une extension d’image (sinon un emoji)', () => {
    const yaml = `
url: li.fr
template: Linkedin
visible: { roles: [ops] }
data:
  profil: { nom: David, banniere: bureau.jpg }
  site: { nom: Journal, logo: "📰" }
  entete: { nom: Carbona, logo: carbona.svg }
`
    const dir = withAssets({ 'a.yml': yaml }, ['bureau.jpg', 'carbona.svg'])
    const data = loadPages(dir, roles)[0]!.data as Record<string, Record<string, string>>
    assert.equal(data.profil!.banniere, `/medias/${basename(dir)}/bureau.jpg`)
    assert.equal(data.site!.logo, '📰')
    assert.equal(data.entete!.logo, `/medias/${basename(dir)}/carbona.svg`)
  })

  it('encode les caractères spéciaux du nom de fichier dans l’adresse', () => {
    const dir = withAssets({ 'a.yml': imageBloc('photo équipe.jpg') }, ['photo équipe.jpg'])
    assert.equal(corpsOf(loadPages(dir, roles)[0])[0]!.fichier, `/medias/${basename(dir)}/photo%20%C3%A9quipe.jpg`)
  })

  it('ne touche pas à un champ « image » qui n’est pas un texte (annonce : image: { fichier, legende })', () => {
    const yaml = page('a.fr').replace('corps: []', 'corps: []\n  image: { fichier: v2.jpg, legende: La centrale }')
    const dir = withAssets({ 'a.yml': yaml }, ['v2.jpg'])
    const data = loadPages(dir, roles)[0]!.data as { image: Record<string, string> }
    assert.deepEqual(data.image, { fichier: `/medias/${basename(dir)}/v2.jpg`, legende: 'La centrale' })
  })

  it('refuse une image absente du dossier assets/, en nommant la page et le champ', () => {
    const dir = withAssets({ 'a.yml': imageBloc('absente.jpg') }, [])
    assert.throws(() => loadPages(dir, roles), /a\.yml : data\.corps\[0\]\.fichier : image introuvable : assets\/absente\.jpg/)
  })

  it('refuse un fichier qui n’est pas une image', () => {
    const dir = withAssets({ 'a.yml': imageBloc('notes.txt') }, ['notes.txt'])
    assert.throws(() => loadPages(dir, roles), /« notes\.txt » n'est pas une image/)
  })

  it('refuse un chemin qui sort du dossier assets/, absolu, caché ou vers internet', () => {
    for (const chemin of ['../scenario.yaml', '../config.yaml.png', '/etc/x.png', '.cache.png', 'a//b.png', 'https://exemple.fr/x.png', 'a\\b.png']) {
      const dir = withAssets({ 'a.yml': imageBloc(chemin) }, [])
      assert.throws(() => loadPages(dir, roles), /chemin d'image invalide/, chemin)
    }
  })
})

describe('checkPageReferences', () => {
  const outputs = { mailDavid: ['sent'], alarmPanel: ['solved', 'failed'] }

  it('accepte des after / before qui citent des sorties existantes', () => {
    const yaml = page('a.fr').replace('corps: []', 'corps:\n    - type: paragraphe\n      texte: t\n      visible: { after: mailDavid.sent, before: alarmPanel.solved }')
    assert.doesNotThrow(() => checkPageReferences(loadPages(scenarioWithPages({ 'a.yml': yaml }), roles), outputs))
  })

  it('refuse une sortie mal orthographiée, en nommant le fichier et les sorties possibles', () => {
    const yaml = page('a.fr').replace('corps: []', 'corps:\n    - type: paragraphe\n      texte: t\n      visible: { after: mailDavid.snet }')
    assert.throws(
      () => checkPageReferences(loadPages(scenarioWithPages({ 'a.yml': yaml }), roles), outputs),
      /a\.yml : « mailDavid\.snet » : le nœud mailDavid n'a pas de sortie « snet » \(sorties : sent\)/,
    )
  })

  it('refuse un nœud inconnu', () => {
    const yaml = page('a.fr').replace('visible: { roles: [master, ops] }', 'visible: { roles: [ops], after: mailJulie.sent }')
    assert.throws(() => checkPageReferences(loadPages(scenarioWithPages({ 'a.yml': yaml }), roles), outputs), /nœud inconnu « mailJulie »/)
  })

  it('les pages du scénario de démonstration citent des sorties qui existent', () => {
    const dir = join(import.meta.dirname, '../../scenarios/demo')
    const config = loadConfig(dir)
    const engine = createEngine({ id: 'demo', ...loadDeroule(dir, config) }, registry)
    assert.doesNotThrow(() => checkPageReferences(loadPages(dir, config), engine.outputs()))
  })
})
