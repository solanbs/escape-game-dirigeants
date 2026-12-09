<script setup lang="ts">
/* Entrée « message » : écrite par le MJ, signée par un personnage (« Le commanditaire »…). */
import type { MessageData } from '@escape/shared'

defineProps<{ data: MessageData }>()
</script>

<template>
  <div class="entree-message">
    <p class="entree-message__de">
      <span aria-hidden="true">✉️</span>
      {{ data.de ?? 'Message' }}
    </p>
    <p class="entree-message__texte">{{ data.texte }}</p>
  </div>
</template>

<style scoped>
.entree-message__de {
  margin: 0 0 0.25rem;
  font-weight: 700;
  color: #1d4ed8;
}

.entree-message__texte {
  margin: 0;
  white-space: pre-line;
  font-style: italic;
}
</style>
