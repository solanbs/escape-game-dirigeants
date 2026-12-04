/**
 * Le journal : une seule liste par partie, de tout ce qui se passe
 * (docs/architecture.md, section 7). Chaque type d'entrée a la forme de son
 * `data`, et côté front un template (client/src/journal/), comme les pages.
 *
 * Par défaut une entrée n'est vue que par le MJ. Les joueurs ne voient que les
 * entrées qui leur sont adressées (`pour`), sans jamais voir le `pour` lui-même.
 */

// ---------------------------------------------------------------------------
// Types d'entrée que les joueurs peuvent recevoir
// ---------------------------------------------------------------------------

/** Un indice du MJ, préparé (indices/*.yml) ou écrit sur le moment. */
export type IndiceData = { titre?: string; texte: string }

/** Un message écrit par le MJ, signé par un personnage (« Le commanditaire »…). */
export type MessageData = { de?: string; texte: string }

/** Une entrée écrite par le scénario (clé `journal:` d'un nœud). `{heure}` y est déjà remplacé. */
export type ScenarioData = { texte: string }

/** Les types qu'un joueur peut recevoir, et la forme de leur `data`. */
export type JournalJoueurData = {
  indice: IndiceData
  message: MessageData
  scenario: ScenarioData
}

/** Types qu'on peut adresser aux joueurs (scénario, indices, MJ). */
export const JOURNAL_TYPES_JOUEURS = ['indice', 'message', 'scenario'] as const
export type JournalTypeJoueur = (typeof JOURNAL_TYPES_JOUEURS)[number]

// ---------------------------------------------------------------------------
// Types réservés au MJ (la mécanique du jeu, jamais chez les joueurs)
// ---------------------------------------------------------------------------

export type JournalMJData = {
  /** Une action qui a fait tourner le moteur : qui, quoi, la réponse, et chaque signal. */
  signal: { de: string; commande: string; ok: boolean; message?: string; trace: string[] }
  /** Une action refusée avant d'entrer dans le moteur (droits, partie pas lancée…). */
  refus: { de: string; commande: string; message: string }
  /** La partie change de statut. */
  session: { statut: string }
  /** Ce que le MJ a fait (« indice alarme-1 → tous »). */
  mj: { texte: string }
  /** Une recherche dans le faux Google (utile au MJ pour voir où bloquent les joueurs). */
  recherche: { de: string; saisie: string; resultats: number }
}

// ---------------------------------------------------------------------------
// Les entrées
// ---------------------------------------------------------------------------

/** À qui s'adresse une entrée. Absent = MJ seul. */
export type PourJournal = { tous: true } | { roles: string[] } | { tablette: string }

/** Une entrée telle que la garde le serveur et que la voit le MJ. */
export type JournalEntry = {
  /** Ex. « j-41 », unique dans la partie. */
  id: string
  at: number
  type: string
  data: unknown
  pour?: PourJournal
  /** Affichée aussi à l'écran des destinataires à son arrivée. */
  notifier: boolean
}

/**
 * Une entrée telle que la reçoit une tablette (`journal`, `journal:add`) :
 * sans `pour`, la tablette sait seulement qu'elle la concerne.
 */
export type JournalVue = {
  id: string
  at: number
  type: JournalTypeJoueur
  data: unknown
  notifier: boolean
}
