/*
 * Les écrans que le front sait afficher, et les applications de chacun.
 *
 * Le front ne connaît AUCUN rôle (CLAUDE.md §3.4) : c'est config.yaml qui donne
 * un écran à chaque rôle (champ `ecran`), reçu à la connexion dans `welcome`
 * (state/connexion.ts, `connexion.ecran`). Exemple dans config.yaml :
 *
 *   master: { …, ecran: bureau }           → tout : actif et passif
 *   ops:    { …, ecran: bureau-lecture }   → lecture : navigateur et fichiers
 *
 * Ajouter un rôle = lui choisir un écran dans config.yaml, aucun code à modifier.
 * Ajouter un écran = l'ajouter ici : le composant qui l'affiche et ses applications
 * (et le documenter dans architecture.md §5.5).
 *
 * Les applications sont PROVISOIRES : à terme, elles viendront des nœuds App de la
 * vue envoyée par le serveur (Application.vue). Rappel : masquer une application ne
 * protège rien, c'est le serveur qui vérifie chaque action (`allow`).
 */
import type { Component } from 'vue'
import BureauWindows from '@/components/BureauWindows.vue'

/** Une application du bureau. */
export type Appli =
  /** Le faux navigateur (Google + pages) : lecture. */
  | 'navigateur'
  /** Le courrier (échange avec David) : action. */
  | 'courrier'
  /** L'explorateur de fichiers de la session de Maël : indices de l'intrusion. */
  | 'fichiers'

/** Un écran : le composant qui l'affiche, et ses applications. */
export type Ecran = {
  /** Reçoit `applis` et `verrous`, émet `google` et `mail` (voir BureauWindows.vue). */
  affichage: Component
  applis: readonly Appli[]
}

export const ECRANS: Record<string, Ecran> = {
  /** Tout ce qui est actif et passif (rôle qui agit). */
  bureau: { affichage: BureauWindows, applis: ['navigateur', 'courrier', 'fichiers'] },
  /** Seulement ce qui se lit (rôles qui cherchent et lisent) : pages et fichiers, pas le courrier. */
  'bureau-lecture': { affichage: BureauWindows, applis: ['navigateur', 'fichiers'] },
}

/**
 * L'écran indiqué par config.yaml (`connexion.ecran`). Un écran inconnu (faute de
 * frappe) donne l'écran le plus restreint, avec un avertissement dans la console.
 */
export function ecranDe(nom: string): Ecran {
  const ecran = ECRANS[nom]
  if (ecran) return ecran
  console.warn(`[ecrans] écran inconnu « ${nom} » (config.yaml) : écran « bureau-lecture » utilisé`)
  return ECRANS['bureau-lecture']!
}
