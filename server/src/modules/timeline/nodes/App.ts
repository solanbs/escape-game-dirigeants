import { z } from 'zod'
import { defineNode } from '../types.js'

const Config = z
  .object({
    /** Nom affiché sous l'icône. */
    title: z.string().min(1),
    /** Application à ouvrir côté front (Browser, Shell…). */
    app: z.string().min(1),
  })
  .strict()
type Config = z.infer<typeof Config>

/**
 * Application sur le bureau d'une tablette.
 *
 * Aucune entrée propre : on le débloque avec l'entrée `enable`, commune à
 * tous les nœuds. Une application déclarée `enabled: false` apparaît quand un
 * lien l'active.
 */
export const App = defineNode<Config, Record<string, never>>({
  name: 'App',
  config: Config,
  outputs: [],
  init: () => ({}),
  inputs: {},
  view: (_state, config) => ({ title: config.title, app: config.app }),
})
