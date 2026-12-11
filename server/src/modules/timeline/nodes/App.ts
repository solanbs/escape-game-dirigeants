import { z } from 'zod'
import { defineNode } from '../types.js'

/**
 * Où l'icône de l'application apparaît sur la tablette :
 * `bureau` (icône du bureau), `barre` (barre des tâches), `menu` (menu Démarrer).
 */
export const EMPLACEMENTS = ['bureau', 'barre', 'menu'] as const
export type Emplacement = (typeof EMPLACEMENTS)[number]

const Config = z
  .object({
    /** Nom affiché sous l'icône. */
    title: z.string().min(1),
    /** Application à ouvrir côté front (Browser, Mail, Files, Shell…). */
    app: z.string().min(1),
    /** Où mettre l'icône (un ou plusieurs emplacements). Absent : sur le bureau seulement. */
    emplacements: z.array(z.enum(EMPLACEMENTS)).min(1, 'au moins un emplacement').optional(),
  })
  .strict()
type Config = z.infer<typeof Config>

/**
 * Application d'une tablette : chaque icône du bureau, de la barre des tâches ou
 * du menu Démarrer vient d'un nœud App (le front n'en ajoute aucune de lui-même).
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
  view: (_state, config) => ({
    title: config.title,
    app: config.app,
    emplacements: config.emplacements ?? ['bureau'],
  }),
})
