<script setup lang="ts">
/* Entrée « indice » : un indice du MJ (préparé dans indices/*.yml ou écrit sur le moment). */
import type { IndiceData } from '@escape/shared'

defineProps<{ data: IndiceData }>()
</script>

<template>
  <div class="entree-indice">
    <p class="entree-indice__titre">
      <span aria-hidden="true">💡</span>
      {{ data.titre ?? 'Indice' }}
    </p>
    <!-- Texte du MJ : {{ }}, jamais v-html. pre-line garde ses retours à la ligne. -->
    <p class="entree-indice__texte">{{ data.texte }}</p>
  </div>
</template>

<style scoped>
.entree-indice__titre {
  margin: 0 0 0.25rem;
  font-weight: 700;
  color: #b45309;
}

.entree-indice__texte {
  margin: 0;
  white-space: pre-line;
}
</style>
