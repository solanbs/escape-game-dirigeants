/*
 * Mise en forme du texte écrit dans les YAML.
 * Le résultat est destiné à v-html : le HTML du texte est donc échappé d'abord,
 * seul le gras **mot** devient une balise.
 */

const echapper = (texte: string) =>
  texte.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** "**mot**" → "<strong>mot</strong>", le reste du texte étant échappé. */
export const enGras = (texte: string | undefined) =>
  echapper(texte ?? '').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')

/** Découpe un texte en paragraphes (séparés par une ligne vide). */
export const paragraphes = (texte: string | undefined) =>
  (texte ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)

/**
 * Adresse tapée dans une barre d'adresse → forme des url des pages :
 * « https://www.Exemple.fr/page/ » → « exemple.fr/page ».
 */
export const normaliserAdresse = (texte: string) =>
  texte.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')

/** Le texte ressemble-t-il à une adresse (un point, aucun espace) plutôt qu'à une recherche ? */
export const estUneAdresse = (texte: string) => /^[^\s]+\.[^\s]+$/.test(texte.trim())
