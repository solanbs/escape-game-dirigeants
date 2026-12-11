<script setup lang="ts">
/* Entrée « indice » : un indice du MJ (préparé dans indices/*.yml ou écrit sur le moment). */
import type { IndiceData } from '@escape/shared'
import '@/styles/style_indice.css'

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