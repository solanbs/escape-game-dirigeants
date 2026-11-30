import type { Logger } from '../logger.js'
import type { LightDevice } from './types.js'

export type WledFetch = (url: string, init: RequestInit) => Promise<Response>

export type WledLightOptions = {
  /** Base du contrôleur WLED, ex. http://192.168.1.51 (IP statique du bandeau). */
  baseUrl: string
  /** Association nom de scène du serveur → identifiant de preset WLED. */
  presets: Record<string, number>
  logger?: Logger
  /** Injectable pour les tests, comme `spawnProcess` dans le driver mpv. */
  fetchFn?: WledFetch
  timeoutMs?: number
}

function normalizeBaseUrl(value: string): string {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('invalid WLED URL')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('invalid WLED URL')
  }
  return url.toString().replace(/\/$/, '')
}

/**
 * Bandeau 12 V piloté par WLED en mode Analog/PWM.
 *
 * L'état est gardé en cache local : `getState()` est immédiat et cohérent avec
 * la dernière commande acceptée, sans aller interroger le contrôleur à chaque
 * `STATE`. Le nom de scène sert uniquement de clé dans `presets` : jamais de
 * donnée externe concaténée dans l'URL.
 */
export function createWledLight(options: WledLightOptions): LightDevice {
  const baseUrl = normalizeBaseUrl(options.baseUrl)
  const fetchFn: WledFetch = options.fetchFn ?? ((url, init) => fetch(url, init))
  const timeoutMs = options.timeoutMs ?? 2000
  const stateUrl = `${baseUrl}/json/state`
  let scene: string | null = null

  async function postState(body: Record<string, unknown>): Promise<void> {
    let response: Response
    try {
      response = await fetchFn(stateUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      throw new Error(`impossible de joindre WLED: ${message}`)
    }

    if (!response.ok) {
      throw new Error(`WLED a répondu ${response.status}`)
    }
  }

  return {
    async setScene(value) {
      if (!value.trim()) throw new Error('scene is required')
      const preset = options.presets[value]
      if (preset === undefined) {
        throw new Error(`unknown WLED preset for scene: ${value}`)
      }

      await postState({ ps: preset })
      scene = value
      options.logger?.debug({ scene: value, preset }, 'scene WLED appliquée')
    },

    async turnOn() {
      await postState({ on: true })
      scene = scene ?? 'on'
    },

    async turnOff() {
      await postState({ on: false })
      scene = null
    },

    getState() {
      return scene
    },
  }
}
