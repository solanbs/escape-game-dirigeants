import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { z } from 'zod'
import { createEngine, createRegistry } from '../src/modules/timeline/index.js'
import { defineNode, EngineError, node, type NodeDef, type Scenario } from '../src/modules/timeline/index.js'
import { AllOf, IotCue, PasswordLock, App, registry } from '../src/modules/timeline/index.js'
import { gm, master, ops } from './helpers.js'

/** Petit scénario : un cadenas qui débloque un outil et joue un cue IoT. */
const scenario: Scenario = {
  id: 'test',
  title: 'test',
  nodes: {
    lock: node(PasswordLock, {
      config: { label: 'Code', answer: 'secret' },
      allow: ['master'],
      visible: [{ roles: ['master'], after: [], before: [] }],
    }),
    tool: node(App, {
      enabled: false,
      config: { title: 'Outil', app: 'X' },
      visible: [{ roles: ['master', 'ops'], after: [], before: [] }],
    }),
    cue: node(IotCue, { config: { cue: 'success' } }),
  },
  links: [
    ['lock.solved', 'tool.enable'],
    ['lock.solved', 'cue.play'],
  ],
}

const engine = createEngine(scenario, registry)

/** Visible pour ce rôle, d'après les `roles` du nœud (la session utilise le module views). */
const seenBy = (role: string) => (def: NodeDef) => def.visible?.some((rule) => rule.roles?.includes(role)) ?? false

