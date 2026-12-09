/**
 * Test manuel du trajet serveur → gateway → sortie audio.
 * Activé uniquement avec IOT_AUDIO_SMOKE_TEST=1.
 */
import type { Logger } from 'pino'
import type { IotAdapter, IotStatus } from '../modules/iot/index.js'

type AudioSmokeDeps = {
  iot: Pick<IotAdapter, 'admin' | 'port'>
  log: Logger
  track: string
}

/**
 * Joue une piste après la connexion du gateway, puis l'arrête et journalise
 * quelques snapshots. Renvoie une fonction qui désabonne et annule les timers.
 */
export function startAudioSmokeTest({ iot, log, track }: AudioSmokeDeps): () => void {
  let started = false
  let stopped = false
  let unsubscribe = () => {}
  const timers = new Set<ReturnType<typeof setTimeout>>()

  function schedule(callback: () => void, delayMs: number) {
    const timer = setTimeout(() => {
      timers.delete(timer)
      callback()
    }, delayMs)
    timers.add(timer)
  }

  function snapshot(message: string) {
    log.info({ snapshot: iot.port.getSnapshot() }, message)
  }

  function start() {
    if (started || stopped) return
    started = true
    unsubscribe()

    log.info({ track }, 'test audio : gateway connectée, lecture dans 5 s')

    schedule(() => {
      void iot.admin.playAudio(track, { volume: 60, loop: false }).then(
        (result) => log.info({ result }, 'test audio : résultat de lecture'),
        (err) => log.error({ err }, 'test audio : erreur de lecture'),
      )
    }, 5000)

    schedule(() => snapshot('test audio : état à +7 s'), 7000)
    schedule(() => snapshot('test audio : état à +10 s'), 10000)

    // La fin de lecture n'émet pas de STATE : stop force la remontée de l'état final.
    schedule(() => {
      void iot.admin.stopAudio().then(
        (result) => {
          log.info({ result }, 'test audio : arrêt')
          schedule(() => snapshot('test audio : état après arrêt'), 500)
        },
        (err) => log.error({ err }, 'test audio : erreur à l’arrêt'),
      )
    }, 20000)
  }

  unsubscribe = iot.port.onGatewayStatus((status: IotStatus) => {
    if (status.online) start()
  })

  // Le gateway peut être arrivé avant l'enregistrement de cet abonnement.
  if (iot.port.getSnapshot().gateways.some((gateway) => gateway.online)) start()

  return () => {
    if (stopped) return
    stopped = true
    unsubscribe()
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
  }
}
