/**
 * Le faux Google : le seul fichier qui en parle au serveur
 * (protocole : docs/architecture.md, sections 5.3 et 9). Remplit state/recherche.ts.
 *
 * Une recherche est la lecture `search` du navigateur (nœud App, app: Browser),
 * avec le même message que toutes les applications : `cmd { node, input:
 * 'search', payload: { query } }`. Le serveur compare la saisie aux mots-clés
 * de search.yaml, qui ne quittent jamais le serveur, et répond `{ ok, data:
 * { results } }` avec seulement les résultats que cette tablette a le droit de
 * voir. Si un résultat se débloque ensuite, `app:update` met la liste à jour.
 * Un résultat s'ouvre avec ouvrirPage(url) (network/pages.ts).
 */
import type { AppUpdate, CommandResult, Recherche, RechercheResult } from '@escape/shared'
import { recherche } from '@/state/recherche'
import { navigateur } from './pages'
import { socket } from './socket'

/** Délai maximum d'attente d'une réponse du serveur. */
const DELAI_MS = 5000

/** Lance une recherche ; les résultats arrivent dans `recherche.resultats`. */
export function rechercher(saisie: string): void {
  recherche.saisie = saisie
  recherche.statut = 'en-cours'
  const node = navigateur()
  if (!node) return ranger(saisie, { ok: false })
  socket
    .timeout(DELAI_MS)
    .emit('cmd', { node, input: 'search', payload: { query: saisie } satisfies Recherche }, (err: Error | null, result?: CommandResult) => {
      ranger(saisie, err || !result ? { ok: false } : result)
    })
}

/** Efface la recherche (retour à la page d'accueil du faux Google). */
export function effacerRecherche(): void {
  Object.assign(recherche, { statut: 'aucune', saisie: '', resultats: [] })
}

/** Les résultats de la dernière recherche ont changé (une page s'est débloquée…). */
socket.on('app:update', ({ node, input, payload, result }: AppUpdate) => {
  if (node !== navigateur() || input !== 'search' || recherche.statut !== 'faite') return
  ranger((payload as Recherche | undefined)?.query ?? '', result)
})

/** Range les résultats, sauf s'ils répondent à une ancienne saisie (le joueur a déjà relancé). */
function ranger(saisie: string, result: CommandResult): void {
  if (recherche.saisie !== saisie) return
  recherche.resultats = result.ok ? ((result.data as RechercheResult | undefined)?.results ?? []) : []
  recherche.statut = 'faite'
}
