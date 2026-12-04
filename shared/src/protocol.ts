/**
 * Protocole du moteur de jeu, partagé entre le serveur et le front.
 * Uniquement des types : aucune logique ici.
 */

// ---------------------------------------------------------------------------
// Rôles
// ---------------------------------------------------------------------------

/**
 * Rôle d'une tablette (master, ops…). Le rôle appartient à l'appareil, pas au joueur.
 * Les rôles sont définis dans le config.yaml de chaque scénario : le code n'en connaît aucun.
 * Le MJ n'est pas un rôle (il passe par le back-office).
 */
export type Role = string

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export type SessionStatus = 'lobby' | 'running' | 'paused' | 'ended'

/** Informations publiques d'une session (sans l'état du moteur). */
export type SessionInfo = {
  /** Ex. '2026-11-09_14h30_les-requins'. Présent dans toutes les lignes de log. */
  id: string
  teamName: string
  status: SessionStatus
  /** Code de la partie (4 caractères), à saisir par les joueurs pour la rejoindre. */
  code: string
  /** Scénario chargé : nom de son dossier dans scenarios/, et son titre. */
  scenarioId: string
  scenarioTitle: string
  createdAt: number
  startedAt: number | null
  endedAt: number | null
}

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------

/** Ce qu'une tablette envoie à l'ouverture du socket : `io({ auth })`. */
export type AuthPayload = { code: string; password: string } | { token: string }

/** Envoyé aux tablettes quand le MJ termine la partie : elles reviennent à l'écran de connexion. */
export type PartieTerminee = { message: string }

/** Places d'un rôle : combien de tablettes au maximum, combien sont connectées. */
export type PlacesRole = { max: number; connectes: number }

/**
 * `partie:etat` : envoyé à toutes les tablettes à chaque connexion, déconnexion
 * ou changement de statut. Sert à la salle d'attente (une silhouette par place).
 */
export type EtatPartie = {
  equipe: string
  statut: SessionStatus
  /** Par rôle, dans l'ordre de config.yaml. */
  roles: Record<string, PlacesRole>
}

/** Envoyé par le serveur juste après une connexion acceptée. */
export type Welcome = {
  role: string
  /** L'écran que le front doit afficher pour ce rôle (config.yaml). */
  ecran: string
  /** Jeton de reconnexion : à renvoyer dans `auth` après un redémarrage. */
  token: string
}

// ---------------------------------------------------------------------------
// Commandes (client → serveur)
// ---------------------------------------------------------------------------

/** Une commande vise toujours « l'entrée X du nœud Y ». */
export type Command = {
  node: string
  input: string
  payload?: unknown
}

export type CommandResult = {
  ok: boolean
  message?: string
}

// ---------------------------------------------------------------------------
// Vues (serveur → client)
// ---------------------------------------------------------------------------

/** Ce qu'un client voit d'un nœud du scénario. */
export type NodeView = {
  id: string
  /** Type de nœud (PasswordLock, App…) : le front choisit son composant avec. */
  type: string
  enabled: boolean
  data: unknown
}

/** Une page telle qu'envoyée à une tablette : filtrée pour son rôle, sans les clés `visible`. */
export type PageView = {
  url: string
  /** Nom du template qui affiche `data` côté front (Article, Linkedin…). */
  template: string
  onglet?: { icone?: string }
  data: unknown
}

/** `page:watch` : la tablette demande une page par son url. */
export type PageWatchRequest = { url: string }

/** Réponse directe à `page:watch`. `ok: false` = page introuvable (jamais « interdite »). */
export type PageWatchResult = { ok: true; page: PageView } | { ok: false }

/**
 * `page:update` : une page regardée par la tablette a changé (une partie est
 * apparue ou a disparu). `page: null` = elle n'est plus visible pour cette tablette.
 */
export type PageUpdate = { url: string; page: PageView | null }

/** État complet envoyé à un client, déjà filtré pour son rôle. */
export type ViewState = {
  role: Role
  session: SessionInfo | null
  nodes: NodeView[]
}

// ---------------------------------------------------------------------------
// Back-office du MJ (namespace Socket.IO /backoffice)
// ---------------------------------------------------------------------------

/** Ce que le back-office envoie à l'ouverture du socket. */
export type BackofficeAuth = { identifiant: string; motDePasse: string } | { token: string }

/** Envoyé au MJ après une connexion acceptée. */
export type BackofficeWelcome = { token: string }

/** Un scénario du dossier scenarios/, tel que le voit le MJ. */
export type ScenarioSummary = {
  /** Nom du dossier. */
  id: string
  titre: string
  /** Faux si un fichier du scénario contient une erreur : il ne peut pas être chargé. */
  valide: boolean
  erreurs: string[]
}

/** État complet du back-office, renvoyé au MJ après chaque changement. */
export type BackofficeState = {
  scenarios: ScenarioSummary[]
  partie: SessionInfo | null
  /** Places et tablettes connectées, par rôle (vide sans partie ouverte). */
  roles: Record<string, PlacesRole>
}

/** `bo:charger` : charger un scénario et ouvrir une partie. */
export type ChargerPartie = { scenario: string; equipe: string }
