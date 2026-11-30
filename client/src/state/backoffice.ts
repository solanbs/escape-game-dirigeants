import { reactive } from 'vue'
import type { BackofficeState } from '@escape/shared'

/**
 * État du back-office du MJ. Rempli UNIQUEMENT par network/backoffice.ts ;
 * les composants le lisent, ne le modifient jamais.
 */
export const backoffice = reactive({
  statut: 'deconnecte' as 'deconnecte' | 'en-cours' | 'connecte',
  /** Dernier état envoyé par le serveur : scénarios, partie, tablettes connectées. */
  etat: null as BackofficeState | null,
  /** Résultat de la dernière commande (« partie lancée »…), ou erreur de connexion. */
  message: '',
  erreur: '',
})
