/**
 * Module scenario-loader : lit le dossier de scénario et refuse de démarrer
 * s'il contient une erreur. Seule porte d'entrée du module.
 *
 * Lu aujourd'hui : config.yaml (étape 1) et pages/ (étape 2).
 * À venir : scenario.yaml (étape 5), indices/ (étape 7), search.yaml (étape 9).
 */
import type { ScenarioConfig } from './config.js'
import { loadConfig } from './config.js'
import type { PageDef } from './pages.js'
import { checkPageReferences, loadPages } from './pages.js'

export type { RoleConfig, ScenarioConfig } from './config.js'
export type { PageDef } from './pages.js'
export type { VisibleCondition, VisibleRule } from './visible.js'
export { ScenarioError } from './errors.js'
export { checkPageReferences, loadConfig, loadPages }

export type LoadedScenario = {
  config: ScenarioConfig
  pages: PageDef[]
}

/** Lit et vérifie tout le dossier de scénario. */
export function loadScenario(dir: string): LoadedScenario {
  const config = loadConfig(dir)
  return { config, pages: loadPages(dir, config) }
}
