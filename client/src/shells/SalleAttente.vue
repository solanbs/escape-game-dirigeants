<script setup lang="ts">
/*
 * Salle d'attente : la tablette est connectée, la partie n'est pas (ou plus)
 * en cours. On voit qui est déjà là : une silhouette par place, colorée à la
 * connexion. L'état vient du serveur (`partie:etat`), via state/connexion.ts.
 */
import Silhouettes from '@/components/Silhouettes.vue'
import { seDeconnecter } from '@/network/connexion'
import { connexion } from '@/state/connexion'
import '@/styles/style_salle_attente.css'
</script>

<template>
  <main class="attente">
    <section class="attente__carte">
      <p class="attente__equipe">{{ connexion.partie?.equipe ?? '…' }}</p>
      <h1 class="attente__titre">
        {{ connexion.partie?.statut === 'paused' ? 'Partie en pause' : 'Salle d’attente' }}
      </h1>
      <p class="attente__aide">
        <span class="attente__pouls" :class="{ 'attente__pouls--pause': connexion.partie?.statut === 'paused' }" aria-hidden="true"></span>
        {{
          connexion.partie?.statut === 'paused'
            ? 'Le maître du jeu va reprendre la partie.'
            : 'La partie commencera quand le maître du jeu la lancera.'
        }}
      </p>

      <Silhouettes v-if="connexion.partie" :roles="connexion.partie.roles" />

      <p class="attente__moi">
        Vous êtes connecté en tant que <strong>{{ connexion.role }}</strong>.
        <button type="button" class="attente__lien" @click="seDeconnecter">Se déconnecter</button>
      </p>
    </section>
  </main>
</template>