import {describe, expect, it, vi} from 'vitest'
import {createWledLight, type WledFetch} from '../../src/devices/wled.js'
import {makeLogger} from '../helpers.js'

type Call = {url: string; method: string; body: Record<string, unknown>}

function setup(overrides: {fetchFn?: WledFetch; baseUrl?: string} = {}) {
  const calls: Call[] = []
  const fetchFn: WledFetch =
    overrides.fetchFn ??
    vi.fn(async (url, init) => {
      calls.push({
        url,
        method: init.method ?? '',
        body: JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>,
      })
      return new Response('{}', {status: 200})
    })

  const light = createWledLight({
    baseUrl: overrides.baseUrl ?? 'http://192.168.1.51/',
    presets: {alarm: 1, ambiance: 2, 'alarm-off': 3},
    logger: makeLogger(),
    fetchFn,
  })

  return {light, calls, fetchFn}
}

describe('devices/light wled', () => {
  it('applique un preset et expose la scène courante', async () => {
    const {light, calls} = setup()

    await light.setScene('alarm')

    expect(calls).toHaveLength(1)
    expect(calls[0]).toEqual({
      url: 'http://192.168.1.51/json/state',
      method: 'POST',
      body: {ps: 1},
    })
    expect(light.getState()).toBe('alarm')
  })

  it('allume et éteint le bandeau', async () => {
    const {light, calls} = setup()

    await light.turnOn()
    expect(calls[0].body).toEqual({on: true})
    expect(light.getState()).toBe('on')

    await light.setScene('ambiance')
    await light.turnOff()
    expect(calls[1].body).toEqual({ps: 2})
    expect(calls[2].body).toEqual({on: false})
    expect(light.getState()).toBeNull()

    await light.turnOn()
    expect(light.getState()).toBe('on')
  })

  it('refuse une scène inconnue ou vide sans appel HTTP', async () => {
    const {light, calls} = setup()

    await expect(light.setScene('inconnue')).rejects.toThrow(
      'unknown WLED preset for scene: inconnue',
    )
    await expect(light.setScene('   ')).rejects.toThrow('scene is required')
    expect(calls).toHaveLength(0)
    expect(light.getState()).toBeNull()
  })

  it('ne modifie pas l état si WLED répond en erreur', async () => {
    const {light} = setup({
      fetchFn: vi.fn(async () => new Response('{}', {status: 500})),
    })

    await expect(light.setScene('alarm')).rejects.toThrow('WLED a répondu 500')
    expect(light.getState()).toBeNull()
  })

  it('signale un contrôleur injoignable', async () => {
    const {light} = setup({
      fetchFn: vi.fn(async () => {
        throw new Error('ECONNREFUSED')
      }),
    })

    await expect(light.setScene('alarm')).rejects.toThrow('impossible de joindre WLED')
    expect(light.getState()).toBeNull()
  })

  it('refuse une URL invalide', () => {
    expect(() => setup({baseUrl: 'ftp://192.168.1.51'})).toThrow('invalid WLED URL')
    expect(() => setup({baseUrl: 'pas-une-url'})).toThrow('invalid WLED URL')
  })
})
