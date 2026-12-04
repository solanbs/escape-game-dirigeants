/**
 * Faux MJ : pilote le back-office depuis le terminal, pour tester sans front.
 *
 *   npm run mj -w @escape/server -- etat
 *   npm run mj -w @escape/server -- charger demo "Les Requins"
 *   npm run mj -w @escape/server -- lancer | pause | reprendre | terminer
 *   npm run mj -w @escape/server -- forcer alarmPanel.solved            (déclenche une sortie)
 *   npm run mj -w @escape/server -- forcer alarmPanel.submit=1234       (une entrée, avec une valeur)
 *   npm run mj -w @escape/server -- voir ops                            (ce que voit une tablette ops)
 *   npm run mj -w @escape/server -- tableau                             (nœuds et sorties déclenchées)
 *
 * Mot de passe du MJ : GM_PASSWORD (lu dans le .env par `npm run mj`).
 * SERVER_URL : défaut http://localhost:3000.
 */
import { io } from 'socket.io-client'
import type { BackofficeState, CommandResult, Forcer, VoirCommeResult } from '@escape/shared'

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
  forcer: { event: 'bo:force', payload: cible(rest[0] ?? '') },
}

/**
 * « noeud.sortie » → forcer une sortie ; « noeud.entrée=valeur » → une entrée avec une valeur.
 * Sans valeur, c'est une sortie si le nœud en a une de ce nom (le serveur tranche) : on essaie la sortie.
 */
function cible(texte: string): Forcer {
  const [port = '', ...valeur] = texte.split('=')
  const [node = '', nom = ''] = port.split('.')
  return valeur.length ? { node, input: nom, payload: valeur.join('=') } : { node, output: nom }
}

const lectures = ['etat', 'voir', 'tableau']
if (!lectures.includes(action) && !commandes[action]) {
  console.error(`action inconnue « ${action} » (etat, charger, lancer, pause, reprendre, terminer, forcer, voir, tableau)`)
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
  if (action === 'tableau') {
    const t = state.tableau
    if (!t) console.log('aucune partie ouverte')
    else {
      for (const n of t.noeuds) console.log(`${n.enabled ? '🟢' : '⚪'} ${n.id} (${n.type}) ${JSON.stringify(n.etat)}`)
      console.log(`sorties déclenchées : ${t.fired.join(', ') || '(aucune)'}`)
    }
    socket.disconnect()
    return
  }
  if (action === 'voir') {
    socket.emit('bo:seeAs', { role: rest[0] ?? '' }, (r: VoirCommeResult) => {
      if (!r.ok) console.log(`❌ ${r.message}`)
      else {
        console.log(`👁  ${rest[0]} (écran « ${r.vue.ecran} ») voit : ${r.vue.nodes.map((n) => n.id).join(', ') || '(rien)'}`)
        console.log(`📄 ${r.pages.length} page(s) : ${r.pages.map((p) => p.url).join(', ')}`)
      }
      socket.disconnect()
      process.exit(r.ok ? 0 : 1)
    })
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
