/**
 * Schémas des templates de page : un fichier par template.
 * Chaque type décrit le bloc `data:` des YAML qui utilisent ce template.
 */
export type { AnnonceData } from './Annonce.js'
export type { ArticleData } from './Article.js'
export type { FacebookData } from './Facebook.js'
export type { ForumData } from './Forum.js'
export type { IndexFileData } from './IndexFile.js'
export type { LinkedinData } from './Linkedin.js'
export type { SiteData } from './Site.js'
export type {
  Conditionnel, Visible, VisibleRule, Profil, Publication, Commentaire, Message, Fichier, Experience, Formation,
} from './Communs.js'
export type { Bloc, BlocParagraphe, ElementListe } from './Bloc.js'

/** Les templates de page connus : le serveur refuse un YAML qui en utilise un autre. */
export const TEMPLATE_NAMES = ['Annonce', 'Article', 'Facebook', 'Forum', 'IndexFile', 'Linkedin', 'Site'] as const

export type TemplateName = (typeof TEMPLATE_NAMES)[number]
