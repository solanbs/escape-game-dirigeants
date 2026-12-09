/**
 * Le faux Google : le seul fichier qui en parle au serveur
 * (protocole : docs/architecture.md, sections 5.3 et 9). Remplit state/recherche.ts.
 *
 * La tablette envoie la saisie telle quelle (`search` { query }) ; le serveur la
 * compare aux mots-clés de search.yaml, qui ne quittent jamais le serveur, et
 * renvoie seulement les résultats que cette tablette a le droit de voir.
 * Un résultat s'ouvre avec ouvrirPage(url) (network/pages.ts).
 */
import type { Recherche, RechercheResult } from '@escape/shared'
import { recherche } from '@/state/recherche'
import { socket } from './socket'

/** Délai maximum d'attente d'une réponse du serveur. */
const DELAI_MS = 5000

/** Lance une recherche ; les résultats arrivent dans `recherche.resultats`. */
export function rechercher(saisie: string): void {
  recherche.saisie = saisie
  recherche.statut = 'en-cours'
  socket.timeout(DELAI_MS).emit('search', { query: saisie } satisfies Recherche, (err: Error | null, result?: RechercheResult) => {
    // Une réponse à une ancienne saisie (le joueur a déjà relancé) : ignorée.
    if (recherche.saisie !== saisie) return
    recherche.resultats = err || !result ? [] : result.results
    recherche.statut = 'faite'
  })
}

/** Efface la recherche (retour à la page d'accueil du faux Google). */
export function effacerRecherche(): void {
  Object.assign(recherche, { statut: 'aucune', saisie: '', resultats: [] })
}
