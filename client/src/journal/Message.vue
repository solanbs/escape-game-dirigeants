<script setup lang="ts">
/* Entrée « message » : écrite par le MJ, signée par un personnage (« Le commanditaire »…). */
import type { MessageData } from '@escape/shared'
import '@/styles/style_message.css'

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