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

import '@/styles/style_journal.css'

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
