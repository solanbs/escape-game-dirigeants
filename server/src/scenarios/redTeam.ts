/**
 * Déroulé PROVISOIRE du scénario Carbona Racing Team (scenarios/scenario1_red_team).
 *
 * Il ne contient pour l'instant que le navigateur, pour pouvoir charger le
 * scénario, se connecter et lire ses pages. Les énigmes (alarme, porte, session,
 * exfiltration) arriveront avec scenario.yaml (étape 5 du plan), écrit par
 * l'équipe scénario : ce fichier sera alors supprimé.
 */
import { App, node, type Scenario } from '../modules/timeline/index.js'

export const redTeamScenario: Scenario = {
  id: 'scenario1_red_team',
  title: 'Carbona Racing Team (red team)',

  nodes: {
    browser: node(App, {
      config: { title: 'Navigateur', app: 'Browser' },
      visibleTo: ['master', 'ops'],
    }),
  },

  links: [],
}
