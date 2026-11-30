/**
 * Le déroulé de chaque scénario, par nom de dossier de scenarios/.
 * Provisoire : remplacé par le scenario.yaml de chaque dossier à l'étape 5 du plan.
 */
import type { Scenario } from '../modules/timeline/index.js'
import { demoScenario } from './demo.js'
import { redTeamScenario } from './redTeam.js'

export const deroules: Record<string, Scenario> = {
  demo: demoScenario,
  scenario1_red_team: redTeamScenario,
}