describe('validation du scénario', () => {
  it('refuse un type inconnu', () => {
    const bad: Scenario = { id: 'bad', title: '', nodes: { x: { type: 'Nope', config: {} } }, links: [] }
    assert.throws(() => createEngine(bad, registry), /type inconnu « Nope »/)
  })

  it('refuse une config qui ne correspond pas au type, en nommant le champ', () => {
    const bad: Scenario = {
      id: 'bad',
      title: '',
      nodes: {
        lock: { type: 'PasswordLock', config: { label: 'Code' } },
        cue: { type: 'IotCue', config: { cue: 'disco' } },
        app: { type: 'App', config: { title: 'X', app: 'Y', couleur: 'rouge' } },
      },
      links: [],
    }
    assert.throws(() => createEngine(bad, registry), (err: unknown) => {
      assert.ok(err instanceof EngineError)
      assert.ok(err.problems.some((p) => p.startsWith('lock.config.answer :')))
      assert.ok(err.problems.some((p) => p.startsWith('cue.config.cue :')))
      assert.ok(err.problems.some((p) => p.startsWith('app.config :') && p.includes('couleur')))
      return true
    })
  })

  it('refuse un lien vers une sortie ou une entrée qui n’existe pas', () => {
    const bad: Scenario = { ...scenario, links: [['lock.opened', 'tool.enable'], ['lock.solved', 'tool.open']] }
    assert.throws(() => createEngine(bad, registry), (err: Error) => {
      assert.match(err.message, /pas de sortie « opened »/)
      assert.match(err.message, /pas d'entrée « open »/)
      return true
    })
  })
})

describe('propagation des signaux', () => {
  it('suit les liens : bon code → application débloquée + cue IoT', () => {
    const { state, effects, result } = engine.run(engine.init(), {
      node: 'lock',
      input: 'submit',
      payload: 'secret',
      from: master,
    })

    assert.deepEqual(result, { ok: true, message: 'Accès accepté' })
    assert.equal(state.nodes.tool?.enabled, true)
    assert.deepEqual(effects, [{ type: 'cue', name: 'success' }])
  })

  it('mauvais code → rien ne se débloque', () => {
    const { state, effects, result } = engine.run(engine.init(), {
      node: 'lock',
      input: 'submit',
      payload: 'nope',
      from: master,
    })
    assert.equal(result.ok, false)
    assert.equal(state.nodes.tool?.enabled, false)
    assert.deepEqual(effects, [])
  })

  it('mémorise les sorties déclenchées dans fired, une seule fois chacune', () => {
    let state = engine.init()
    assert.deepEqual(state.fired, [])
    state = engine.run(state, { node: 'lock', input: 'submit', payload: 'nope', from: master }).state
    assert.deepEqual(state.fired, ['lock.failed'])
    state = engine.run(state, { node: 'lock', input: 'submit', payload: 'nope', from: master }).state
    state = engine.run(state, { node: 'lock', input: 'submit', payload: 'secret', from: master }).state
    assert.deepEqual(state.fired, ['lock.failed', 'lock.solved'])
  })

  it('liste les sorties de chaque nœud', () => {
    assert.deepEqual(engine.outputs(), { lock: ['solved', 'failed'], tool: [], cue: [] })
  })

  it("ne modifie jamais l'état reçu (fonction pure)", () => {
    const before = engine.init()
    const copy = structuredClone(before)
    engine.run(before, { node: 'lock', input: 'submit', payload: 'secret', from: master })
    assert.deepEqual(before, copy)
  })

  it('détecte une boucle de liens', () => {
    const Echo = defineNode<null, null>({
      name: 'Echo',
      config: z.any(),
      outputs: ['out'],
      init: () => null,
      inputs: { in: (ctx) => ctx.emit('out') },
    })
    const loop: Scenario = {
      id: 'loop',
      title: '',
      nodes: { a: { type: 'Echo', config: null }, b: { type: 'Echo', config: null } },
      links: [
        ['a.out', 'b.in'],
        ['b.out', 'a.in'],
      ],
    }
    const looping = createEngine(loop, createRegistry([Echo]))
    assert.throws(() => looping.run(looping.init(), { node: 'a', input: 'in', from: gm }), /boucle/)
  })
})

describe('droits', () => {
  it('une commande forgée par une opé vers un nœud réservé au master est refusée', () => {
    const { result, trace } = engine.run(engine.init(), {
      node: 'lock',
      input: 'submit',
      payload: 'secret',
      from: ops,
    })
    assert.deepEqual(result, { ok: false, message: 'Action non autorisée' })
    assert.equal(trace.length, 0)
  })

  it('un joueur ne peut pas activer un nœud lui-même', () => {
    const { result } = engine.run(engine.init(), { node: 'lock', input: 'enable', from: master })
    assert.equal(result.ok, false)
  })

  it('le MJ peut déclencher n’importe quelle entrée', () => {
    const { state } = engine.run(engine.init(), { node: 'tool', input: 'enable', from: gm })
    assert.equal(state.nodes.tool?.enabled, true)
  })

  it('un nœud inactif ignore ses entrées', () => {
    const disabled = engine.run(engine.init(), { node: 'lock', input: 'disable', from: gm }).state
    const { result, state } = engine.run(disabled, {
      node: 'lock',
      input: 'submit',
      payload: 'secret',
      from: master,
    })
    assert.equal(result.ok, false)
    assert.equal(state.nodes.tool?.enabled, false)
  })
})

describe('vues par rôle', () => {
  it('chaque rôle ne voit que ses nœuds actifs', () => {
    const solved = engine.run(engine.init(), {
      node: 'lock',
      input: 'submit',
      payload: 'secret',
      from: master,
    }).state

    // `canSee` est le choix de la session (ici : le rôle cité dans visible).
    const ids = (role: string) => engine.view(solved, seenBy(role)).map((v) => v.id)
    assert.deepEqual(ids('master'), ['lock', 'tool'])
    assert.deepEqual(ids('ops'), ['tool'])
    assert.deepEqual(engine.gmView(solved).map((v) => v.id), ['lock', 'tool', 'cue'])
  })

  it('un nœud inactif n’est jamais montré aux joueurs, même si canSee l’accepte', () => {
    assert.deepEqual(engine.view(engine.init(), () => true).map((v) => v.id), ['lock'])
  })

  it('la solution n’est jamais envoyée aux joueurs', () => {
    const views = JSON.stringify([engine.view(engine.init(), seenBy('master')), engine.view(engine.init(), seenBy('ops'))])
    assert.ok(!views.includes('secret'))
  })
})

describe('types de nœuds', () => {
  it('PasswordLock ignore la casse et les espaces, accepte des variantes', () => {
    const e = createEngine(
      {
        id: 'p',
        title: '',
        nodes: { l: node(PasswordLock, { config: { label: 'Code', answer: ['Abc', 'xyz'] }, allow: ['master'] }) },
        links: [],
      },
      registry,
    )
    const submit = (v: string) => e.run(e.init(), { node: 'l', input: 'submit', payload: v, from: master }).result.ok
    assert.equal(submit('  aBC '), true)
    assert.equal(submit('XYZ'), true)
    assert.equal(submit('abd'), false)
  })

  it('AllOf émet done une seule fois, quand tout est reçu', () => {
    const Counter = defineNode<null, { n: number }>({
      name: 'Counter',
      config: z.any(),
      outputs: [],
      init: () => ({ n: 0 }),
      inputs: { inc: (ctx) => void ctx.state.n++ },
    })
    const e = createEngine(
      {
        id: 'a',
        title: '',
        nodes: {
          gate: node(AllOf, { config: { of: ['a', 'b'] } }),
          count: { type: 'Counter', config: null },
        },
        links: [['gate.done', 'count.inc']],
      },
      createRegistry([AllOf, Counter]),
    )
    let s = e.init()
    for (const input of ['a', 'a', 'b', 'b']) s = e.run(s, { node: 'gate', input, from: gm }).state
    assert.deepEqual(s.nodes.count?.data, { n: 1 })
  })

  it('App envoie ses emplacements (bureau par défaut) et refuse un emplacement inconnu', () => {
    const e = createEngine(
      {
        id: 'app',
        title: '',
        nodes: {
          seule: { type: 'App', config: { title: 'Shell', app: 'Shell' } },
          partout: { type: 'App', config: { title: 'Courrier', app: 'Mail', emplacements: ['bureau', 'barre', 'menu'] } },
        },
        links: [],
      },
      registry,
    )
    const data = Object.fromEntries(e.view(e.init(), () => true).map((v) => [v.id, v.data]))
    assert.deepEqual(data.seule, { title: 'Shell', app: 'Shell', emplacements: ['bureau'] })
    assert.deepEqual(data.partout, { title: 'Courrier', app: 'Mail', emplacements: ['bureau', 'barre', 'menu'] })

    for (const emplacements of [['plafond'], []]) {
      const bad: Scenario = { id: 'bad', title: '', nodes: { app: { type: 'App', config: { title: 'X', app: 'Y', emplacements } } }, links: [] }
      assert.throws(() => createEngine(bad, registry), (err: unknown) => {
        assert.ok(err instanceof EngineError)
        assert.ok(err.problems.some((p) => p.startsWith('app.config.emplacements')), err.problems.join(' | '))
        return true
      })
    }
  })
})

describe('le MJ force une sortie (fire)', () => {
  it('la sortie entre dans fired et les liens sont suivis ; le nœud lui-même ne change pas', () => {
    const before = engine.init()
    const copy = structuredClone(before)
    const { state, effects, trace, result } = engine.fire(before, 'lock', 'solved', gm)

    assert.equal(result.ok, true)
    assert.ok(state.fired.includes('lock.solved'))
    assert.equal(state.nodes.tool?.enabled, true)
    assert.deepEqual(effects, [{ type: 'cue', name: 'success' }])
    assert.deepEqual(trace[0], { kind: 'forced', node: 'lock', output: 'solved', from: 'mj' })
    assert.deepEqual(state.nodes.lock?.data, { solved: false, attempts: 0 })
    assert.deepEqual(before, copy, 'fonction pure')
  })

  it('refuse une sortie ou un nœud inconnus, sans rien changer', () => {
    const state = engine.init()
    assert.equal(engine.fire(state, 'lock', 'ouvert', gm).result.ok, false)
    assert.equal(engine.fire(state, 'nope', 'solved', gm).result.ok, false)
  })

  it('liste les entrées (communes comprises) et les sorties de chaque nœud', () => {
    assert.deepEqual(engine.ports().lock, { inputs: ['submit', 'enable', 'disable'], outputs: ['solved', 'failed'] })
  })
})
