/**
 * Les images des pages : des fichiers du dossier `assets/` du scénario
 * (docs/format_pages.md, « Les images »).
 *
 * Dans un YAML de page, les champs `fichier`, `photo`, `couverture`, `banniere`
 * et `image` donnent un chemin dans `assets/` (ex. `david.jpg`,
 * `facebook/potager.jpg`). `logo` aussi, s'il finit par une extension d'image
 * (sinon c'est un emoji, laissé tel quel).
 * Au chargement, on vérifie que le fichier existe et que c'est une image, puis
 * on remplace le chemin par l'adresse où le serveur le sert :
 * `/medias/<scénario>/<chemin>`. Le front n'a qu'à la mettre dans `<img src>`.
 */
import { statSync } from 'node:fs'
import { basename, join } from 'node:path'

/** Préfixe des adresses des images (pas `/assets` : c'est là que Vite range le JS du front). */
export const MEDIAS_URL = '/medias'

/** Les champs de page qui contiennent une image. */
const IMAGE_KEYS: ReadonlySet<string> = new Set(['fichier', 'photo', 'couverture', 'banniere', 'image'])

/** Les champs qui contiennent une image OU un emoji : une image seulement s'ils finissent par une extension d'image. */
const IMAGE_OR_TEXT_KEYS: ReadonlySet<string> = new Set(['logo'])

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg']
const HAS_IMAGE_EXTENSION = new RegExp(`\\.(${IMAGE_EXTENSIONS.join('|')})$`, 'i')

/** Ce champ de page, avec cette valeur, désigne-t-il une image de assets/ ? (vide : non, rien à afficher) */
export function isImageField(key: string, value: unknown): value is string {
  if (typeof value !== 'string' || value.trim() === '') return false
  return IMAGE_KEYS.has(key) || (IMAGE_OR_TEXT_KEYS.has(key) && HAS_IMAGE_EXTENSION.test(value.trim()))
}

/** Un morceau de chemin acceptable : pas vide, pas « . » ni « .. », pas de fichier caché. */
const SEGMENT = /^[^/\\.][^/\\]*$/

/**
 * Prépare les images d'un dossier de scénario.
 * Renvoie une fonction qui, pour un chemin écrit dans une page, donne son
 * adresse, ou un message d'erreur.
 */
export function mediaResolver(dir: string): (file: string) => { url: string } | { error: string } {
  const scenarioId = basename(dir)
  return (file) => {
    const segments = file.split('/')
    if (!segments.every((s) => SEGMENT.test(s))) {
      return { error: `chemin d'image invalide « ${file} » : un fichier du dossier assets/ du scénario (ex. david.jpg ou facebook/potager.jpg)` }
    }
    const extension = file.slice(file.lastIndexOf('.') + 1).toLowerCase()
    if (!file.includes('.') || !IMAGE_EXTENSIONS.includes(extension)) {
      return { error: `« ${file} » n'est pas une image (formats acceptés : ${IMAGE_EXTENSIONS.join(', ')})` }
    }
    if (!isFile(join(dir, 'assets', ...segments))) {
      return { error: `image introuvable : assets/${file}` }
    }
    return { url: [MEDIAS_URL, scenarioId, ...segments].map((s, i) => (i === 0 ? s : encodeURIComponent(s))).join('/') }
  }
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}
