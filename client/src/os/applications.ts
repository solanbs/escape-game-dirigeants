/*
 * Les applications des tablettes : chaque icône (bureau, barre des tâches, menu
 * Démarrer) vient d'un nœud App de la vue (CLAUDE.md §3.11). Le front n'ajoute
 * aucune application de lui-même : sans nœud Mail, pas de Courrier.
 *
 * Ce fichier dit seulement, pour chaque `app` du scénario, l'icône à afficher et
 * si le front sait déjà l'ouvrir. Ce qui s'ouvre est décidé par BureauWindows.vue.
 */
import type { NodeView } from '@escape/shared'

/** Où l'icône apparaît (champ `emplacements` du nœud App, `bureau` par défaut). */
export type Emplacement = 'bureau' | 'barre' | 'menu'

/** Ce que le serveur envoie d'un nœud App. */
export type ApplicationData = { title: string; app: string; emplacements: Emplacement[] }

export const donneesApp = (node: NodeView) => node.data as ApplicationData

/** Icône de chaque `app` connue du front. Une `app` absente : ❔, grisée. */
export const ICONES: Record<string, string> = {
  Browser: '🌐',
  Mail: '✉️',
  Files: '📁',
  Shell: '💻',
  Cracker: '🔓',
  Exfil: '📤',
}

/** Les `app` que le front sait ouvrir. Les autres s'affichent grisées (« bientôt disponible »). */
export const OUVRABLES = ['Browser', 'Mail', 'Files'] as const
export type AppOuvrable = (typeof OUVRABLES)[number]

export const estOuvrable = (app: string): app is AppOuvrable => (OUVRABLES as readonly string[]).includes(app)

/** Les nœuds App de la vue à mettre à cet emplacement. */
export const appsA = (applications: NodeView[], ou: Emplacement) =>
  applications.filter((n) => (donneesApp(n).emplacements ?? ['bureau']).includes(ou))
