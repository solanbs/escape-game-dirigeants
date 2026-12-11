<script setup lang="ts">
/*
 * Une fenêtre du bureau : un cadre, une barre de titre (icône, titre, ×) et un corps.
 * Commune à l'Explorateur, au Journal et aux verrous.
 *
 * La place et la taille viennent du parent, par une classe posée sur <Fenetre> :
 *   <Fenetre class="explorer" titre="Documents" icone="📁" @fermer="…">…</Fenetre>
 * (une classe ajoutée sur un composant arrive sur sa racine, ici la <section>).
 */

import '@/styles/style_fenetre.css'

defineProps<{
  titre: string
  icone?: string
}>()
defineEmits<{ fermer: [] }>()
</script>

<template>
  <section class="fenetre" :aria-label="titre">
    <header class="fenetre__titre">
      <span><span v-if="icone" class="fenetre__icone" aria-hidden="true">{{ icone }}</span>{{ titre }}</span>
      <button type="button" aria-label="Fermer" @click="$emit('fermer')">×</button>
    </header>
    <div class="fenetre__corps">
      <slot />
    </div>
  </section>
</template>