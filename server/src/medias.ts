/**
 * Sert les images des pages : `GET /medias/<scénario>/<chemin>` renvoie le
 * fichier `scenarios/<scénario>/assets/<chemin>`, et rien d'autre.
 *
 * Seul le dossier `assets/` est servi : jamais les YAML (les solutions sont
 * dans scenario.yaml). Un chemin qui sort du dossier (« .. »), un fichier caché
 * ou un fichier absent répondent 404. Les adresses sont écrites par le serveur
 * dans les pages (scenario-loader/medias.ts) ; une image n'est pas cachée par
 * `visible`, mais son nom n'est connu qu'une fois la page visible.
 */
import { Router } from 'express'
import { MEDIAS_URL } from './modules/scenario-loader/index.js'
import type { GameLoader } from './modules/session/index.js'

export function mediasRouter(games: Pick<GameLoader, 'assetsDir'>): Router {
  const router = Router()

  router.get(`${MEDIAS_URL}/:scenario/*chemin`, (req, res) => {
    const root = games.assetsDir(req.params.scenario)
    const chemin = (req.params as { chemin: string[] }).chemin
    if (!root) {
      res.sendStatus(404)
      return
    }
    res.sendFile(
      chemin.join('/'),
      {
        root,
        dotfiles: 'deny',
        headers: {
          'X-Content-Type-Options': 'nosniff',
          // Une image SVG ouverte seule ne peut exécuter aucun script.
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        },
      },
      (err) => {
        if (err && !res.headersSent) res.sendStatus(404)
      },
    )
  })

  // Toute autre adresse sous /medias : 404, pas la page du front (fallback de l'application monopage).
  router.use(MEDIAS_URL, (_req, res) => {
    res.sendStatus(404)
  })

  return router
}
