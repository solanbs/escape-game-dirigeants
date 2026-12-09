/**
 * Les images des pages servies par HTTP : seulement le dossier assets/ du scénario.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { mediasRouter } from '../src/medias.js'
import { createGameLoader } from '../src/modules/session/index.js'

let root: string
let server: Server
let base: string

beforeAll(async () => {
  // Un dossier de scénarios : « jeu » a une image, une solution et un fichier caché.
  root = mkdtempSync(join(tmpdir(), 'medias-'))
  mkdirSync(join(root, 'jeu', 'assets', 'facebook'), { recursive: true })
  writeFileSync(join(root, 'jeu', 'scenario.yaml'), 'answer: secret')
  writeFileSync(join(root, 'jeu', 'assets', 'david.png'), 'PNG')
  writeFileSync(join(root, 'jeu', 'assets', 'facebook', 'potager équipe.jpg'), 'JPG')
  writeFileSync(join(root, 'jeu', 'assets', '.cache.png'), 'caché')

  const app = express()
  app.use(mediasRouter(createGameLoader(root)))
  // Comme en production : le front répond à toute adresse inconnue (application monopage).
  app.use((_req, res) => {
    res.send('<div id="app">')
  })
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  base = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
  rmSync(root, { recursive: true, force: true })
})

/**
 * Requête envoyée telle quelle : fetch résoudrait « .. » et « %2E%2E » avant
 * d'envoyer, et ne testerait donc pas ce qu'enverrait un joueur malin.
 */
function rawGet(path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(base)
    request({ host: url.hostname, port: url.port, path }, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
    })
      .on('error', reject)
      .end()
  })
}

describe('GET /medias/<scénario>/<chemin>', () => {
  it('sert une image du dossier assets/, avec son type', async () => {
    const res = await fetch(`${base}/medias/jeu/david.png`)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'image/png')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(await res.text(), 'PNG')
  })

  it('sert une image dans un sous-dossier, nom encodé comme dans les pages', async () => {
    const res = await fetch(`${base}/medias/jeu/facebook/potager%20%C3%A9quipe.jpg`)
    assert.equal(res.status, 200)
    assert.equal(await res.text(), 'JPG')
  })

  it('ne sert jamais un fichier hors de assets/ (les YAML contiennent les solutions)', async () => {
    const paths = [
      '/medias/jeu/../scenario.yaml',
      '/medias/jeu/..%2Fscenario.yaml',
      '/medias/jeu/%2E%2E/scenario.yaml',
      '/medias/jeu/%2e%2e%2fscenario.yaml',
      '/medias/jeu/../../jeu/scenario.yaml',
      '/medias/..%2Fjeu/scenario.yaml',
    ]
    for (const path of paths) {
      const { status, body } = await rawGet(path)
      assert.equal(status, 404, path)
      assert.doesNotMatch(body, /secret/, path)
    }
  })

  it('toute autre adresse sous /medias répond 404, pas la page du front', async () => {
    for (const path of ['/medias/scenario.yaml', '/medias/jeu', '/medias']) {
      const { status, body } = await rawGet(path)
      assert.equal(status, 404, path)
      assert.doesNotMatch(body, /id="app"/, path)
    }
    // Le reste passe bien au front.
    assert.equal((await rawGet('/backoffice')).status, 200)
  })

  it('répond 404 pour un fichier absent, un fichier caché ou un scénario au nom invalide', async () => {
    for (const path of ['/medias/jeu/absente.png', '/medias/jeu/.cache.png', '/medias/inconnu/david.png', '/medias/j%20eu/david.png']) {
      assert.equal((await fetch(`${base}${path}`)).status, 404, path)
    }
  })
})
