/**
 * Lecture et vérification de scenario.yaml : le déroulé (nœuds + liens),
 * docs/architecture.md, section 5.2.
 *
 * Ici on vérifie la FORME du fichier et les rôles cités. La config de chaque
 * nœud dépend de son type : c'est le moteur (timeline) qui la vérifie, quand
 * la session lui passe le déroulé. Les `after` / `before` sont vérifiés
 * ensuite, avec les sorties que le moteur connaît (checkDerouleReferences).
 */
import { join } from 'node:path'
import { z } from 'zod'
import type { PourJournal } from '@escape/shared'
import type { ScenarioConfig } from './config.js'
import { ScenarioError } from './errors.js'
import { PourYamlSchema, rolesOf } from './journal.js'
import { normalizeVisible, VisibleSchema, type VisibleCondition } from './visible.js'
import { describeIssues, readYaml } from './yaml.js'

/** Un nœud déclaré dans scenario.yaml, `visible` normalisé. */
export type NodeDecl = {
  type: string
  config: unknown
  enabled?: boolean
  allow?: string[]
  visible?: VisibleCondition
  /** Par sortie : l'entrée écrite dans le journal quand elle est déclenchée. */
  journal?: Record<string, { texte: string; pour?: PourJournal; notifier: boolean }>
}

/** Le déroulé lu dans scenario.yaml. */
export type Deroule = {
  title: string
  nodes: Record<string, NodeDecl>
  links: [from: string, to: string][]
}

const NAME = /^[A-Za-z][A-Za-z0-9_-]*$/
const PORT = /^[A-Za-z][A-Za-z0-9_-]*\.[A-Za-z][A-Za-z0-9_-]*$/

const NodeSchema = z
  .object({
    type: z.string().min(1, 'type vide'),
    /** Vérifiée par le moteur, selon le type. */
    config: z.unknown().optional(),
    enabled: z.boolean().optional(),
    allow: z.array(z.string().min(1)).min(1, 'allow ne peut pas être vide (l’enlever : personne ne peut agir)').optional(),
    visible: VisibleSchema.optional(),
    /** sortie → entrée de journal (type « scenario »). Sans `pour` : MJ seul. */
    journal: z
      .record(
        z.string(),
        z.object({ texte: z.string().trim().min(1, 'texte vide'), pour: PourYamlSchema.optional(), notifier: z.boolean().default(false) }).strict(),
      )
      .optional(),
  })
  .strict()

const LinkSchema = z.tuple([
  z.string().regex(PORT, "attendu 'noeud.sortie'"),
  z.string().regex(PORT, "attendu 'noeud.entree'"),
])

const DerouleSchema = z
  .object({
    title: z.string().min(1, 'title vide'),
    nodes: z.record(z.string().regex(NAME, 'nom de nœud invalide (lettres, chiffres, - et _, sans point)'), NodeSchema),
    links: z.array(LinkSchema).default([]),
  })
  .strict()

export function loadDeroule(dir: string, config: ScenarioConfig): Deroule {
  const file = join(dir, 'scenario.yaml')
  const parsed = DerouleSchema.safeParse(readYaml(file))
  if (!parsed.success) throw new ScenarioError(file, describeIssues(parsed.error))

  const roles = new Set(Object.keys(config.roles))
  const problems: string[] = []
  const unknownRole = (where: string, role: string) =>
    problems.push(`${where} : rôle inconnu « ${role} » (définis dans config.yaml : ${[...roles].join(', ')})`)

  const nodes: Record<string, NodeDecl> = {}
  for (const [id, raw] of Object.entries(parsed.data.nodes)) {
    for (const role of raw.allow ?? []) if (!roles.has(role)) unknownRole(`nodes.${id}.allow`, role)

    let visible: VisibleCondition | undefined
    if (raw.visible) {
      visible = normalizeVisible(raw.visible)
      if (visible.some((rule) => !rule.roles)) {
        problems.push(`nodes.${id}.visible : roles est obligatoire sur un nœud (sinon personne ne le voit)`)
      }
      for (const role of visible.flatMap((rule) => rule.roles ?? [])) {
        if (!roles.has(role)) unknownRole(`nodes.${id}.visible`, role)
      }
    }

    for (const [output, entry] of Object.entries(raw.journal ?? {})) {
      for (const role of entry.pour ? rolesOf(entry.pour) : []) {
        if (!roles.has(role)) unknownRole(`nodes.${id}.journal.${output}.pour`, role)
      }
    }

    nodes[id] = {
      type: raw.type,
      config: raw.config,
      ...(raw.enabled !== undefined && { enabled: raw.enabled }),
      ...(raw.allow && { allow: raw.allow }),
      ...(visible && { visible }),
      ...(raw.journal && { journal: raw.journal }),
    }
  }

  if (problems.length > 0) throw new ScenarioError(file, problems)
  return { title: parsed.data.title, nodes, links: parsed.data.links }
}

/**
 * Vérifications qui demandent le moteur, une fois le déroulé accepté :
 * - chaque `after` / `before` des nœuds cite une sortie qui existe ;
 * - chaque clé de `journal:` est une sortie du nœud.
 *
 * @param outputs sorties déclarées par chaque nœud (Engine.outputs())
 */
export function checkDerouleReferences(dir: string, deroule: Deroule, outputs: Record<string, readonly string[]>): void {
  const problems: string[] = []

  for (const [id, node] of Object.entries(deroule.nodes)) {
    for (const ref of (node.visible ?? []).flatMap((rule) => [...rule.after, ...rule.before])) {
      const problem = checkOutput(ref, outputs)
      if (problem) problems.push(`nodes.${id}.visible : ${problem}`)
    }
    for (const output of Object.keys(node.journal ?? {})) {
      const problem = checkOutput(`${id}.${output}`, outputs)
      if (problem) problems.push(`nodes.${id}.journal : ${problem}`)
    }
  }

  if (problems.length > 0) throw new ScenarioError(join(dir, 'scenario.yaml'), problems)
}

/** « noeud.sortie » existe-t-il ? Renvoie le problème, ou null. */
export function checkOutput(ref: string, outputs: Record<string, readonly string[]>): string | null {
  const dot = ref.indexOf('.')
  const node = dot > 0 ? ref.slice(0, dot) : ref
  const output = dot > 0 ? ref.slice(dot + 1) : ''
  const declared = outputs[node]
  if (!declared) return `« ${ref} » : nœud inconnu « ${node} »`
  if (!declared.includes(output)) {
    return `« ${ref} » : le nœud ${node} n'a pas de sortie « ${output} » (sorties : ${declared.join(', ') || 'aucune'})`
  }
  return null
}
