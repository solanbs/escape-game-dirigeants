/**
 * Lecture et vérification de search.yaml : les recherches du faux Google
 * (docs/architecture.md, section 5.3 ; écriture : docs/format_pages.md).
 * Le fichier est facultatif : sans lui, le faux Google ne trouve rien.
 *
 * Les mots-clés sont préparés une fois pour toutes ici (normalisés, ou
 * expressions régulières compilées). Ils ne quittent jamais le serveur.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { PageDef } from './pages.js'
import { ScenarioError } from './errors.js'
import { describeIssues, readYaml } from './yaml.js'

/** Un mot-clé prêt à comparer : des mots (dans n'importe quel ordre) ou une expression régulière. */
export type Keyword =
  | { text: string; words: string[] }
  | { text: string; regex: RegExp }

/** Une recherche de search.yaml, préparée. */
export type SearchDef = {
  keywords: Keyword[]
  results: { url: string; title: string; snippet: string }[]
}

const texte = z.string().trim().min(1, 'texte vide')

const SearchSchema = z.array(
  z
    .object({
      query: z.array(texte).min(1, 'au moins un mot-clé'),
      results: z.array(z.object({ url: texte, title: texte, snippet: z.string().default('') }).strict()).min(1, 'au moins un résultat'),
    })
    .strict(),
)

/**
 * La normalisation, appliquée aux mots-clés comme à la saisie du joueur :
 * minuscules, sans accents, sans apostrophes ni tirets (« Prud'hommes » → « prudhommes »),
 * le reste de la ponctuation remplacé par des espaces, espaces multiples réduits.
 */
export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/['’‘`´\-‐‑–—]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function loadSearch(dir: string, pages: readonly PageDef[]): SearchDef[] {
  const file = join(dir, 'search.yaml')
  if (!existsSync(file)) return []

  const parsed = SearchSchema.safeParse(readYaml(file) ?? [])
  if (!parsed.success) throw new ScenarioError(file, describeIssues(parsed.error))

  const urls = new Set(pages.map((p) => p.url))
  const problems: string[] = []
  const searches = parsed.data.map((raw, i) => {
    const where = `recherche n°${i + 1} (« ${raw.query[0]} »)`
    const keywords: Keyword[] = []
    for (const text of raw.query) {
      const regex = /^\/(.+)\/$/.exec(text)
      if (regex) {
        try {
          keywords.push({ text, regex: new RegExp(regex[1]!, 'u') })
        } catch (err) {
          problems.push(`${where} : expression régulière invalide ${text} (${(err as Error).message})`)
        }
        continue
      }
      const words = normalizeSearch(text).split(' ').filter(Boolean)
      if (words.length === 0) problems.push(`${where} : mot-clé vide après normalisation « ${text} »`)
      else keywords.push({ text, words })
    }
    for (const result of raw.results) {
      if (!urls.has(result.url)) problems.push(`${where} : aucune page n'a l'url « ${result.url} »`)
    }
    return { keywords, results: raw.results }
  })

  if (problems.length > 0) throw new ScenarioError(file, problems)
  return searches
}
