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
  checkDerouleReferences,
  checkIndiceReferences,
  checkPageReferences,
  loadScenario,
  ScenarioError,
  type IndiceDef,
  type PageDef,
  type ScenarioConfig,
  type SearchDef,
} from '../scenario-loader/index.js'
import { createEngine, EngineError, registry, type Engine } from '../timeline/index.js'

/** Un scénario chargé, prêt à jouer. */
export type LoadedGame = {
  scenarioId: string
  title: string
  config: ScenarioConfig
  pages: readonly PageDef[]
  indices: readonly IndiceDef[]
  /** Les recherches du faux Google (search.yaml), mots-clés déjà préparés. */
  searches: readonly SearchDef[]
  engine: Engine
}

export type GameLoader = {
  /** Tous les dossiers de scénario, valides ou non. */
  list(): ScenarioSummary[]
  /** Charge un scénario ; lève une ScenarioError s'il est invalide ou inconnu. */
  load(scenarioId: string): LoadedGame
  /**
   * Le dossier des images d'un scénario (`assets/`), servi sous MEDIAS_URL ;
   * null si le nom n'est pas un nom de scénario acceptable.
   */
  assetsDir(scenarioId: string): string | null
}

/** Un nom de dossier acceptable : pas de « .. », pas de « / ». */
const SCENARIO_ID = /^[A-Za-z0-9_-]+$/

/**
 * @param root dossier qui contient les scénarios (scenarios/) : un sous-dossier
 *             par scénario, avec config.yaml, scenario.yaml et pages/
 */
export function createGameLoader(root: string): GameLoader {
  function load(scenarioId: string): LoadedGame {
    const dir = join(root, scenarioId)
    if (!SCENARIO_ID.test(scenarioId) || !isDirectory(dir)) {
      throw new ScenarioError(scenarioId, ['scénario inconnu'])
    }
    // 1. La forme des fichiers et les rôles cités (scenario-loader).
    const { config, deroule, pages, indices, searches } = loadScenario(dir)

    // 2. Le moteur vérifie les types de nœuds, leurs configs et les liens.
    let engine: Engine
    try {
      engine = createEngine({ id: scenarioId, ...deroule }, registry)
    } catch (err) {
      if (err instanceof EngineError) throw new ScenarioError(join(dir, 'scenario.yaml'), err.problems)
      throw err
    }

    // 3. Les sorties citées (after / before, journal:, utile) existent.
    checkDerouleReferences(dir, deroule, engine.outputs())
    checkPageReferences(pages, engine.outputs())
    checkIndiceReferences(indices, engine.outputs())
    return { scenarioId, title: deroule.title, config, pages, indices, searches, engine }
  }

  return {
    load,

    assetsDir(scenarioId) {
      return SCENARIO_ID.test(scenarioId) ? join(root, scenarioId, 'assets') : null
    },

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
