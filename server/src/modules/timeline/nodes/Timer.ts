import { z } from 'zod'
import { defineNode } from '../types.js'
import { Duree } from './duree.js'

const Config = z
  .object({
    /** Durée du compte à rebours : 90 (secondes), « 90s », « 15min », « 1h30 »… */
    duree: Duree,
    /** Titre affiché aux joueurs qui voient le nœud (ex. « Ronde de l'agent de sécurité »). */
    titre: z.string().trim().min(1).optional(),
  })
  .strict()
type Config = z.infer<typeof Config>

type State = {
  etat: 'arrete' | 'en-cours' | 'fini'
  /** Heure de jeu de la fin, quand il tourne. */
  fin: number | null
}

/**
 * Compte à rebours : `start` le lance, `stop` l'arrête ; à la fin, sortie `elapsed`.
 * Le temps est celui de la partie : il s'arrête pendant la pause.
 *
 * - `start` pendant qu'il tourne : ignoré (il ne repart pas de zéro) ;
 * - après `stop` ou la fin, `start` le relance pour toute sa durée.
 *
 * Vue des joueurs (si `visible`), qui ne change que quand l'état change :
 * - il tourne et la partie aussi : { titre, etat: 'en-cours', finMs } — l'heure
 *   de fin, en heure du SERVEUR (epoch ms) ; la tablette décompte elle-même,
 *   en corrigeant son horloge avec `heureServeur` de `welcome` ;
 * - partie en pause : { titre, etat: 'en-pause', restantMs } (figé) ;
 * - arrêté : { titre, etat: 'arrete', restantMs: durée } ; fini : { titre, etat: 'fini', restantMs: 0 }.
 */
export const Timer = defineNode<Config, State>({
  name: 'Timer',
  config: Config,
  outputs: ['elapsed'],
  wakeups: ['elapse'],

  init: () => ({ etat: 'arrete', fin: null }),

  inputs: {
    start(ctx) {
      if (ctx.state.etat === 'en-cours') return { ok: true, message: 'Déjà lancé' }
      ctx.state = { etat: 'en-cours', fin: ctx.now + ctx.config.duree }
      ctx.schedule('elapse', ctx.config.duree)
    },
    stop(ctx) {
      if (ctx.state.etat !== 'en-cours') return
      ctx.cancel('elapse')
      ctx.state = { etat: 'arrete', fin: null }
    },
    /** Réveil (jamais un joueur). */
    elapse(ctx) {
      if (ctx.state.etat !== 'en-cours') return
      ctx.state = { etat: 'fini', fin: null }
      ctx.emit('elapsed')
    },
  },

  view: (state, config, clock) => {
    const titre = config.titre ? { titre: config.titre } : {}
    if (state.etat === 'arrete') return { ...titre, etat: 'arrete', restantMs: config.duree }
    if (state.etat === 'fini') return { ...titre, etat: 'fini', restantMs: 0 }
    const finMs = clock.toServerTime(state.fin!)
    return finMs === null
      ? { ...titre, etat: 'en-pause', restantMs: Math.max(0, state.fin! - clock.now) }
      : { ...titre, etat: 'en-cours', finMs }
  },
})
