/**
 * La condition `visible` (docs/architecture.md, section 5.6) : forme attendue
 * dans les YAML, et forme normalisée transmise au reste du serveur.
 */
import { z } from 'zod'

const outputs = z.union([z.string().min(1), z.array(z.string().min(1)).min(1)])

const RuleSchema = z
  .object({
    roles: z.array(z.string().min(1)).min(1, 'roles ne peut pas être vide').optional(),
    after: outputs.optional(),
    before: outputs.optional(),
  })
  .strict()

export const VisibleSchema = z.union([RuleSchema, z.array(RuleSchema).min(1)])

/** Une règle normalisée : `after` et `before` sont toujours des listes. */
export type VisibleRule = {
  roles?: string[]
  after: string[]
  before: string[]
}

/** Il suffit qu'une règle soit vraie. */
export type VisibleCondition = VisibleRule[]

export function normalizeVisible(raw: z.infer<typeof VisibleSchema>): VisibleCondition {
  const rules = Array.isArray(raw) ? raw : [raw]
  const list = (value: string | string[] | undefined) => (value === undefined ? [] : Array.isArray(value) ? value : [value])
  return rules.map((rule) => ({
    ...(rule.roles && { roles: rule.roles }),
    after: list(rule.after),
    before: list(rule.before),
  }))
}
