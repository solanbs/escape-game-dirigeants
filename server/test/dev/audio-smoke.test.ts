import { afterEach, describe, expect, it, vi } from 'vitest'
import { pino } from 'pino'
import type { IotAdapter, IotStatus } from '../../src/modules/iot/index.js'
import { startAudioSmokeTest } from '../../src/dev/audio-smoke.js'

const log = pino({ level: 'silent' })

type SmokeIot = Pick<IotAdapter, 'admin' | 'port'>

function makeIot(initiallyOnline: boolean) {
  let online = initiallyOnline
  let statusHandler: ((status: IotStatus) => void) | undefined
  const savedHandlers: Array<(status: IotStatus) => void> = []
  const getSnapshot = vi.fn(() => ({
    gateways: online
      ? [{
          id: 'gateway-main',
          online: true,
          lastSeenAt: 1,
          state: { lights: null, audio: null, door: 'closed' as const },
        }]
      : [],
  }))
  const onGatewayStatus = vi.fn((handler: (status: IotStatus) => void) => {
    statusHandler = handler
    savedHandlers.push(handler)
    return () => {
      statusHandler = undefined
    }
  })
  const playAudio = vi.fn(async () => ({ ok: true }))
  const stopAudio = vi.fn(async () => ({ ok: true }))

  const iot = {
    port: {
      getSnapshot,
      onGatewayStatus,
    },
    admin: {
      playAudio,
      stopAudio,
    },
  } as unknown as SmokeIot

  return {
    iot,
    getSnapshot,
    onGatewayStatus,
    playAudio,
    stopAudio,
    connect() {
      online = true
      statusHandler?.({ gatewayId: 'gateway-main', online: true, lastSeenAt: 1 })
    },
    savedHandlers,
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('test audio manuel', () => {
  it('démarre si la gateway est déjà connectée et joue, observe puis arrête la piste', async () => {
    vi.useFakeTimers()
    const fake = makeIot(true)

    startAudioSmokeTest({ iot: fake.iot, log, track: 'alarm.mp3' })

    expect(fake.getSnapshot).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5000)
    expect(fake.playAudio).toHaveBeenCalledWith('alarm.mp3', { volume: 60, loop: false })

    await vi.advanceTimersByTimeAsync(5000)
    expect(fake.getSnapshot).toHaveBeenCalledTimes(3)

    await vi.advanceTimersByTimeAsync(10000)
    expect(fake.stopAudio).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(500)
    expect(fake.getSnapshot).toHaveBeenCalledTimes(4)
  })

  it('ne démarre qu’une fois même si plusieurs notifications de connexion arrivent', async () => {
    vi.useFakeTimers()
    const fake = makeIot(false)
    const stop = startAudioSmokeTest({ iot: fake.iot, log, track: 'alarm.mp3' })
    const handler = fake.savedHandlers[0]!

    fake.connect()
    handler({ gatewayId: 'gateway-main', online: true, lastSeenAt: 2 })
    expect(fake.onGatewayStatus).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(20500)
    expect(fake.playAudio).toHaveBeenCalledOnce()
    expect(fake.stopAudio).toHaveBeenCalledOnce()
    stop()
  })

  it('annule les timers si le serveur s’arrête après la connexion', async () => {
    vi.useFakeTimers()
    const fake = makeIot(false)
    const stop = startAudioSmokeTest({ iot: fake.iot, log, track: 'alarm.mp3' })

    fake.connect()
    await vi.advanceTimersByTimeAsync(1000)
    stop()
    await vi.advanceTimersByTimeAsync(25000)

    expect(fake.playAudio).not.toHaveBeenCalled()
    expect(fake.stopAudio).not.toHaveBeenCalled()
  })

  it('annule l’abonnement et ne lance rien si le serveur s’arrête avant connexion', async () => {
    vi.useFakeTimers()
    const fake = makeIot(false)
    const stop = startAudioSmokeTest({ iot: fake.iot, log, track: 'alarm.mp3' })
    const handler = fake.savedHandlers[0]!

    stop()
    handler({ gatewayId: 'gateway-main', online: true, lastSeenAt: 1 })
    await vi.advanceTimersByTimeAsync(25000)

    expect(fake.playAudio).not.toHaveBeenCalled()
    expect(fake.stopAudio).not.toHaveBeenCalled()
  })
})
