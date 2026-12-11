/**
 * Les lectures des applications : ce qu'une application demande au serveur
 * sans rien changer à la partie (docs/architecture.md, section 9).
 *
 * Toutes les applications parlent au serveur de la même façon : `cmd { node,
 * input, payload }`, réponse `{ ok, message?, data? }`. Une ACTION (submit,
 * send…) passe par le moteur et peut faire avancer la partie ; une LECTURE est
 * répondue ici, à partir du contenu du scénario et de l'avancement. Les pages
 * ne sont pas à part : ce sont les données que lit le navigateur.
 *
 * Ajouter une application qui lit du contenu = lui ajouter une entrée dans
 * APP_READS (clé : le `app` de son nœud App), et son composant côté front.
 * Le protocole ne change pas.
 */
import { z } from 'zod'
import type { CommandResult, JournalMJData } from '@escape/shared'
import type { PageDef, SearchDef } from '../scenario-loader/index.js'
import { page } from './pages.js'
import { search } from './search.js'

/** Ce qu'une lecture peut consulter : le contenu du scénario, le rôle, l'avancement. */
export type ReadContext = {
  pages: readonly PageDef[]
  searches: readonly SearchDef[]
  role: string
  fired: readonly string[]
}

/**
 * Le résultat d'une lecture. `journal` : une trace pour le MJ (jamais pour les
 * joueurs), écrite par la session seulement pour une lecture demandée par la
 * tablette, pas quand elle est recalculée pour la suivre.
 */
export type ReadResult = CommandResult & { journal?: { type: keyof JournalMJData; data: Record<string, unknown> } }

type Read = (ctx: ReadContext, payload: unknown) => ReadResult

/** Une lecture dont le payload est vérifié (zod) avant d'être lu. */
function read<T>(schema: z.ZodType<T>, fn: (ctx: ReadContext, payload: T) => ReadResult): Read {
  return (ctx, payload) => {
    const parsed = schema.safeParse(payload)
    return parsed.success ? fn(ctx, parsed.data) : { ok: false, message: 'Demande mal formée' }
  }
}

/** Les lectures de chaque application, par valeur de `app` (nœud App). */
const APP_READS: Record<string, Record<string, Read>> = {
  Browser: {
    /** Une page par son url ; introuvable si elle n'existe pas OU n'est pas visible (même réponse). */
    open: read(z.object({ url: z.string().min(1).max(300) }), (ctx, { url }) => {
      const found = page(ctx.pages, ctx.role, url, ctx.fired)
      return found ? { ok: true, data: found } : { ok: false, message: 'Page introuvable' }
    }),

    /** Le faux Google : les mots-clés restent ici, seuls les résultats visibles partent. */
    search: read(z.object({ query: z.string().max(200) }), (ctx, { query }) => {
      const results = search(ctx.searches, ctx.pages, query, ctx.role, ctx.fired)
      const saisie = query.trim()
      return {
        ok: true,
        data: { results },
        ...(saisie && { journal: { type: 'recherche', data: { saisie, resultats: results.length } } }),
      }
    }),
  },
}

/**
 * La lecture `input` de l'application `app`, ou null si ce n'en est pas une
 * (c'est alors une action, pour le moteur).
 */
export function appRead(app: unknown, input: string): Read | null {
  if (typeof app !== 'string') return null
  return Object.hasOwn(APP_READS, app) && Object.hasOwn(APP_READS[app]!, input) ? APP_READS[app]![input]! : null
}
