/**
 * Lecture et vérification des pages : `pages/*.yml` du dossier de scénario
 * (format : docs/format_pages.md).
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { TEMPLATE_NAMES } from '@escape/shared'
import type { ScenarioConfig } from './config.js'
import { ScenarioError } from './errors.js'
import { normalizeVisible, VisibleSchema, type VisibleCondition } from './visible.js'
import { describeIssues, readYaml } from './yaml.js'

export type PageDef = {
  /** Identifiant unique de la page (barre d'adresse). */
  url: string
  template: string
  /** Condition de la page entière (normalisée). */
  visible: VisibleCondition
  onglet?: { icone?: string }
  /**
   * Contenu transmis au template. Les parties avec `visible` y portent leur
   * condition déjà normalisée (VisibleCondition).
   */
  data: unknown
  /** Nom du fichier, pour les messages d'erreur. */
  file: string
}

const EnvelopeSchema = z
  .object({
    url: z.string().min(1, 'url vide'),
    template: z.enum(TEMPLATE_NAMES, { message: `template inconnu (connus : ${TEMPLATE_NAMES.join(', ')})` }),
    visible: VisibleSchema,
    onglet: z.object({ icone: z.string().optional() }).strict().optional(),
    data: z.record(z.string(), z.unknown()),
  })
  .strict()

/**
 * Lit toutes les pages du dossier `pages/`. Refuse de démarrer, en listant
 * chaque problème avec son fichier, si une page est invalide.
 */
export function loadPages(dir: string, config: ScenarioConfig): PageDef[] {
  const pagesDir = join(dir, 'pages')
  let files: string[]
  try {
    files = readdirSync(pagesDir).filter((f) => /\.ya?ml$/.test(f)).sort()
  } catch {
    return [] // un scénario sans pages est possible
  }

  const roles = new Set(Object.keys(config.roles))
  const problems: string[] = []
  const pages: PageDef[] = []
  const fileByUrl = new Map<string, string>()

  for (const file of files) {
    const parsed = EnvelopeSchema.safeParse(readYaml(join(pagesDir, file)))
    if (!parsed.success) {
      problems.push(...describeIssues(parsed.error).map((line) => `${file} : ${line}`))
      continue
    }
    const raw = parsed.data
    const visible = normalizeVisible(raw.visible)

    // Sur une page, chaque règle doit dire QUI voit la page.
    if (visible.some((rule) => !rule.roles)) {
      problems.push(`${file} : visible : roles est obligatoire sur une page (sinon personne ne la voit)`)
    }
    for (const role of visible.flatMap((rule) => rule.roles ?? [])) {
      if (!roles.has(role)) problems.push(`${file} : visible : rôle inconnu « ${role} » (définis dans config.yaml : ${[...roles].join(', ')})`)
    }

    // Les parties de page avec `visible` : même vérification, et condition normalisée.
    const data = normalizeContent(raw.data, 'data', (path, message) => problems.push(`${file} : ${path} : ${message}`), roles)

    const other = fileByUrl.get(raw.url)
    if (other) problems.push(`${file} : url « ${raw.url} » déjà utilisée par ${other}`)
    else fileByUrl.set(raw.url, file)

    pages.push({
      url: raw.url,
      template: raw.template,
      visible,
      ...(raw.onglet && { onglet: raw.onglet }),
      data,
      file,
    })
  }

  if (problems.length > 0) throw new ScenarioError(pagesDir, problems)
  return pages
}

/**
 * Parcourt le contenu : vérifie chaque clé `visible` rencontrée et la remplace
 * par sa forme normalisée. Renvoie une copie du contenu.
 */
function normalizeContent(
  value: unknown,
  path: string,
  report: (path: string, message: string) => void,
  roles: Set<string>,
): unknown {
  if (Array.isArray(value)) {
    return value.map((item, i) => normalizeContent(item, `${path}[${i}]`, report, roles))
  }
  if (value === null || typeof value !== 'object') return value

  const result: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value)) {
    if (key !== 'visible') {
      result[key] = normalizeContent(child, `${path}.${key}`, report, roles)
      continue
    }
    const parsed = VisibleSchema.safeParse(child)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        report([`${path}.visible`, ...issue.path.map(String)].join('.'), issue.message)
      }
      continue
    }
    const condition = normalizeVisible(parsed.data)
    for (const role of condition.flatMap((rule) => rule.roles ?? [])) {
      if (!roles.has(role)) report(`${path}.visible`, `rôle inconnu « ${role} »`)
    }
    result.visible = condition
  }
  return result
}

/**
 * Vérifie que chaque `after` / `before` des pages (page entière et parties)
 * cite un nœud et une sortie qui existent dans le déroulé.
 * `outputs` : les sorties déclarées par chaque nœud (Engine.outputs()).
 */
export function checkPageReferences(pages: readonly PageDef[], outputs: Record<string, readonly string[]>): void {
  const problems: string[] = []

  for (const page of pages) {
    const conditions: VisibleCondition[] = [page.visible]
    collectConditions(page.data, conditions)

    for (const ref of conditions.flatMap((c) => c.flatMap((rule) => [...rule.after, ...rule.before]))) {
      const dot = ref.indexOf('.')
      const node = dot > 0 ? ref.slice(0, dot) : ref
      const output = dot > 0 ? ref.slice(dot + 1) : ''
      const declared = outputs[node]
      if (!declared) problems.push(`${page.file} : « ${ref} » : nœud inconnu « ${node} »`)
      else if (!declared.includes(output)) {
        problems.push(`${page.file} : « ${ref} » : le nœud ${node} n'a pas de sortie « ${output} » (sorties : ${declared.join(', ') || 'aucune'})`)
      }
    }
  }

  if (problems.length > 0) throw new ScenarioError('pages', [...new Set(problems)])
}

/** Les conditions `visible` (déjà normalisées) des parties de page. */
function collectConditions(value: unknown, into: VisibleCondition[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectConditions(item, into)
    return
  }
  if (value === null || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if (key === 'visible') into.push(child as VisibleCondition)
    else collectConditions(child, into)
  }
}
