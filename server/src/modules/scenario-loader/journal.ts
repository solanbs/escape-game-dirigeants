/**
 * Ce que le scénario et le MJ peuvent écrire dans le journal : la forme du
 * `data` de chaque type d'entrée et les destinataires (`pour`).
 * Types : shared/src/journal/. Utilisé pour les YAML (journal:, indices/) et
 * par le back-office (indices envoyés par le MJ).
 */
import { z } from 'zod'
import type { JournalTypeJoueur } from '@escape/shared'

const texte = z.string().trim().min(1, 'texte vide')

/** Forme du `data` de chaque type d'entrée qu'un joueur peut recevoir. */
export const JOURNAL_DATA: Record<JournalTypeJoueur, z.ZodType<Record<string, unknown>>> = {
  indice: z.object({ titre: z.string().trim().min(1).optional(), texte }).strict(),
  message: z.object({ de: z.string().trim().min(1).optional(), texte }).strict(),
  scenario: z.object({ texte }).strict(),
}

const roles = z.array(z.string().min(1)).min(1, 'au moins un rôle')

/** Destinataires écrits dans un YAML : tous les joueurs, ou des rôles. */
export const PourYamlSchema = z.union([
  z.object({ tous: z.literal(true) }).strict(),
  z.object({ roles }).strict(),
])

/** Destinataires choisis par le MJ : en plus, une tablette précise. */
export const PourSchema = z.union([
  z.object({ tous: z.literal(true) }).strict(),
  z.object({ roles }).strict(),
  z.object({ tablette: z.string().min(1) }).strict(),
])

/** Les rôles cités par un `pour` (vide pour « tous » ou une tablette). */
export function rolesOf(pour: z.infer<typeof PourSchema>): string[] {
  return 'roles' in pour ? pour.roles : []
}
