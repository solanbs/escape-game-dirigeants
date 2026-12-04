/**
 * Explications pour le tableau de bord du MJ : pour une page (et chacune de ses
 * parties conditionnelles) ou un nœud, qui le voit et sous quelle condition.
 * Fonctions pures et génériques : elles ne savent pas qu'elles servent au MJ.
 */
import type { PageExpliquee, PartieExpliquee, RegleExpliquee } from '@escape/shared'
import type { PageDef, VisibleCondition } from '../scenario-loader/index.js'

/**
 * Chaque règle d'une condition, avec son état actuel.
 * `inheritedRoles` : rôles de la page, pour une règle de partie sans `roles`.
 */
export function explainCondition(
  condition: VisibleCondition,
  fired: readonly string[],
  inheritedRoles: readonly string[] = [],
): RegleExpliquee[] {
  return condition.map((rule) => ({
    roles: [...(rule.roles ?? inheritedRoles)],
    after: rule.after,
    before: rule.before,
    etat: rule.before.some((o) => fired.includes(o))
      ? 'disparu'
      : rule.after.every((o) => fired.includes(o))
        ? 'visible'
        : 'a-venir',
  }))
}

/** Chaque page, et chacune de ses parties qui a sa propre condition `visible`. */
export function explainPages(pages: readonly PageDef[], fired: readonly string[]): PageExpliquee[] {
  return pages.map((page) => {
    const pageRoles = page.visible.flatMap((rule) => rule.roles ?? [])
    const parties: PartieExpliquee[] = []
    collectParts(page.data, 'data', (chemin, id, condition) =>
      parties.push({ chemin, ...(id && { id }), regles: explainCondition(condition, fired, pageRoles) }),
    )
    return { url: page.url, template: page.template, regles: explainCondition(page.visible, fired), parties }
  })
}

/** Parcourt le contenu et signale chaque partie qui porte une clé `visible` (déjà normalisée). */
function collectParts(
  value: unknown,
  path: string,
  found: (chemin: string, id: string | undefined, condition: VisibleCondition) => void,
): void {
  if (Array.isArray(value)) {
    value.forEach((item, i) => collectParts(item, `${path}[${i}]`, found))
    return
  }
  if (value === null || typeof value !== 'object') return
  const record = value as Record<string, unknown>
  if (record.visible) found(path, typeof record.id === 'string' ? record.id : undefined, record.visible as VisibleCondition)
  for (const [key, child] of Object.entries(record)) {
    if (key !== 'visible') collectParts(child, `${path}.${key}`, found)
  }
}
