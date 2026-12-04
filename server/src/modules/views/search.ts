/**
 * Le faux Google, seul moteur de recherche du jeu (docs/architecture.md, section 5.3).
 * Fonction pure : la session lui passe les recherches, les pages et l'état.
 *
 * 1. la saisie est normalisée comme les mots-clés (minuscules, sans accents…) ;
 * 2. un mot-clé correspond si tous ses mots sont dans la saisie, dans n'importe
 *    quel ordre (un pluriel en -s ou -x est accepté), ou si son expression régulière
 *    trouve la saisie normalisée ;
 * 3. la recherche la plus précise gagne : celle dont le mot-clé reconnu a le plus
 *    de mots (une expression régulière compte pour un), puis la première du fichier ;
 * 4. seuls les résultats dont la page est visible pour le rôle sont renvoyés ; si
 *    aucun ne l'est, on passe à la recherche suivante (comme un vrai moteur, qui
 *    montre autre chose plutôt que rien).
 */
import type { ResultatRecherche } from '@escape/shared'
import { normalizeSearch, type Keyword, type PageDef, type SearchDef } from '../scenario-loader/index.js'
import { page } from './pages.js'

/** « offres » et « offre », « bureaux » et « bureau » : même mot. */
const singular = (word: string) => (word.length > 3 && /[sx]$/.test(word) ? word.slice(0, -1) : word)

/** Combien de mots le mot-clé a reconnus dans la saisie (0 = ne correspond pas). */
function score(keyword: Keyword, normalized: string, words: Set<string>): number {
  if ('regex' in keyword) return keyword.regex.test(normalized) ? 1 : 0
  return keyword.words.every((w) => words.has(w) || words.has(singular(w))) ? keyword.words.length : 0
}

export function search(
  searches: readonly SearchDef[],
  pages: readonly PageDef[],
  query: string,
  role: string,
  fired: readonly string[],
): ResultatRecherche[] {
  const normalized = normalizeSearch(query)
  if (!normalized) return []
  const words = new Set(normalized.split(' ').flatMap((w) => [w, singular(w)]))

  const candidates = searches
    .map((s, index) => ({ s, index, score: Math.max(0, ...s.keywords.map((k) => score(k, normalized, words))) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)

  for (const { s } of candidates) {
    const visibles = s.results.filter((r) => page(pages, role, r.url, fired) !== null)
    if (visibles.length > 0) return visibles.map(({ url, title, snippet }) => ({ url, title, snippet }))
  }
  return []
}
