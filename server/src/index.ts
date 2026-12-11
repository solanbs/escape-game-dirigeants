/**
 * Point d'entrée du serveur : crée les modules et les branche entre eux.
 * Aucune logique de jeu ici (cf. docs/plan-back.md, étape 0).
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { pinoHttp } from 'pino-http'
import { Server } from 'socket.io'
import type { IotDesiredState } from '@escape/shared/iot'
import { logger } from './logger.js'
import { mediasRouter } from './medias.js'
import { attachBackoffice, createGmAccount, GmAccountError, type Backoffice, type GmAccount } from './modules/backoffice/index.js'
import { attachConnections, type Connections } from './modules/connections/index.js'
import { createIot } from './modules/iot/index.js'
import { startAudioSmokeTest } from './dev/audio-smoke.js'
import { SqliteSessionRepo } from './modules/persistence/index.js'
import { createGameLoader, SessionManager } from './modules/session/index.js'

const here = dirname(fileURLToPath(import.meta.url))
/** Racine du dépôt (le même chemin depuis server/src en dev et server/dist en prod). */
const repoRoot = join(here, '../..')
const clientDist = join(repoRoot, 'client/dist')

const PORT = Number(process.env.PORT ?? 3000)
const isProd = process.env.NODE_ENV === 'production'

// ---------------------------------------------------------------------------
// Les scénarios : un dossier par scénario dans SCENARIOS_DIR (défaut : scenarios/).
// Le MJ en charge un depuis le back-office. Un scénario invalide ne bloque pas
// le serveur : il est signalé ici et dans le back-office, et ne peut pas être chargé.
// ---------------------------------------------------------------------------

const resolveFromRoot = (path: string) => (isAbsolute(path) ? path : join(repoRoot, path))
const scenariosDir = resolveFromRoot(process.env.SCENARIOS_DIR ?? 'scenarios')

const games = createGameLoader(scenariosDir)

const catalogue = games.list()
for (const s of catalogue.filter((s) => !s.valide)) {
  logger.warn({ scenario: s.id, erreurs: s.erreurs }, 'scénario invalide : il ne pourra pas être chargé')
}
logger.info({ dossier: scenariosDir, valides: catalogue.filter((s) => s.valide).map((s) => s.id) }, 'scénarios disponibles')

// ---------------------------------------------------------------------------
// Le compte du MJ (back-office) : GM_PASSWORD dans le .env, obligatoire.
// ---------------------------------------------------------------------------

let account: GmAccount
try {
  account = createGmAccount(process.env.GM_PASSWORD)
} catch (err) {
  if (!(err instanceof GmAccountError)) throw err
  logger.fatal(`${err.message} — démarrage annulé`)
  process.exit(1)
}

// ---------------------------------------------------------------------------
// La sauvegarde : SQLite, dans data/ (SESSIONS_DB pour un autre fichier, ou
// « :memory: » pour ne rien garder). Un redémarrage en pleine partie reprend
// tout : état, comptes à rebours, journal, jetons des tablettes.
// ---------------------------------------------------------------------------

const sessionsDb = process.env.SESSIONS_DB ?? join(repoRoot, 'data/sessions.sqlite')
if (sessionsDb !== ':memory:') mkdirSync(dirname(resolveFromRoot(sessionsDb)), { recursive: true })
const repo = new SqliteSessionRepo(sessionsDb === ':memory:' ? sessionsDb : resolveFromRoot(sessionsDb))
logger.info({ fichier: sessionsDb }, 'sauvegarde des parties (SQLite)')

// ---------------------------------------------------------------------------
// Le point central : la session.
// connections et backoffice sont créés plus bas (ils ont besoin de la session) :
// les sorties de la session y renvoient.
// ---------------------------------------------------------------------------

let connections: Connections | undefined
let backoffice: Backoffice | undefined

