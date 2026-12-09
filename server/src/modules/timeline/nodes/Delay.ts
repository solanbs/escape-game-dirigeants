import { z } from 'zod'
import { defineNode } from '../types.js'
import { Duree } from './duree.js'

const Config = z.object({ /** 90 (secondes), « 90s », « 15min », « 1h30 »… */ duree: Duree }).strict()
type Config = z.infer<typeof Config>

type State = { enAttente: boolean; payload?: unknown }

/**
 * Retarde un signal : ce qui arrive sur `in` ressort sur `out` après `duree`
 * (temps de partie, arrêté pendant la pause), avec la même valeur.
 *
 * - un `in` pendant l'attente est ignoré (le premier compte) ;
 * - `cancel` annule l'attente.
 *
 * Exemple : [alarmPanel.failed, sirene.in] puis [sirene.out, cueAlarme.play].
 * Invisible pour les joueurs.
 */
export const Delay = defineNode<Config, State>({
  name: 'Delay',
  config: Config,
  outputs: ['out'],
  wakeups: ['elapse'],

  init: () => ({ enAttente: false }),

  inputs: {
    in(ctx, payload) {
      if (ctx.state.enAttente) return
      ctx.state = { enAttente: true, ...(payload !== undefined && { payload }) }
      ctx.schedule('elapse', ctx.config.duree)
    },
    cancel(ctx) {
      ctx.cancel('elapse')
      ctx.state = { enAttente: false }
    },
    /** Réveil (jamais un joueur). */
    elapse(ctx) {
      if (!ctx.state.enAttente) return
      const { payload } = ctx.state
      ctx.state = { enAttente: false }
      ctx.emit('out', payload)
    },
  },
})
