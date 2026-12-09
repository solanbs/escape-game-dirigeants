/**
 * Pages du faux navigateur : le seul fichier qui en parle au serveur
 * (protocole : docs/architecture.md, section 9). Remplit state/pages.ts.
 */
import type { PageUpdate, PageWatchRequest, PageWatchResult } from '@escape/shared'
import { pageOuverte } from '@/state/pages'
import { socket } from './socket'

/** Délai maximum d'attente d'une réponse du serveur. */
const DELAI_MS = 5000

// ---------------------------------------------------------------------------
// Ce qu'appellent les composants
// ---------------------------------------------------------------------------

/** Ouvre une page (résultat Google, lien, barre d'adresse). */
export function ouvrirPage(url: string): void {
  // On quitte l'ancienne page : le serveur arrête de nous envoyer ses mises à jour.
  if (pageOuverte.url && pageOuverte.url !== url) {
    socket.emit('page:unwatch', { url: pageOuverte.url } satisfies PageWatchRequest)
  }

  pageOuverte.url = url
  pageOuverte.statut = 'chargement'
  pageOuverte.page = null

  void demander(url)
}

/** Ferme la page ouverte (flèche ←, croix). */
export function fermerPage(): void {
  if (pageOuverte.url) {
    socket.emit('page:unwatch', { url: pageOuverte.url } satisfies PageWatchRequest)
  }
  remettreAZero()
}

// ---------------------------------------------------------------------------
// Les messages du serveur → l'état
// ---------------------------------------------------------------------------

/** La page regardée a changé en direct ; `page: null` = plus visible pour cette tablette. */
socket.on('page:update', ({ url, page }: PageUpdate) => {
  // Mise à jour d'une page qu'on ne regarde plus : ignorée.
  if (url !== pageOuverte.url) return

  if (page) {
    pageOuverte.page = page
    pageOuverte.statut = 'affichee'
  } else {
    pageOuverte.page = null
    pageOuverte.statut = 'disparue'
  }
})

/** (Re)connexion : le serveur a oublié la page regardée, on la redemande. */
socket.on('welcome', () => {
  if (pageOuverte.url) void demander(pageOuverte.url)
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
  let reponse: PageWatchResult
  try {
    reponse = await socket.timeout(DELAI_MS).emitWithAck('page:watch', { url } satisfies PageWatchRequest)
  } catch {
    // Pas de réponse à temps (serveur coupé…) : on affiche la page comme introuvable.
    reponse = { ok: false }
  }

  // Le joueur a ouvert une autre page entre-temps : réponse périmée, ignorée.
  if (pageOuverte.url !== url) return

  if (reponse.ok) {
    pageOuverte.page = reponse.page
    pageOuverte.statut = 'affichee'
  } else {
    pageOuverte.page = null
    pageOuverte.statut = 'introuvable'
  }
}

function remettreAZero(): void {
  pageOuverte.url = ''
  pageOuverte.page = null
  pageOuverte.statut = 'aucune'
}
