/**
 * Module scenario-loader : lit le dossier de scénario et refuse un scénario
 * qui contient une erreur. Seule porte d'entrée du module.
 *
 * Lu : config.yaml, scenario.yaml (déroulé), pages/, indices/ et search.yaml.
 */
import type { ScenarioConfig } from './config.js'
import { loadConfig } from './config.js'
import type { Deroule } from './deroule.js'
import { checkDerouleReferences, loadDeroule } from './deroule.js'
import type { IndiceDef } from './indices.js'
import { checkIndiceReferences, loadIndices } from './indices.js'
import type { PageDef } from './pages.js'
import { checkPageReferences, loadPages } from './pages.js'
import type { SearchDef } from './search.js'
import { loadSearch } from './search.js'

export type { RoleConfig, ScenarioConfig } from './config.js'
export type { Deroule, NodeDecl } from './deroule.js'
export type { IndiceDef } from './indices.js'
export type { PageDef } from './pages.js'
export type { Keyword, SearchDef } from './search.js'
export { normalizeSearch } from './search.js'
export { JOURNAL_DATA, PourSchema, rolesOf } from './journal.js'
export type { VisibleCondition, VisibleRule } from './visible.js'
export { ScenarioError } from './errors.js'
export { MEDIAS_URL } from './medias.js'
export { checkDerouleReferences, checkIndiceReferences, checkPageReferences, loadConfig, loadDeroule, loadIndices, loadPages, loadSearch }

export type LoadedScenario = {
  config: ScenarioConfig
  deroule: Deroule
  pages: PageDef[]
  indices: IndiceDef[]
  searches: SearchDef[]
}

/**
 * Lit et vérifie tout le dossier de scénario (forme des fichiers, rôles cités).
 * Restent à faire avec le moteur : checkDerouleReferences, checkPageReferences, checkIndiceReferences.
 */
export function loadScenario(dir: string): LoadedScenario {
  const config = loadConfig(dir)
  const pages = loadPages(dir, config)
  return { config, deroule: loadDeroule(dir, config), pages, indices: loadIndices(dir, config), searches: loadSearch(dir, pages) }
}
