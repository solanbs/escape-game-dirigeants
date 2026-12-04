import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import type { PageDef } from '../src/modules/scenario-loader/index.js'
import { explainCondition, explainPages, isVisible, page, visiblePages } from '../src/modules/views/index.js'

const rule = (r: Partial<{ roles: string[]; after: string[]; before: string[] }>) => ({ after: [], before: [], ...r })

describe('isVisible', () => {
  it('roles : le rôle doit être dans la liste', () => {
    assert.equal(isVisible([rule({ roles: ['ops'] })], 'ops', []), true)
    assert.equal(isVisible([rule({ roles: ['ops'] })], 'master', []), false)
  })

  it('after : visible seulement une fois la sortie déclenchée', () => {
    const c = [rule({ roles: ['ops'], after: ['mail.sent'] })]
    assert.equal(isVisible(c, 'ops', []), false)
    assert.equal(isVisible(c, 'ops', ['mail.sent']), true)
  })

  it('before : visible jusqu’à ce que la sortie soit déclenchée', () => {
    const c = [rule({ roles: ['ops'], before: ['nettoyage.done'] })]
    assert.equal(isVisible(c, 'ops', []), true)
    assert.equal(isVisible(c, 'ops', ['nettoyage.done']), false)
  })

  it('une liste de règles : il suffit qu’une soit vraie (plus tôt pour le master)', () => {
    const c = [rule({ roles: ['master'] }), rule({ roles: ['ops'], after: ['mail.sent'] })]
    assert.equal(isVisible(c, 'master', []), true)
    assert.equal(isVisible(c, 'ops', []), false)
    assert.equal(isVisible(c, 'ops', ['mail.sent']), true)
  })

  it('une règle sans roles reprend les rôles hérités (ceux de la page)', () => {
    assert.equal(isVisible([rule({})], 'ops', [], ['ops']), true)
    assert.equal(isVisible([rule({})], 'hacker', [], ['ops']), false)
  })
})

describe('page', () => {
  const pages: PageDef[] = [
    {
      url: 'linkedin.com/in/david',
      template: 'Linkedin',
      visible: [rule({ roles: ['master', 'ops'] })],
      onglet: { icone: '💼' },
      file: 'linkedin.yml',
      data: {
        profil: { nom: 'David' },
        activite: [
          { id: 'p1', texte: 'toujours là' },
          { id: 'p3', texte: 'après le mail', visible: [rule({ after: ['mail.sent'] })] },
          { id: 'p4', texte: 'pour le master seul', visible: [rule({ roles: ['master'] })] },
        ],
        encart: { texte: 'disparaît', visible: [rule({ before: ['nettoyage.done'] })] },
      },
    },
    {
      url: 'intranet.fr/note',
      template: 'Article',
      visible: [rule({ roles: ['master'] })],
      file: 'note.yml',
      data: { titre: 'Note' },
    },
  ]

  it('renvoie l’enveloppe et le contenu, sans aucune clé visible', () => {
    const view = page(pages, 'master', 'linkedin.com/in/david', [])
    assert.ok(view)
    assert.equal(view.template, 'Linkedin')
    assert.deepEqual(view.onglet, { icone: '💼' })
    assert.ok(!JSON.stringify(view).includes('visible'))
  })

  it('retire les parties pas encore débloquées, puis les montre après la sortie', () => {
    const avant = page(pages, 'ops', 'linkedin.com/in/david', []) as { data: { activite: { id: string }[] } }
    assert.deepEqual(avant.data.activite.map((p) => p.id), ['p1'])

    const apres = page(pages, 'ops', 'linkedin.com/in/david', ['mail.sent']) as { data: { activite: { id: string }[] } }
    assert.deepEqual(apres.data.activite.map((p) => p.id), ['p1', 'p3'])
  })

  it('une partie peut être réservée à un rôle', () => {
    const view = page(pages, 'master', 'linkedin.com/in/david', []) as { data: { activite: { id: string }[] } }
    assert.deepEqual(view.data.activite.map((p) => p.id), ['p1', 'p4'])
  })

  it('une partie avec before disparaît après la sortie', () => {
    assert.ok((page(pages, 'ops', 'linkedin.com/in/david', [])!.data as { encart?: unknown }).encart)
    assert.equal((page(pages, 'ops', 'linkedin.com/in/david', ['nettoyage.done'])!.data as { encart?: unknown }).encart, undefined)
  })

  it('une page non visible et une page inexistante répondent pareil : null', () => {
    assert.equal(page(pages, 'ops', 'intranet.fr/note', []), null)
    assert.equal(page(pages, 'ops', 'nexiste.pas', []), null)
    assert.ok(page(pages, 'master', 'intranet.fr/note', []))
  })
})

describe('explications pour le MJ', () => {
  it('chaque règle : visible, à venir ou disparue', () => {
    const c = [rule({ roles: ['master'] }), rule({ roles: ['ops'], after: ['mail.sent'] }), rule({ roles: ['ops'], before: ['x.done'] })]
    assert.deepEqual(explainCondition(c, ['x.done']).map((r) => r.etat), ['visible', 'a-venir', 'disparu'])
    assert.deepEqual(explainCondition(c, ['mail.sent']).map((r) => r.etat), ['visible', 'visible', 'visible'])
  })

  it('une page et ses parties conditionnelles, avec leur chemin et les rôles hérités', () => {
    const pages = [
      {
        url: 'linkedin.com/in/david',
        template: 'Linkedin',
        visible: [rule({ roles: ['master', 'ops'] })],
        file: 'l.yml',
        data: { activite: [{ id: 'p1' }, { id: 'p3', visible: [rule({ after: ['mail.sent'] })] }] },
      },
    ]
    const [avant] = explainPages(pages, [])
    assert.equal(avant?.regles[0]?.etat, 'visible')
    assert.deepEqual(avant?.parties, [
      { chemin: 'data.activite[1]', id: 'p3', regles: [{ roles: ['master', 'ops'], after: ['mail.sent'], before: [], etat: 'a-venir' }] },
    ])
    assert.equal(explainPages(pages, ['mail.sent'])[0]?.parties[0]?.regles[0]?.etat, 'visible')
  })

  it('visiblePages : seulement les pages que ce rôle peut ouvrir, filtrées', () => {
    const pages = [
      { url: 'a.fr', template: 'Site', visible: [rule({ roles: ['ops'] })], file: 'a.yml', data: { x: 1, s: { visible: [rule({ after: ['m.sent'] })] } } },
      { url: 'b.fr', template: 'Site', visible: [rule({ roles: ['master'] })], file: 'b.yml', data: {} },
    ]
    assert.deepEqual(visiblePages(pages, 'ops', []), [{ url: 'a.fr', template: 'Site', data: { x: 1 } }])
  })
})
