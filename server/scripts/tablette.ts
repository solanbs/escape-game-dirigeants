/**
 * Fausse tablette, pour tester le serveur sans front.
 *
 *   npm run tablette -w @escape/server -- ops123              (mot de passe d'un rôle, code DEMO)
 *   npm run tablette -w @escape/server -- ops123 --code K7QX  (code de la partie ouverte par le MJ)
 *   npm run tablette -w @escape/server -- --token <jeton>     (reconnexion)
 *   … -- ops123 --page linkedin.com/in/david-ecnasiol          (regarde une page, affiche ses mises à jour)
 *   … -- master123 --cmd mailDavid.send                        (envoie une action : noeud.entrée[=valeur])
 *   … -- ops123 --search "linkedin de david ecnasiol"          (une recherche dans le faux Google)
 *
 * --page et --search passent par le navigateur de la vue (nœud App, app: Browser), comme le
 * front : `cmd` sur ses lectures `open` et `search`, puis `app:update` quand la réponse change.
 *
 * Affiche chaque vue reçue (`view` : les nœuds que voit la tablette), poussée par le serveur,
 * et son journal (`journal` à la connexion, puis `journal:add` à chaque entrée qui la concerne).
 *
 * Variables : SERVER_URL (défaut http://localhost:3000).
 * Reste connectée jusqu'à Ctrl+C. Si le serveur redémarre, elle se reconnecte
 * avec son jeton, comme le fera une vraie tablette.
 */
import { io } from 'socket.io-client'
import type { AppUpdate, AuthPayload, CommandResult, JournalVue, PageView, RechercheResult, ViewState, Welcome } from '@escape/shared'

const args = process.argv.slice(2)
const pageIndex = args.indexOf('--page')
const pageUrl = pageIndex >= 0 ? args[pageIndex + 1] : undefined
const cmdIndex = args.indexOf('--cmd')
const cmdArg = cmdIndex >= 0 ? args[cmdIndex + 1] : undefined
const searchIndex = args.indexOf('--search')
const searchArg = searchIndex >= 0 ? args[searchIndex + 1] : undefined
const codeIndex = args.indexOf('--code')
/** Code de la partie : celui donné par le back-office, ou DEMO (serveur lancé avec --demo). */
const code = codeIndex >= 0 ? args[codeIndex + 1]! : (process.env.CODE ?? 'DEMO')
const url = process.env.SERVER_URL ?? 'http://localhost:3000'

let auth: AuthPayload
if (args[0] === '--token' && args[1]) auth = { token: args[1] }
else if (args[0] && !args[0].startsWith('--')) auth = { code, password: args[0] }
else {
  console.error('usage : tablette.ts <mot de passe> [--code K7QX]   ou   tablette.ts --token <jeton>')
  process.exit(2)
}

const heure = () => new Date().toLocaleTimeString('fr-FR')
const socket = io(url, { auth, reconnectionDelayMax: 2000 })

socket.on('welcome', (welcome: Welcome) => {
  console.log(`[${heure()}] ✅ connectée : tablette ${welcome.tablette}, rôle « ${welcome.role} », écran « ${welcome.ecran} »`)
  console.log(`            jeton : ${welcome.token}`)
  // Les reconnexions suivantes utilisent le jeton, pas le mot de passe.
  socket.auth = { token: welcome.token }

  // --page et --search attendent la première vue : il faut l'id du navigateur.
  navigateurServi = false

  if (cmdArg) {
    // noeud.entrée[=valeur], ex. mailDavid.send ou alarmPanel.submit=1234
    const [target, value] = cmdArg.split('=')
    const [node, input] = (target ?? '').split('.')
    socket.emit('cmd', { node, input, ...(value !== undefined && { payload: value }) }, (result: CommandResult) => {
      console.log(`[${heure()}] ${result.ok ? '✅' : '❌'} commande ${cmdArg} : ${result.message ?? (result.ok ? 'ok' : 'refusée')}`)
    })
  }
})

/** --page / --search déjà envoyés depuis la dernière connexion ? */
let navigateurServi = false

