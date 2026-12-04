import { z } from 'zod'
import { defineNode } from '../types.js'

const Config = z
  .object({
    /** Rôles destinataires (définis dans config.yaml). */
    to: z.array(z.string().min(1)).min(1, 'au moins un destinataire'),
    message: z.string().min(1),
  })
  .strict()
type Config = z.infer<typeof Config>

/**
 * Affiche un message ponctuel (toast) sur les tablettes des rôles visés.
 *
 * Entrée : send
 */
export const Notify = defineNode<Config, Record<string, never>>({
  name: 'Notify',
  config: Config,
  roles: (config) => config.to,
  outputs: [],
  init: () => ({}),
  inputs: {
    send(ctx) {
      ctx.effect({ type: 'notify', to: ctx.config.to, message: ctx.config.message })
    },
  },
})
