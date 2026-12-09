<script setup lang="ts">
/*
 * L'application « Journal » : tout ce que le serveur a adressé à cette tablette
 * (annonces du scénario, indices et messages du MJ), du plus récent au plus ancien.
 * Lit state/journal.ts, rempli par network/journal.ts : aucun appel au serveur ici.
 * Le cadre (titre, ×) est la fenêtre commune du bureau (os/Fenetre.vue).
 */
import { computed } from 'vue'
import EntreeJournal from '@/journal/EntreeJournal.vue'
import Fenetre from '@/os/Fenetre.vue'
import { journal } from '@/state/journal'

defineEmits<{ fermer: [] }>()

// Copie avant de retourner : on ne modifie jamais l'état directement.
const entrees = computed(() => [...journal.entrees].reverse())
</script>

<template>
  <Fenetre class="fenetre-journal" titre="Journal" icone="📓" @fermer="$emit('fermer')">
    <ol v-if="entrees.length" class="fenetre-journal__liste">
      <li v-for="e in entrees" :key="e.id">
        <EntreeJournal :entree="e" />
      </li>
    </ol>
    <p v-else class="fenetre-journal__vide">Rien pour l'instant.</p>
  </Fenetre>
</template>

<style scoped>
/* Au centre : la colonne de droite est prise par les nœuds de la vue (mail, compte à rebours). */
.fenetre-journal {
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  width: min(460px, 90vw);
  max-height: calc(100% - 140px);
  z-index: 7;
}

.fenetre-journal__liste {
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
}

.fenetre-journal__liste li {
  padding: 12px 16px;
  border-bottom: 1px solid #eceff1;
}

.fenetre-journal__vide {
  margin: 0;
  padding: 24px 16px;
  color: #6b7280;
  text-align: center;
}
</style>
