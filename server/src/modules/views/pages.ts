/**
 * Ce qu'une tablette voit d'une page : la page entière si son rôle y a droit,
 * débarrassée des parties qu'elle ne doit pas (encore) voir et des clés `visible`.
 */
import type { PageView } from '@escape/shared'
import type { PageDef, VisibleCondition } from '../scenario-loader/index.js'
import { isVisible } from './visible.js'

/**
 * La page `url` pour ce rôle, ou `null` si elle n'existe pas ou n'est pas visible.
 * Les deux cas répondent pareil : la tablette ne peut pas savoir qu'une page existe.
 */
export function page(pages: readonly PageDef[], role: string, url: string, fired: readonly string[]): PageView | null {
  const def = pages.find((p) => p.url === url)
  if (!def || !isVisible(def.visible, role, fired)) return null

  const pageRoles = def.visible.flatMap((rule) => rule.roles ?? [])
  return {
    url: def.url,
    template: def.template,
    ...(def.onglet && { onglet: def.onglet }),
    data: filterContent(def.data, role, fired, pageRoles),
  }
}

/** Toutes les pages que ce rôle peut ouvrir en ce moment, filtrées comme `page`. */
export function visiblePages(pages: readonly PageDef[], role: string, fired: readonly string[]): PageView[] {
  return pages.flatMap((def) => page(pages, role, def.url, fired) ?? [])
}

/**
 * Parcourt le contenu à toutes les profondeurs : retire chaque partie dont la
 * condition `visible` est fausse, puis la clé `visible` elle-même.
 */
export function filterContent(value: unknown, role: string, fired: readonly string[], pageRoles: readonly string[]): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => partVisible(item, role, fired, pageRoles))
      .map((item) => filterContent(item, role, fired, pageRoles))
  }
  if (value === null || typeof value !== 'object') return value

  const result: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value)) {
    if (key === 'visible') continue
    if (!partVisible(child, role, fired, pageRoles)) continue
    result[key] = filterContent(child, role, fired, pageRoles)
  }
  return result
}

/** Une partie sans clé `visible` est toujours visible (si ce qui la contient l'est). */
function partVisible(value: unknown, role: string, fired: readonly string[], pageRoles: readonly string[]): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || !('visible' in value)) return true
  // Normalisée et vérifiée au démarrage par scenario-loader.
  return isVisible(value.visible as VisibleCondition, role, fired, pageRoles)
}
