<script setup lang="ts">
/*
 * L'application « Journal » : tout ce que le serveur a adressé à cette tablette
 * (annonces du scénario, indices et messages du MJ), du plus récent au plus ancien.
 * Lit state/journal.ts, rempli par network/journal.ts : aucun appel au serveur ici.
 */
import { computed } from 'vue'
import EntreeJournal from '@/journal/EntreeJournal.vue'
import { journal } from '@/state/journal'

defineEmits<{ fermer: [] }>()

// Copie avant de retourner : on ne modifie jamais l'état directement.
const entrees = computed(() => [...journal.entrees].reverse())
</script>

<template>
  <section class="fenetre-journal" aria-label="Journal">
    <header class="fenetre-journal__titre">
      <span>📓 Journal</span>
      <button type="button" aria-label="Fermer" @click="$emit('fermer')">×</button>
    </header>
    <ol v-if="entrees.length" class="fenetre-journal__liste">
      <li v-for="e in entrees" :key="e.id">
        <EntreeJournal :entree="e" />
      </li>
    </ol>
    <p v-else class="fenetre-journal__vide">Rien pour l'instant.</p>
  </section>
</template>

<style scoped>
.fenetre-journal {
  position: absolute;
  /* Au centre : la colonne de droite est prise par les nœuds de la vue (mail, compte à rebours). */
  top: 60px;
  left: 50%;
  transform: translateX(-50%);
  width: min(460px, 90vw);
  max-height: calc(100% - 140px);
  display: flex;
  flex-direction: column;
  background: #fff;
  color: #202124;
  border: 1px solid #9aa0a6;
  border-radius: 8px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35);
  z-index: 7;
  overflow: hidden;
}

.fenetre-journal__titre {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 12px;
  background: #e8eaed;
  font-size: 14px;
}

.fenetre-journal__titre button {
  border: 0;
  background: transparent;
  font-size: 18px;
  cursor: pointer;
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
