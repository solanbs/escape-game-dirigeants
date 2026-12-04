import { reactive } from 'vue'
import type { ResultatRecherche } from '@escape/shared'

/**
 * Le faux Google : la dernière recherche et ses résultats.
 * Rempli UNIQUEMENT par network/recherche.ts ; les composants le lisent sans le modifier.
 */
export const recherche = reactive({
  statut: 'aucune' as 'aucune' | 'en-cours' | 'faite',
  /** La saisie envoyée au serveur. */
  saisie: '',
  /** Les résultats (url, titre, extrait) ; vide = « Aucun résultat ». */
  resultats: [] as ResultatRecherche[],
})
