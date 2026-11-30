import { reactive } from 'vue'
import { SOCKET_EVENTS } from '@escape/shared'
import { socket } from '@/network/socket'

/**
 * État de jeu côté front.
 *
 * Volontairement simple (reactive au lieu de Pinia) : si l'état grossit
 * (fenêtres ouvertes, apps, progression détaillée), on migre vers Pinia
 * sans changer les composants, qui n'utilisent que `game` et `connect()`.
 */
export const game = reactive({
  connected: false,
  events: [] as string[],
})

function log(entry: string) {
  game.events.unshift(`${new Date().toLocaleTimeString()} — ${entry}`)
  game.events = game.events.slice(0, 20)
}

export function connect() {
  socket.on('connect', () => {
    game.connected = true
    socket.emit('hello', { role: 'player' })
  })

  socket.on('disconnect', () => {
    game.connected = false
  })

  socket.on(SOCKET_EVENTS.READY, ({ at }) => {
    log(`serveur prêt (${new Date(at).toLocaleTimeString()})`)
  })

  socket.on(SOCKET_EVENTS.PUZZLE_SOLVED, ({ puzzleId }) => {
    log(`énigme résolue : ${puzzleId}`)
  })

  socket.on(SOCKET_EVENTS.HINT, ({ text }) => {
    log(`indice : ${text}`)
  })

  // La connexion elle-même (mot de passe, jeton) est ouverte par network/connexion.ts.
}
