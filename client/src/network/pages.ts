/**
 * Pages du faux navigateur : le seul fichier qui en parle au serveur
 * (protocole : docs/architecture.md, section 9). Remplit state/pages.ts.
 *
 * Le navigateur est une application comme les autres : un nœud App
 * (`app: Browser`) de la vue, et le même message que toutes les applications,
 * `cmd { node, input, payload }`. Ouvrir une page = sa lecture `open` ; le
 * serveur répond `{ ok, data: page }`, puis envoie `app:update` si la page
 * change tant que c'est la dernière ouverte.
 */
import type { AppUpdate, CommandResult, DemandePage, PageView } from '@escape/shared'
import { connexion } from '@/state/connexion'
import { pageOuverte } from '@/state/pages'
import { socket } from './socket'

/** Délai maximum d'attente d'une réponse du serveur. */
const DELAI_MS = 5000

/** L'id du navigateur dans la vue de cette tablette (nœud App, app: Browser), ou null s'il n'y en a pas. */
export function navigateur(): string | null {
  const noeud = connexion.vue?.nodes.find((n) => n.type === 'App' && (n.data as { app?: string }).app === 'Browser')
  return noeud?.id ?? null
}

// ---------------------------------------------------------------------------
// Ce qu'appellent les composants
// ---------------------------------------------------------------------------

/** Ouvre une page (résultat Google, lien, barre d'adresse). */
export function ouvrirPage(url: string): void {
  pageOuverte.url = url
  pageOuverte.statut = 'chargement'
  pageOuverte.page = null

  void demander(url)
}

/** Ferme la page ouverte (flèche ←, croix). Rien à dire au serveur : ses mises à jour seront ignorées. */
export function fermerPage(): void {
  remettreAZero()
}

// ---------------------------------------------------------------------------
// Les messages du serveur → l'état
// ---------------------------------------------------------------------------

/** La page ouverte a changé en direct ; `ok: false` = plus visible pour cette tablette. */
socket.on('app:update', ({ node, input, payload, result }: AppUpdate) => {
  if (node !== navigateur() || input !== 'open') return
  // Mise à jour d'une page qu'on ne regarde plus : ignorée.
  if ((payload as DemandePage | undefined)?.url !== pageOuverte.url) return
  ranger(result)
})

/** (Re)connexion : le serveur a oublié la page ouverte, on la redemande dès la nouvelle vue. */
socket.on('welcome', () => {
  if (!pageOuverte.url) return
  const url = pageOuverte.url
  socket.once('view', () => {
    if (pageOuverte.url === url) void demander(url)
  })
})

/** Fin de partie : plus de page. */
socket.on('partie:terminee', () => {
  remettreAZero()
})

// ---------------------------------------------------------------------------
// Détails
// ---------------------------------------------------------------------------

/** Demande la page au serveur et range la réponse dans l'état. */
async function demander(url: string): Promise<void> {
  const node = navigateur()
  let reponse: CommandResult
  if (!node) {
    reponse = { ok: false }
  } else {
    try {
      reponse = await socket.timeout(DELAI_MS).emitWithAck('cmd', { node, input: 'open', payload: { url } satisfies DemandePage })
    } catch {
      // Pas de réponse à temps (serveur coupé…) : on affiche la page comme introuvable.
      reponse = { ok: false }
    }
  }

  // Le joueur a ouvert une autre page entre-temps : réponse périmée, ignorée.
  if (pageOuverte.url !== url) return
  ranger(reponse)
}

/** Range une réponse du serveur : la page, ou introuvable (jamais vue) / disparue (elle était affichée). */
function ranger(reponse: CommandResult): void {
  if (reponse.ok && reponse.data) {
    pageOuverte.page = reponse.data as PageView
    pageOuverte.statut = 'affichee'
  } else {
    pageOuverte.page = null
    pageOuverte.statut = pageOuverte.statut === 'affichee' ? 'disparue' : 'introuvable'
  }
}

function remettreAZero(): void {
  pageOuverte.url = ''
  pageOuverte.page = null
  pageOuverte.statut = 'aucune'
}
