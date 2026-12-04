/**
 * Lecture et vérification des indices préparés : `indices/*.yml` du dossier de
 * scénario (docs/architecture.md, section 5.4). Chaque fichier contient une
 * liste d'indices. Le dossier est facultatif.
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { JournalTypeJoueur, PourJournal } from '@escape/shared'
import type { ScenarioConfig } from './config.js'
import { checkOutput } from './deroule.js'
import { ScenarioError } from './errors.js'
import { JOURNAL_DATA, PourYamlSchema, rolesOf } from './journal.js'
import { describeIssues, readYaml } from './yaml.js'

/** Un indice préparé, vérifié. `utile` : mis en avant tant que la condition est vraie. */
export type IndiceDef = {
  id: string
  type: JournalTypeJoueur
  pour: PourJournal
  notifier: boolean
  utile: { after: string[]; before: string[] }
  data: Record<string, unknown>
  /** Fichier d'origine, pour les messages d'erreur. */
  file: string
}

const outputs = z.union([z.string().min(1), z.array(z.string().min(1)).min(1)])

const IndiceSchema = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]+$/, 'id invalide (lettres, chiffres, - et _)'),
    type: z.enum(['indice', 'message']).default('indice'),
    pour: PourYamlSchema.default({ tous: true }),
    notifier: z.boolean().default(true),
    utile: z.object({ after: outputs.optional(), before: outputs.optional() }).strict().optional(),
    data: z.record(z.string(), z.unknown()),
  })
  .strict()

const list = (value: string | string[] | undefined) => (value === undefined ? [] : Array.isArray(value) ? value : [value])

export function loadIndices(dir: string, config: ScenarioConfig): IndiceDef[] {
  const folder = join(dir, 'indices')
  if (!existsSync(folder)) return []

  const roles = new Set(Object.keys(config.roles))
  const problems: string[] = []
  const indices: IndiceDef[] = []
  const fileById = new Map<string, string>()

  for (const name of readdirSync(folder).filter((f) => /\.ya?ml$/.test(f)).sort()) {
    const file = join(folder, name)
    const parsed = z.array(IndiceSchema).safeParse(readYaml(file))
    if (!parsed.success) {
      problems.push(...describeIssues(parsed.error).map((p) => `${file} : ${p}`))
      continue
    }
    for (const raw of parsed.data) {
      const where = `${file} : ${raw.id}`
      const data = JOURNAL_DATA[raw.type].safeParse(raw.data)
      if (!data.success) problems.push(...describeIssues(data.error, 'data').map((p) => `${where} : ${p}`))
      for (const role of rolesOf(raw.pour)) {
        if (!roles.has(role)) problems.push(`${where} : pour : rôle inconnu « ${role} » (définis dans config.yaml : ${[...roles].join(', ')})`)
      }
      const other = fileById.get(raw.id)
      if (other) problems.push(`${where} : id déjà utilisé dans ${other}`)
      else fileById.set(raw.id, file)

      indices.push({
        id: raw.id,
        type: raw.type,
        pour: raw.pour,
        notifier: raw.notifier,
        utile: { after: list(raw.utile?.after), before: list(raw.utile?.before) },
        data: data.success ? data.data : raw.data,
        file,
      })
    }
  }

  if (problems.length > 0) throw new ScenarioError('indices', problems)
  return indices
}

/** Chaque sortie citée dans `utile` existe dans le déroulé. */
export function checkIndiceReferences(indices: readonly IndiceDef[], outputs: Record<string, readonly string[]>): void {
  const problems: string[] = []
  for (const indice of indices) {
    for (const ref of [...indice.utile.after, ...indice.utile.before]) {
      const problem = checkOutput(ref, outputs)
      if (problem) problems.push(`${indice.file} : ${indice.id} : utile : ${problem}`)
    }
  }
  if (problems.length > 0) throw new ScenarioError('indices', problems)
}
