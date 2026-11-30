/**
 * Faux MJ : pilote le back-office depuis le terminal, pour tester sans front.
 *
 *   npm run mj -w @escape/server -- etat
 *   npm run mj -w @escape/server -- charger demo "Les Requins"
 *   npm run mj -w @escape/server -- lancer | pause | reprendre | terminer
 *
 * Mot de passe du MJ : GM_PASSWORD (lu dans le .env par `npm run mj`).
 * SERVER_URL : défaut http://localhost:3000.
 */
import { io } from 'socket.io-client'
import type { BackofficeState, CommandResult } from '@escape/shared'

const [action = 'etat', ...rest] = process.argv.slice(2)
const url = process.env.SERVER_URL ?? 'http://localhost:3000'

function motDePasse(): string {
  if (process.env.GM_PASSWORD) return process.env.GM_PASSWORD
  console.error('mot de passe du MJ introuvable : définir GM_PASSWORD dans le .env')
  process.exit(2)
}

const commandes: Record<string, { event: string; payload?: unknown }> = {
  charger: { event: 'bo:charger', payload: { scenario: rest[0] ?? 'demo', equipe: rest[1] ?? 'Équipe de test' } },
  lancer: { event: 'bo:lancer' },
  pause: { event: 'bo:pause' },
  reprendre: { event: 'bo:reprendre' },
  terminer: { event: 'bo:terminer' },
}

if (action !== 'etat' && !commandes[action]) {
  console.error(`action inconnue « ${action} » (etat, charger, lancer, pause, reprendre, terminer)`)
  process.exit(2)
}

const socket = io(`${url}/backoffice`, { auth: { identifiant: 'mj', motDePasse: motDePasse() }, reconnection: false })

socket.on('connect_error', (err) => {
  console.log(`❌ back-office refusé : ${err.message}`)
  process.exit(1)
})

socket.once('bo:etat', (state: BackofficeState) => {
  if (action === 'etat') {
    afficher(state)
    socket.disconnect()
    return
  }
  const { event, payload } = commandes[action]!
  socket.emit(event, payload, (result: CommandResult) => {
    console.log(`${result.ok ? '✅' : '❌'} ${result.message ?? ''}`)
    socket.once('bo:etat', (after: BackofficeState) => {
      afficher(after)
      socket.disconnect()
      process.exit(result.ok ? 0 : 1)
    })
  })
})

function afficher(state: BackofficeState) {
  const p = state.partie
  console.log(p ? `partie : ${p.teamName} — code ${p.code} — ${p.status} — scénario ${p.scenarioId}` : 'partie : aucune')
  console.log(`tablettes : ${Object.entries(state.roles).map(([r, p]) => `${r} ${p.connectes}/${p.max}`).join(', ') || 'aucune partie'}`)
  for (const s of state.scenarios) {
    console.log(`scénario ${s.valide ? '✅' : '❌'} ${s.id} (${s.titre})${s.valide ? '' : ` : ${s.erreurs.join(' ')}`}`)
  }
}
