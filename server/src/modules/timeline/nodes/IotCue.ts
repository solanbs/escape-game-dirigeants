import { z } from 'zod'
import type { CueName } from '@escape/shared/iot'
import { defineNode } from '../types.js'

/** Les cues connus du module IoT (CueName, server/src/modules/iot/cues.ts) : lumières + son. */
const CUES = ['alarm', 'alarm-off', 'success', 'failure', 'ambiance'] as const satisfies readonly CueName[]

const Config = z
  .object({
    /** Cue IoT à jouer. */
    cue: z.enum(CUES),
  })
  .strict()
type Config = z.infer<typeof Config>

type State = {
  /** Nombre de fois où le cue a été joué pendant la partie. */
  played: number
}

/**
 * Déclenche un cue IoT (ambiance lumineuse et sonore).
 *
 * Entrée : play
 * Le nœud ne parle pas au matériel : il demande un effet `cue`, que la
 * session transmet au module IoT (IotPort.cue).
 */
export const IotCue = defineNode<Config, State>({
  name: 'IotCue',
  config: Config,
  outputs: [],

  init: () => ({ played: 0 }),

  inputs: {
    play(ctx) {
      ctx.state.played += 1
      ctx.effect({ type: 'cue', name: ctx.config.cue })
    },
  },
})
