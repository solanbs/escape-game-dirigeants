<script setup lang="ts">
/* Entrée « scenario » : écrite par le scénario (clé `journal:` d'un nœud), ex. « Alarme désactivée à 14h32 ». */
import type { ScenarioData } from '@escape/shared'
import '@/styles/style_scenario.css'

defineProps<{ data: ScenarioData }>()
</script>

<template>
  <p class="entree-scenario">
    <span aria-hidden="true">📣</span>
    {{ data.texte }}
  </p>
</template>