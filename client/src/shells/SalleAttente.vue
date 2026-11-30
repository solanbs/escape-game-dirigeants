<script setup lang="ts">
/*
 * Salle d'attente : la tablette est connectée, la partie n'est pas (ou plus)
 * en cours. On voit qui est déjà là : une silhouette par place, colorée à la
 * connexion. L'état vient du serveur (`partie:etat`), via state/connexion.ts.
 */
import Silhouettes from '@/components/Silhouettes.vue'
import { seDeconnecter } from '@/network/connexion'
import { connexion } from '@/state/connexion'
</script>

<template>
  <main class="attente">
    <section class="attente__carte">
      <p class="attente__equipe">{{ connexion.partie?.equipe ?? '…' }}</p>
      <h1 class="attente__titre">
        {{ connexion.partie?.statut === 'paused' ? 'Partie en pause' : 'Salle d’attente' }}
      </h1>
      <p class="attente__aide">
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

<style scoped>
.attente {
  display: grid;
  place-items: center;
  min-height: 100vh;
  padding: 1rem;
  background: #0f172a;
  font-family: system-ui, sans-serif;
}

.attente__carte {
  width: 100%;
  max-width: 560px;
  padding: 2rem;
  border-radius: 12px;
  background: #ffffff;
  color: #1e293b;
  text-align: center;
}

.attente__equipe {
  margin: 0;
  color: #64748b;
  font-size: 0.9rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.attente__titre {
  margin: 0.3rem 0;
  font-size: 1.6rem;
}

.attente__aide {
  margin: 0 0 1.5rem;
  color: #64748b;
}

.attente__moi {
  margin: 1.5rem 0 0;
  font-size: 0.9rem;
}

.attente__lien {
  margin-left: 0.4rem;
  border: none;
  background: none;
  color: #2563eb;
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}
</style>
