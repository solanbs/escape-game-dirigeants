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
 * Ajouter un écran = l'ajouter ici (et le documenter dans architecture.md §5.5).
 *
 * PROVISOIRE jusqu'à l'étape 6 du back : le bureau sera alors construit à partir
 * de la vue envoyée par le serveur (ce que chaque tablette a le droit de voir).
 * Rappel : masquer une application ne protège rien, c'est le serveur qui vérifie
 * chaque action (`allow`).
 */

/** Une application du bureau. */
export type Appli =
  /** Le faux navigateur (Google + pages) : lecture. */
  | 'navigateur'
  /** Le courrier (échange avec David) : action. */
  | 'courrier'
  /** L'explorateur de fichiers de la session de Maël : indices de l'intrusion. */
  | 'fichiers'

export const ECRANS: Record<string, readonly Appli[]> = {
  /** Tout ce qui est actif et passif (rôle qui agit). */
  bureau: ['navigateur', 'courrier', 'fichiers'],
  /** Seulement ce qui se lit (rôles qui cherchent et lisent) : pages et fichiers, pas le courrier. */
  'bureau-lecture': ['navigateur', 'fichiers'],
}

/**
 * Applications d'un écran. Un écran inconnu (faute de frappe dans config.yaml)
 * donne l'écran le plus restreint, avec un avertissement dans la console.
 */
export function applisDeLEcran(ecran: string): readonly Appli[] {
  const applis = ECRANS[ecran]
  if (applis) return applis
  console.warn(`[ecrans] écran inconnu « ${ecran} » (config.yaml) : écran « bureau-lecture » utilisé`)
  return ECRANS['bureau-lecture']!
}
