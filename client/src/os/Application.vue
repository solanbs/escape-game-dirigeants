<script setup lang="ts">
/*
 * L'icône d'une application donnée par le scénario (nœud App), sur le bureau.
 *
 * Le nœud arrive de la vue poussée par le serveur (connexion.vue.nodes) :
 * `data` = { title, app, emplacements }. Il n'a aucune action côté serveur (pas de
 * cmd) : un clic demande au parent d'ouvrir l'application `app` (Browser, Mail…).
 * Une application que le front ne sait pas encore ouvrir est affichée grisée.
 * La barre des tâches et le menu Démarrer utilisent les mêmes données (applications.ts).
 */
import { computed } from 'vue'
import type { NodeView } from '@escape/shared'
import { donneesApp, estOuvrable, ICONES } from '@/os/applications'

const props = defineProps<{ node: NodeView }>()
const emit = defineEmits<{ ouvrir: [app: string] }>()

const data = computed(() => donneesApp(props.node))
const icone = computed(() => ICONES[data.value.app] ?? '❔')
const disponible = computed(() => estOuvrable(data.value.app))
</script>

<template>
  <button
    class="desktop-icon"
    type="button"
    :disabled="!disponible"
    :title="disponible ? data.title : `${data.title} (bientôt disponible)`"
    @click="emit('ouvrir', data.app)"
  >
    <span class="desktop-icon__picture" aria-hidden="true">{{ icone }}</span>
    <span class="desktop-icon__text">{{ data.title }}</span>
  </button>
</template>

<style scoped>
/* L'apparence vient de .desktop-icon (style_windows.css) ; seulement l'état grisé ici. */
.desktop-icon:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
