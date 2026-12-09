import { z } from 'zod'
import { defineNode } from '../types.js'

const Config = z
  .object({
    /** Adresse du destinataire, affichée dans le client mail du jeu. */
    contact: z.string().min(1),
  })
  .strict()
type Config = z.infer<typeof Config>

type State = {
  /** Nombre de mails envoyés à ce contact. */
  sent: number
}

/**
 * Un fil de mails avec un contact (ex. David Ecnasiol).
 *
 * Entrée  : send
 * Sortie  : sent (à chaque envoi ; la première fois, `noeud.sent` entre dans fired)
 */
export const MailThread = defineNode<Config, State>({
  name: 'MailThread',
  config: Config,
  outputs: ['sent'],

  init: () => ({ sent: 0 }),

  inputs: {
    send(ctx) {
      ctx.state.sent += 1
      ctx.emit('sent')
      return { ok: true, message: 'Mail envoyé' }
    },
  },

  view: (state, config) => ({ contact: config.contact, envoyes: state.sent }),
})
