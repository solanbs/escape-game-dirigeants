/**
 * Protocole du moteur de jeu, partagé entre le serveur et le front.
 * Uniquement des types : aucune logique ici.
 */
import type { JournalTypeJoueur, PourJournal } from './journal/index.js'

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
  /** Identifiant de cette tablette (« ops-2 »), stable : le MJ l'utilise pour lui envoyer un indice. */
  tablette: string
  /**
   * Heure du serveur à l'envoi (epoch ms). Les comptes à rebours donnent leur fin en
   * heure du serveur : la tablette corrige son horloge avec (heureServeur − Date.now()).
   */
  heureServeur: number
}

// ---------------------------------------------------------------------------
// Commandes (client → serveur)
// ---------------------------------------------------------------------------

/**
 * Une commande vise toujours « l'entrée X du nœud Y ». C'est le SEUL message
 * qu'une application envoie au serveur, quelle qu'elle soit (navigateur,
 * champ de saisie, courrier, shell…). Deux sortes d'entrées :
 *   - une action change la partie (`submit`, `send`…) et peut la faire avancer ;
 *   - une lecture demande quelque chose sans rien changer (le navigateur :
 *     `open` une page, `search` dans le faux Google). La tablette suit ensuite
 *     sa dernière lecture de chaque entrée : si la réponse change, `app:update`.
 */
export type Command = {
  node: string
  input: string
  payload?: unknown
}

/** Réponse à une commande. `data` : ce que la tablette a demandé (une page, des résultats…). */
export type CommandResult = {
  ok: boolean
  message?: string
  data?: unknown
}

/**
 * `app:update` : la réponse à une lecture suivie par la tablette a changé
 * (une partie de page apparaît, une page disparaît, un résultat de recherche
 * se débloque…). `payload` : celui de la lecture, pour savoir laquelle.
 */
export type AppUpdate = {
  node: string
  input: string
  payload?: unknown
  result: CommandResult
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

// --- Le navigateur (nœud App, app: Browser) : ses deux lectures -------------

/** `open` : une page par son url. Réponse : `data` = PageView ; `ok: false` = introuvable (jamais « interdite »). */
export type DemandePage = { url: string }

/** `search` : une saisie dans le faux Google. Réponse : `data` = RechercheResult. */
export type Recherche = { query: string }
/** Un résultat du faux Google ; `url` est celle d'une page à ouvrir avec `open`. */
export type ResultatRecherche = { url: string; title: string; snippet: string }
/** Les résultats (vide = « Aucun résultat »). Les mots-clés ne quittent jamais le serveur. */
export type RechercheResult = { results: ResultatRecherche[] }

/**
 * `view` : tout ce qu'une tablette voit de la partie, déjà filtré pour son rôle.
 * Envoyée à la connexion, puis chaque fois qu'elle change, quelle qu'en soit la
 * cause (action d'un joueur, du MJ, de l'IoT, du temps).
 */
export type ViewState = {
  role: Role
  /** Écran de ce rôle (config.yaml), ex. « bureau ». */
  ecran: string
  session: SessionInfo | null
  /** Les nœuds actifs que ce rôle voit (champs de saisie, applications…). */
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

/**
 * Une règle `visible`, expliquée pour le tableau de bord du MJ.
 * `etat` : « visible » (ses conditions sont remplies), « a-venir » (il manque
 * une sortie de `after`), « disparu » (une sortie de `before` a été déclenchée).
 */
export type RegleExpliquee = {
  roles: string[]
  after: string[]
  before: string[]
  etat: 'visible' | 'a-venir' | 'disparu'
}

/** Une partie de page qui a sa propre condition `visible`. */
export type PartieExpliquee = {
  /** Où elle est dans la page, ex. « data.activite[2] ». */
  chemin: string
  id?: string
  regles: RegleExpliquee[]
}

/** Une page, avec qui la voit et sous quelle condition. */
export type PageExpliquee = {
  url: string
  template: string
  regles: RegleExpliquee[]
  parties: PartieExpliquee[]
}

/** Un nœud tel que le voit le MJ : tout, y compris sa config (réponses comprises). */
export type NoeudMJ = {
  id: string
  type: string
  enabled: boolean
  /** État interne du nœud (ex. { solved, attempts }). */
  etat: unknown
  config: unknown
  allow: string[]
  visibilite: RegleExpliquee[]
  /** Entrées et sorties, pour `bo:force`. */
  entrees: string[]
  sorties: string[]
}

/** Un indice préparé (indices/*.yml), tel que le voit le MJ. */
export type IndiceMJ = {
  id: string
  type: JournalTypeJoueur
  /** Destinataires proposés par défaut. */
  pour: PourJournal
  notifier: boolean
  data: unknown
  /** Utile maintenant ? (condition `utile` du fichier : after / before) */
  utile: boolean
}

/** Le tableau de bord du MJ : tout le scénario et où en est la partie. */
export type TableauDeBord = {
  /** Sorties déjà déclenchées, dans l'ordre. */
  fired: string[]
  noeuds: NoeudMJ[]
  pages: PageExpliquee[]
  indices: IndiceMJ[]
  /** Temps de partie écoulé (ms, pauses exclues). */
  tempsDeJeuMs: number
  /** Les réveils en attente (comptes à rebours, délais), du plus proche au plus lointain. */
  minuteurs: MinuteurMJ[]
}

/** Un réveil en attente : `noeud.entree` sera appelée dans `restantMs` ms de partie. */
export type MinuteurMJ = { noeud: string; entree: string; restantMs: number }

/** Une tablette de la partie, pour viser une seule tablette avec un indice. */
export type TabletteMJ = {
  /** Identifiant stable, même après une reconnexion (ex. « ops-2 »). */
  id: string
  role: string
  connectee: boolean
}

/** État complet du back-office, renvoyé au MJ après chaque changement. */
export type BackofficeState = {
  scenarios: ScenarioSummary[]
  partie: SessionInfo | null
  /** Places et tablettes connectées, par rôle (vide sans partie ouverte). */
  roles: Record<string, PlacesRole>
  /** Le tableau de bord (null sans partie ouverte). */
  tableau: TableauDeBord | null
  /** Les tablettes de la partie, connectées ou non. */
  tablettes: TabletteMJ[]
}

/**
 * `bo:indice` : envoyer un indice préparé (`indice`, éventuellement modifié) ou
 * une entrée écrite à la main (`type` + `data`). Le serveur répond { ok, message }.
 */
export type EnvoyerIndice = {
  /** Id d'un indice de indices/*.yml ; absent = écrit à la main. */
  indice?: string
  type?: JournalTypeJoueur
  /** Remplace le `data` de l'indice préparé (champ par champ). */
  data?: Record<string, unknown>
  /** Remplace les destinataires proposés. */
  pour?: PourJournal
  notifier?: boolean
}

/** `bo:force` : déclencher une entrée d'un nœud (avec une valeur), ou directement une de ses sorties. */
export type Forcer = { node: string; input: string; payload?: unknown } | { node: string; output: string }

/** `bo:seeAs` : ce que reçoit exactement une tablette de ce rôle. */
export type VoirComme = { role: string }

/** Réponse à `bo:seeAs` : la vue du rôle et les pages qu'il peut ouvrir. */
export type VoirCommeResult = { ok: true; vue: ViewState; pages: PageView[] } | { ok: false; message: string }

/** `bo:charger` : charger un scénario et ouvrir une partie. */
export type ChargerPartie = { scenario: string; equipe: string }
