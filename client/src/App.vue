<script setup lang="ts">
/*
 * Choisit le shell à afficher (shells/) :
 *   /backoffice → le back-office du MJ ;
 *   pas connectée → l'écran de connexion ;
 *   connectée, partie pas lancée ou en pause → la salle d'attente ;
 *   partie lancée → le bureau.
 */
import { onMounted } from 'vue'
import { reprendreConnexion } from '@/network/connexion'
import BackOffice from '@/shells/BackOffice.vue'
import Bureau from '@/shells/Bureau.vue'
import Connexion from '@/shells/Connexion.vue'
import SalleAttente from '@/shells/SalleAttente.vue'
import { connexion } from '@/state/connexion'

/** Le back-office du MJ a son propre portail : l'adresse /backoffice. */
const estBackOffice = window.location.pathname.startsWith('/backoffice')

onMounted(() => {
  if (estBackOffice) return
  // Un jeton gardé (page rechargée) : on se reconnecte sans redemander le mot de passe.
  reprendreConnexion()
})
</script>

<template>
  <!-- Portail du MJ : /backoffice -->
  <BackOffice v-if="estBackOffice" />

  <!-- Tant que le serveur n'a pas accepté la tablette : l'écran de connexion. -->
  <Connexion v-else-if="connexion.statut !== 'connectee'" />

  <!-- Connectée, partie pas encore lancée (ou en pause) : la salle d'attente. -->
  <SalleAttente v-else-if="connexion.partie?.statut !== 'running'" />

  <!-- Partie lancée : le bureau et ses applications. -->
  <Bureau v-else />
</template>
