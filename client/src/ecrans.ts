/*
 * Les écrans que le front sait afficher.
 *
 * Le front ne connaît AUCUN rôle (CLAUDE.md §3.4) : c'est config.yaml qui donne
 * un écran à chaque rôle (champ `ecran`), reçu à la connexion dans `welcome`
 * (state/connexion.ts, `connexion.ecran`). Exemple dans config.yaml :
 *
 *   master: { …, ecran: bureau }
 *   ops:    { …, ecran: bureau-lecture }
 *
 * Un écran ne dit que COMMENT afficher (le composant). CE QUI est affiché (les
 * icônes des applications, les champs de saisie) vient des nœuds de la vue
 * (CLAUDE.md §3.11) : ce sont les `visible` du scénario qui donnent à chaque rôle
 * ses applications. Aujourd'hui, les deux écrans s'affichent de la même façon ;
 * `bureau-lecture` est gardé pour les config.yaml qui l'utilisent.
 *
 * Ajouter un écran = l'ajouter ici (et le documenter dans architecture.md §5.5).
 */
import type { Component } from 'vue'
import BureauWindows from '@/os/BureauWindows.vue'

/** Un écran : le composant qui l'affiche. */
export type Ecran = {
  /** Reçoit `applications` et `verrous` (nœuds de la vue), émet `google` et `mail` (voir BureauWindows.vue). */
  affichage: Component
}

export const ECRANS: Record<string, Ecran> = {
  /** Un bureau Windows (rôle qui agit). */
  bureau: { affichage: BureauWindows },
  /** Le même bureau (rôles qui cherchent et lisent) : la différence vient des nœuds visibles. */
  'bureau-lecture': { affichage: BureauWindows },
}

/**
 * L'écran indiqué par config.yaml (`connexion.ecran`). Un écran inconnu (faute de
 * frappe) donne l'écran `bureau`, avec un avertissement dans la console : ce
 * qu'il montre dépend de toute façon des nœuds visibles par le rôle.
 */
export function ecranDe(nom: string): Ecran {
  const ecran = ECRANS[nom]
  if (ecran) return ecran
  console.warn(`[ecrans] écran inconnu « ${nom} » (config.yaml) : écran « bureau » utilisé`)
  return ECRANS.bureau!
}