const session = new SessionManager({
  games,
  repo,
  // Sorties branchées au fil des étapes (IoT : 10).
  // pushViews est appelé après CHAQUE changement d'état, quelle qu'en soit la
  // cause (joueur, MJ, IoT, temps) : vues des tablettes et tableau de bord du MJ.
  outputs: {
    sessionChanged: () => connections?.sessionChanged(),
    pushViews: () => {
      connections?.pushViews()
      backoffice?.refresh()
    },
    readsChanged: () => connections?.readsChanged(),
    // Chaque entrée de journal : aux tablettes concernées, et toujours au MJ.
    journal: (entry) => {
      connections?.journal(entry)
      backoffice?.journal(entry)
    },
    cue() {},
  },
  log: logger,
})

// Option de développement : `--demo` (ou DEMO_SESSION=1) charge le scénario
// « demo » au démarrage, avec le code DEMO, et lance la partie, sans passer
// par le back-office. Pour les essais rapides ; jamais dans docker-compose.yml.
const demo = process.argv.includes('--demo') || process.env.DEMO_SESSION === '1'
if (demo && !session.isOpen) {
  session.create('Équipe de démonstration', 'demo', { code: 'DEMO' })
  session.start()
  logger.info('mode démo : partie de démonstration ouverte et lancée, code DEMO')
} else if (!session.isOpen) {
  logger.info('aucune partie ouverte : le MJ en ouvre une depuis le back-office (/backoffice)')
}

// ---------------------------------------------------------------------------
// Valeurs IoT temporaires, pour tester le gateway.
// Remplacées par la vraie session à l'étape 10 du plan (raccordement IoT).
// ---------------------------------------------------------------------------

const sessionId = randomUUID()
const desiredState: IotDesiredState = {
  lights: null,
  audio: null,
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const app = express()

app.use(express.json())
app.use(
  pinoHttp({
    logger,
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error'
      if (res.statusCode >= 400) return 'warn'
      return 'debug'
    },
    serializers: {
      req: (req) => ({ method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  }),
)

app.get('/api/ping', (_req, res) => {
  res.json({ ok: true, uptime: process.uptime() })
})

// Les images des pages : le dossier assets/ de chaque scénario, sous /medias.
app.use(mediasRouter(games))

// ---------------------------------------------------------------------------
// Temps réel (Socket.IO) + modules
// Namespace principal : les tablettes (connections). /backoffice : le MJ. /iot : le gateway.
// ---------------------------------------------------------------------------

const httpServer = createServer(app)
const io = new Server(httpServer)

connections = attachConnections(io, { session, log: logger, onTabletsChanged: () => backoffice?.refresh() })
backoffice = attachBackoffice(io.of('/backoffice'), {
  account,
  session,
  roles: () => connections?.places() ?? {},
  tablettes: () => connections?.tablettes() ?? [],
  log: logger,
})

const iot = createIot(io, {
  getDesiredState: () => desiredState,
  getSessionId: () => sessionId,
})

// Test manuel, réservé aux démarrages qui le demandent explicitement.
let stopAudioSmokeTest: (() => void) | undefined
if (process.env.IOT_AUDIO_SMOKE_TEST === '1') {
  stopAudioSmokeTest = startAudioSmokeTest({
    iot,
    log: logger,
    track: process.env.IOT_AUDIO_SMOKE_TRACK ?? 'alarm.mp3',
  })
}

// ---------------------------------------------------------------------------
// Front statique (production uniquement : en dev, c'est Vite qui sert le front)
// ---------------------------------------------------------------------------

if (isProd) {
  app.use(express.static(clientDist))

  // Fallback SPA : toute route inconnue renvoie index.html.
  app.use((_req, res) => {
    res.sendFile(join(clientDist, 'index.html'))
  })
}

// ---------------------------------------------------------------------------
// Démarrage / arrêt propre
// ---------------------------------------------------------------------------

httpServer.listen(PORT, () => {
  logger.info(
    { port: PORT, env: isProd ? 'production' : 'development' },
    `serveur prêt sur http://localhost:${PORT}`,
  )
})
void iot.port.start()

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    logger.info({ signal }, 'arrêt en cours')
    void (async () => {
      stopAudioSmokeTest?.()
      await iot.port.stop()
      await new Promise<void>((resolve) => io.close(() => resolve()))
      repo.close()
      httpServer.close(() => process.exit(0))
    })()
  })
}
