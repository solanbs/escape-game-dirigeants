/**
 * Évaluation des conditions `visible` (docs/architecture.md, section 5.6).
 * Fonctions pures : elles ne connaissent que des noms de rôles et la liste
 * des sorties déclenchées.
 */
import type { VisibleCondition, VisibleRule } from '../scenario-loader/index.js'

/**
 * Vrai si au moins une règle est vraie pour ce rôle.
 * `inheritedRoles` : rôles de la page, utilisés par une règle sans `roles`.
 */
export function isVisible(
  condition: VisibleCondition,
  role: string,
  fired: readonly string[],
  inheritedRoles?: readonly string[],
): boolean {
  return condition.some((rule) => ruleMatches(rule, role, fired, inheritedRoles))
}

function ruleMatches(
  rule: VisibleRule,
  role: string,
  fired: readonly string[],
  inheritedRoles?: readonly string[],
): boolean {
  const roles = rule.roles ?? inheritedRoles
  if (roles && !roles.includes(role)) return false
  if (!rule.after.every((output) => fired.includes(output))) return false
  if (rule.before.some((output) => fired.includes(output))) return false
  return true
}
