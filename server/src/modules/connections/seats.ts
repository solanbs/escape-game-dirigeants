/**
 * Les places des tablettes, sans réseau (testable seul).
 *
 * - Un mot de passe donne un rôle (config.yaml).
 * - Une place = une tablette connectée. Au-delà de `joueurs.max`, refus.
 * - Une connexion acceptée reçoit un jeton. Avec ce jeton, la tablette retrouve
 *   son rôle après un redémarrage, sans repasser par la limite.
 * - Chaque tablette a un identifiant lisible et stable (« ops-2 »), qui suit son
 *   jeton : le MJ s'en sert pour lui adresser un indice. Ce n'est pas un secret.
 * - Les tablettes déjà venues (`known`, sauvegardées par la session) gardent leur
 *   jeton après un redémarrage du serveur ; chaque nouvelle est signalée (`onNew`).
 */
import { randomUUID } from 'node:crypto'
import type { ScenarioConfig } from '../scenario-loader/index.js'

export type SeatResult =
  | { ok: true; role: string; token: string; tablette: string }
  | { ok: false; error: string }

export type Seats = {
  /** Première connexion : le mot de passe d'un rôle. */
  login(password: string): SeatResult
  /** Reconnexion : un jeton déjà donné par `login`. */
  resume(token: string): SeatResult
  /** Une connexion s'est fermée. Le jeton reste valable pour revenir. */
  leave(token: string): void
  /** Nombre de tablettes connectées par rôle. */
  connected(): Record<string, number>
  /** Toutes les tablettes venues dans cette partie, connectées ou non, dans l'ordre d'arrivée. */
  tablets(): { id: string; role: string; connectee: boolean }[]
}

/** Une tablette déjà venue : son jeton, son rôle, son identifiant. */
export type KnownTablet = { token: string; role: string; id: string }

export function createSeats(
  config: ScenarioConfig,
  options: { known?: readonly KnownTablet[]; onNew?: (tablet: KnownTablet) => void } = {},
): Seats {
  /** jeton → rôle (tous les jetons donnés depuis le démarrage). */
  const roleOf = new Map<string, string>()
  /** jeton → nombre de connexions ouvertes avec ce jeton. */
  const openSockets = new Map<string, number>()
  /** jeton → identifiant de la tablette (« ops-2 »). */
  const tabletOf = new Map<string, string>()
  for (const t of options.known ?? []) {
    // Un rôle retiré de config.yaml depuis : ses tablettes ne peuvent plus revenir.
    if (!config.roles[t.role]) continue
    roleOf.set(t.token, t.role)
    tabletOf.set(t.token, t.id)
  }

  /** Nombre de tablettes connectées pour un rôle (un jeton = une tablette). */
  function countConnected(role: string): number {
    let n = 0
    for (const [token, count] of openSockets) if (count > 0 && roleOf.get(token) === role) n++
    return n
  }

  function open(token: string) {
    openSockets.set(token, (openSockets.get(token) ?? 0) + 1)
  }

  return {
    login(password) {
      const role = Object.entries(config.roles).find(([, r]) => r.motDePasse === password)?.[0]
      if (!role) return { ok: false, error: 'mot de passe inconnu' }

      const max = config.roles[role]!.joueurs.max
      if (countConnected(role) >= max) return { ok: false, error: 'nombre maximum de joueurs atteint' }

      const token = randomUUID()
      const number = [...roleOf.values()].filter((r) => r === role).length + 1
      roleOf.set(token, role)
      tabletOf.set(token, `${role}-${number}`)
      options.onNew?.({ token, role, id: `${role}-${number}` })
      open(token)
      return { ok: true, role, token, tablette: tabletOf.get(token)! }
    },

    resume(token) {
      const role = roleOf.get(token)
      if (!role) return { ok: false, error: 'jeton inconnu' }
      open(token)
      return { ok: true, role, token, tablette: tabletOf.get(token)! }
    },

    leave(token) {
      const count = openSockets.get(token) ?? 0
      if (count <= 1) openSockets.delete(token)
      else openSockets.set(token, count - 1)
    },

    connected() {
      return Object.fromEntries(Object.keys(config.roles).map((role) => [role, countConnected(role)]))
    },

    tablets() {
      return [...roleOf].map(([token, role]) => ({
        id: tabletOf.get(token)!,
        role,
        connectee: (openSockets.get(token) ?? 0) > 0,
      }))
    },
  }
}
