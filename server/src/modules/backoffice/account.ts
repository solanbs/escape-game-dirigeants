/**
 * Le compte du MJ, pour se connecter au back-office.
 *
 * - Identifiant : `mj`.
 * - Mot de passe : GM_PASSWORD, dans le .env (obligatoire). Sans lui, le serveur
 *   refuse de démarrer : personne ne pourrait ouvrir de partie.
 * Le mot de passe n'est jamais écrit dans les logs.
 */
import { timingSafeEqual } from 'node:crypto'

export const GM_LOGIN = 'mj'

export type GmAccount = {
  identifiant: string
  /** Vrai si l'identifiant et le mot de passe sont les bons (comparaison à temps constant). */
  check(identifiant: string, motDePasse: string): boolean
}

/** Erreur de configuration du compte MJ : le serveur refuse de démarrer. */
export class GmAccountError extends Error {}

export function createGmAccount(password: string | undefined): GmAccount {
  const secret = password?.trim()
  if (!secret) {
    throw new GmAccountError('GM_PASSWORD manquant : définir le mot de passe du MJ dans le fichier .env (voir .env.example)')
  }

  const expected = Buffer.from(`${GM_LOGIN}\n${secret}`)
  return {
    identifiant: GM_LOGIN,
    check(identifiant, motDePasse) {
      const given = Buffer.from(`${identifiant}\n${motDePasse}`)
      return given.length === expected.length && timingSafeEqual(given, expected)
    },
  }
}
