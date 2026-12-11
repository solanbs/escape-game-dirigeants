/**
 * Types communs à plusieurs templates de page.
 *
 * Ce ne sont PAS des blocs : ils n'ont pas de champ `type` et ne vont pas
 * dans un `corps:`. Chaque template les utilise directement dans ses propres
 * champs, par exemple `publications: Publication[]` dans Facebook.
 *
 *   Conditionnel  → tout élément qui peut apparaître en cours de partie (blocs compris)
 *   Publication   → Facebook (publications), LinkedIn (activite)
 *   Commentaire   → sous une Publication
 *   Message       → forum (messages)
 */

/**
 * Condition de visibilité, écrite dans les YAML (docs/architecture.md, section 5.6).
 * Lue par le serveur, qui la RETIRE avant d'envoyer la page : le template ne la voit jamais.
 */
export type VisibleRule = {
  /** Rôles qui voient l'élément. Absent sur une partie de page = mêmes rôles que la page. */
  roles?: string[]
  /** Apparaît quand cette ou ces sorties de nœud ont été déclenchées, ex. "mailDavid.sent". */
  after?: string | string[]
  /** Disparaît quand cette ou ces sorties ont été déclenchées. */
  before?: string | string[]
}

/** Une règle, ou une liste de règles (il suffit qu'une soit vraie). */
export type Visible = VisibleRule | VisibleRule[]

/**
 * Champs d'un élément qui peut apparaître en cours de partie (blocs compris).
 */
export type Conditionnel = {
  /** Identifiant stable ; obligatoire si l'élément a un `visible` (sert de :key côté Vue). */
  id?: string
  /** Qui voit l'élément, et quand. Retiré par le serveur avant l'envoi. */
  visible?: Visible
}

/** Un commentaire sous une publication. */
export type Commentaire = Conditionnel & {
  auteur: string
  texte: string
}

/** Une publication d'un fil (réseau social). */
export type Publication = Conditionnel & {
  /** Ex. "12 mars 2026", "Hier à 18:42". */
  date: string
  texte: string
  /** Auteur de la publication ; absent = le propriétaire du profil. */
  auteur?: string
  /** Chemin dans scenarios/<scénario>/assets/. */
  image?: string
  /** Nombre de réactions affiché sous la publication. */
  reactions?: number
  commentaires?: Commentaire[]
}

/** Un message d'un fil de forum. */
export type Message = Conditionnel & {
  auteur: string
  /** Ex. "14/05/2026 à 09:12". */
  date: string
  texte: string
  /** Lettre ou emoji ; absent = initiale de l'auteur. */
  avatar?: string
  /** Ex. "Installateur Pro". */
  statut?: string
}

/**
 * Ce que tous les profils de réseau social ont en commun (Facebook, LinkedIn).
 * Chaque template l'étend avec ses propres champs, ex. :
 *   profil: Profil & { bio?: string; amis?: string }
 */
export type Profil = {
  nom: string // obligatoire : l'en-tête affiche toujours le nom
  /** Photo de profil (chemin dans assets/) ; absent = initiale du nom dans un rond. */
  photo?: string
}

/** Un fichier d'un listing en ligne (template IndexFile). */
export type Fichier = Conditionnel & {
  /** Ex. "V2_Master_Manual.txt", ou "../" pour le dossier parent. */
  nom: string
  /** Ex. "04-Sep-2019 09:11". */
  date: string
  /** Ex. "45K". */
  taille?: string
  /** true = ligne surlignée. */
  mis_en_avant?: boolean
  /** Texte affiché quand on clique sur le fichier ; absent = aperçu indisponible. */
  contenu?: string
}

/** Un poste dans la rubrique « Expérience ». */
export type Experience = Conditionnel & {
  poste: string
  entreprise: string
  /** Ex. "mars 2021". */
  debut?: string
  /** Absent = « aujourd'hui ». */
  fin?: string
  lieu?: string
  description?: string
}

/** Une ligne de la rubrique « Formation ». */
export type Formation = Conditionnel & {
  ecole: string
  diplome?: string
  debut?: string
  fin?: string
}

export type Entete = Conditionnel & {
  nom: string
  slogan?: string
  logo?: string // emoji, ou chemin d'une image dans assets/ (ex. "carbona.png")
  telephone?: string
  menu?: string[] // ex. ["Accueil", "Produits", "Contact"]
  bouton?: string // ex. "S'inscrire"
}

export type Bandeau = Conditionnel & {
  surtitre?: string
  titre: string
  texte: string
  bouton?: string // ex. "En savoir plus"
  /** Image de fond du bandeau : chemin dans scenarios/<scénario>/assets/. */
  image?: string
}