<script setup lang="ts">
/*
 * Une fenêtre du bureau : un cadre, une barre de titre (icône, titre, ×) et un corps.
 * Commune à l'Explorateur, au Journal et aux verrous.
 *
 * La place et la taille viennent du parent, par une classe posée sur <Fenetre> :
 *   <Fenetre class="explorer" titre="Documents" icone="📁" @fermer="…">…</Fenetre>
 * (une classe ajoutée sur un composant arrive sur sa racine, ici la <section>).
 */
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

<style scoped>
.fenetre {
  position: absolute;
  display: flex;
  flex-direction: column;
  background: #fff;
  color: #202124;
  border: 1px solid #9aa0a6;
  border-radius: 8px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35);
  overflow: hidden;
}

.fenetre__titre {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: #e8eaed;
  font-size: 14px;
}

.fenetre__icone {
  margin-right: 6px;
}

.fenetre__titre button {
  border: 0;
  background: transparent;
  font-size: 18px;
  cursor: pointer;
}

/* Le corps prend la place restante ; c'est le contenu qui décide s'il défile. */
.fenetre__corps {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
</style>
