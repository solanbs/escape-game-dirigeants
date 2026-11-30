/**
 * Les scénarios disponibles (dossiers de scenarios/) et leur chargement.
 *
 * Le MJ choisit un scénario dans le back-office : on le lit et on le vérifie
 * À CE MOMENT-LÀ (une modification des YAML est donc prise en compte sans
 * redémarrer). Un scénario invalide ne peut pas être chargé ; ses erreurs
 * sont montrées au MJ et dans les logs.
 */
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ScenarioSummary } from '@escape/shared'
import {
  checkPageReferences,
  loadScenario,
  ScenarioError,
  type PageDef,
  type ScenarioConfig,
} from '../scenario-loader/index.js'
import { createEngine, registry, type Engine, type Scenario } from '../timeline/index.js'

/** Un scénario chargé, prêt à jouer. */
export type LoadedGame = {
  scenarioId: string
  title: string
  config: ScenarioConfig
  pages: readonly PageDef[]
  engine: Engine
}

export type GameLoader = {
  /** Tous les dossiers de scénario, valides ou non. */
  list(): ScenarioSummary[]
  /** Charge un scénario ; lève une ScenarioError s'il est invalide ou inconnu. */
  load(scenarioId: string): LoadedGame
}

/** Un nom de dossier acceptable : pas de « .. », pas de « / ». */
const SCENARIO_ID = /^[A-Za-z0-9_-]+$/

/**
 * @param root     dossier qui contient les scénarios (scenarios/)
 * @param deroules le déroulé (nœuds + liens) de chaque scénario, en TypeScript
 *                 tant que scenario.yaml n'existe pas (étape 5 du plan)
 */
export function createGameLoader(root: string, deroules: Record<string, Scenario>): GameLoader {
  function load(scenarioId: string): LoadedGame {
    const dir = join(root, scenarioId)
    if (!SCENARIO_ID.test(scenarioId) || !isDirectory(dir)) {
      throw new ScenarioError(scenarioId, ['scénario inconnu'])
    }
    // Les fichiers du dossier d'abord : ce sont eux que l'équipe scénario corrige.
    const { config, pages } = loadScenario(dir)

    const deroule = deroules[scenarioId]
    if (!deroule) {
      throw new ScenarioError(scenarioId, ['pas de déroulé pour ce scénario (scenario.yaml arrive à l’étape 5 du plan)'])
    }
    let engine: Engine
    try {
      engine = createEngine(deroule, registry)
    } catch (err) {
      throw new ScenarioError(`${scenarioId} (déroulé)`, [(err as Error).message])
    }
    checkPageReferences(pages, engine.outputs())
    return { scenarioId, title: deroule.title, config, pages, engine }
  }

  return {
    load,

    list() {
      let ids: string[]
      try {
        ids = readdirSync(root).filter((id) => SCENARIO_ID.test(id) && isDirectory(join(root, id))).sort()
      } catch {
        return []
      }
      return ids.map((id) => {
        try {
          const game = load(id)
          return { id, titre: game.title, valide: true, erreurs: [] }
        } catch (err) {
          // Chemins relatifs au dossier des scénarios : plus lisibles pour le MJ.
          const text = err instanceof ScenarioError ? err.message.replaceAll(`${root}/`, '') : String(err)
          const erreurs = text.split('\n').map((l) => l.trim()).filter(Boolean)
          return { id, titre: id, valide: false, erreurs }
        }
      })
    },
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}