socket.on('view', (view: ViewState) => {
  const noeuds = view.nodes.map((n) => n.id).join(', ') || '(rien)'
  console.log(`[${heure()}] 👁  vue (écran « ${view.ecran} ») : ${noeuds}`)

  if (navigateurServi || (pageUrl === undefined && searchArg === undefined)) return
  navigateurServi = true
  const browser = view.nodes.find((n) => n.type === 'App' && (n.data as { app?: string }).app === 'Browser')
  if (!browser) {
    console.log(`[${heure()}] ❌ pas de navigateur dans la vue de cette tablette (partie pas lancée ?)`)
    return
  }

  if (pageUrl) {
    socket.emit('cmd', { node: browser.id, input: 'open', payload: { url: pageUrl } }, (result: CommandResult) => {
      if (!result.ok) {
        console.log(`[${heure()}] 📄 page « ${pageUrl} » : introuvable`)
        return
      }
      const page = result.data as PageView
      console.log(`[${heure()}] 📄 page reçue : « ${page.url} », template ${page.template}`)
      console.log(indent(page.data))
    })
  }

  if (searchArg !== undefined) {
    socket.emit('cmd', { node: browser.id, input: 'search', payload: { query: searchArg } }, (result: CommandResult) => {
      const { results } = (result.data ?? { results: [] }) as RechercheResult
      console.log(`[${heure()}] 🔎 « ${searchArg} » : ${results.length} résultat(s)`)
      for (const r of results) console.log(`            ${r.url} — ${r.title}`)
    })
  }
})

/** Une entrée de journal sur une ligne : type, à l'écran ou non, contenu. */
const ligne = (e: JournalVue) => `${e.type}${e.notifier ? ' (à l’écran)' : ''} : ${Object.values(e.data as Record<string, string>).join(' — ')}`

socket.on('journal', (journal: JournalVue[]) => {
  console.log(`[${heure()}] 📜 journal : ${journal.length} entrée(s)`)
  for (const e of journal) console.log(`            ${ligne(e)}`)
})

socket.on('journal:add', (e: JournalVue) => {
  console.log(`[${heure()}] 📜 journal:add ${ligne(e)}`)
})

/** La réponse à une lecture suivie a changé (la page regardée, la recherche…). */
socket.on('app:update', (update: AppUpdate) => {
  if (update.input !== 'open') {
    console.log(`[${heure()}] 🔄 ${update.node}.${update.input} : nouvelle réponse`)
    console.log(indent(update.result.data))
    return
  }
  const { url: pageDemandee } = update.payload as { url: string }
  if (!update.result.ok) {
    console.log(`[${heure()}] 🔄 la page « ${pageDemandee} » n'est plus visible`)
    return
  }
  console.log(`[${heure()}] 🔄 mise à jour de la page « ${pageDemandee} »`)
  console.log(indent((update.result.data as PageView).data))
})

function indent(data: unknown): string {
  return JSON.stringify(data, null, 2).split('\n').map((l) => `            ${l}`).join('\n')
}

const password = 'password' in auth ? auth.password : undefined

socket.on('connect_error', (err) => {
  // Erreur réseau (serveur arrêté…) : Socket.IO réessaie tout seul.
  if ((socket as unknown as { active: boolean }).active) {
    console.log(`[${heure()}] … serveur injoignable, nouvelle tentative`)
    return
  }

  // Jeton refusé (par exemple après un redémarrage du serveur) : on revient au
  // mot de passe, comme le front reviendra à l'écran de connexion.
  if (err.message === 'jeton inconnu' && password) {
    console.log(`[${heure()}] ↩️  jeton refusé, reconnexion avec le mot de passe`)
    socket.auth = { code, password }
    socket.connect()
    return
  }

  console.log(`[${heure()}] ❌ refusée : ${err.message}`)
  process.exit(1)
})

socket.on('disconnect', (reason) => {
  console.log(`[${heure()}] ⚠️  déconnectée (${reason}), nouvelle tentative…`)
})

socket.on('partie:terminee', (fin: { message: string }) => {
  console.log(`[${heure()}] 🏁 ${fin.message}`)
  process.exit(0)
})

socket.onAny((event: string, ...payload: unknown[]) => {
  if (!['welcome', 'view', 'page:update', 'partie:terminee', 'journal', 'journal:add'].includes(event)) console.log(`[${heure()}] 📨 ${event}`, ...payload)
})

process.on('SIGINT', () => {
  socket.disconnect()
  process.exit(0)
})
