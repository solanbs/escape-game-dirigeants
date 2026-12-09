/**
 * Les règles d'architecture du back (CLAUDE.md, section 3 ; docs/architecture.md, section 4),
 * vérifiées automatiquement en lisant les imports du code, sans dépendance de plus.
 *
 * - un module n'importe un autre module que par son `index.ts` ;
 * - la timeline reste pure : aucune entrée/sortie, aucun minuteur, aucun autre module ;
 * - pas de console.log dans server/src (le logger pino) ;
 * - le serveur n'importe rien du front ni du gateway.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { describe, it } from 'vitest'

const SRC = resolve(import.meta.dirname, '../src')
const MODULES = join(SRC, 'modules')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : []
  })
}

/** Les chemins importés par un fichier (import … from, export … from, import()). */
function imports(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  return [...text.matchAll(/(?:from\s+|import\s*\(\s*|^import\s+)['"]([^'"]+)['"]/gm)].map((m) => m[1]!)
}

/** Le module d'un fichier de server/src/modules (« session »), ou null. */
const moduleOf = (path: string) => {
  const rel = relative(MODULES, path)
  return rel.startsWith('..') ? null : rel.split(sep)[0]!
}

const all = files(SRC)

describe('règles d’architecture du back', () => {
  it('un module n’importe un autre module que par son index.ts', () => {
    const problems: string[] = []
    for (const file of all.filter((f) => moduleOf(f))) {
      for (const spec of imports(file).filter((s) => s.startsWith('.'))) {
        const target = resolve(dirname(file), spec).replace(/\.js$/, '.ts')
        const from = moduleOf(file)
        const to = moduleOf(target)
        if (to && to !== from && target !== join(MODULES, to, 'index.ts')) {
          problems.push(`${relative(SRC, file)} importe ${spec} : passer par ../${to}/index.js`)
        }
      }
    }
    assert.deepEqual(problems, [])
  })

  it('la timeline est pure : ni entrée/sortie, ni minuteur, ni autre module', () => {
    const allowed = /^(zod|@escape\/shared(\/iot)?|\.\.?\/.*)$/
    const problems: string[] = []
    for (const file of all.filter((f) => moduleOf(f) === 'timeline')) {
      for (const spec of imports(file)) {
        if (!allowed.test(spec)) problems.push(`${relative(SRC, file)} importe ${spec}`)
        else if (spec.startsWith('.') && moduleOf(resolve(dirname(file), spec)) !== 'timeline') {
          problems.push(`${relative(SRC, file)} importe un autre module : ${spec}`)
        }
      }
      const code = readFileSync(file, 'utf8')
      for (const forbidden of ['setTimeout', 'setInterval', 'Date.now', 'new Date', 'Math.random']) {
        if (code.includes(forbidden)) problems.push(`${relative(SRC, file)} utilise ${forbidden}`)
      }
    }
    assert.deepEqual(problems, [])
  })

  it('pas de console.log dans server/src : le logger pino', () => {
    const offenders = all.filter((f) => /\bconsole\.(log|info|warn|error|debug)\(/.test(readFileSync(f, 'utf8')))
    assert.deepEqual(offenders.map((f) => relative(SRC, f)), [])
  })

  it('le serveur n’importe rien du front ni du gateway', () => {
    const problems = all.flatMap((f) =>
      imports(f)
        .filter((s) => /(^|\/)(client|iot-gateway)(\/|$)|^@escape\/(client|iot-gateway)/.test(s))
        .map((s) => `${relative(SRC, f)} importe ${s}`),
    )
    assert.deepEqual(problems, [])
  })

  it('le contrôle lui-même voit bien les imports (sinon il ne vérifierait rien)', () => {
    const session = imports(join(MODULES, 'session/SessionManager.ts'))
    assert.ok(session.includes('../timeline/index.js'))
    assert.ok(session.includes('../views/index.js'))
    assert.ok(all.length > 30)
  })
})
