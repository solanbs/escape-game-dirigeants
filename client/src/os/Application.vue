<script setup lang="ts">
/*
 * Une application donnée par le scénario (nœud App) : une icône à ouvrir.
 *
 * Le nœud arrive de la vue poussée par le serveur (connexion.vue.nodes) :
 * `data` = { title, app }. Il n'a aucune action côté serveur (pas de cmd) :
 * un clic demande au parent d'ouvrir l'application `app` (Browser, Shell…).
 * Une application que le front ne connaît pas encore est affichée grisée.
 */
import { computed } from 'vue'
import type { NodeView } from '@escape/shared'

const props = defineProps<{ node: NodeView }>()
const emit = defineEmits<{ ouvrir: [app: string] }>()

/** Ce que le serveur envoie d'un nœud App. */
type ApplicationData = { title: string; app: string }
const data = computed(() => props.node.data as ApplicationData)

/** Icône de chaque application connue du front (`app` du scénario). */
const ICONES: Record<string, string> = {
  Browser: '🌐',
  Mail: '✉️',
  Files: '📁',
  Shell: '💻',
  Cracker: '🔓',
  Exfil: '📤',
}
const icone = computed(() => ICONES[data.value.app])
</script>

<template>
  <button
    class="appli"
    type="button"
    :disabled="!icone"
    :title="icone ? data.title : `${data.title} (bientôt disponible)`"
    @click="emit('ouvrir', data.app)"
  >
    <span class="appli__icone" aria-hidden="true">{{ icone ?? '❔' }}</span>
    <span class="appli__titre">{{ data.title }}</span>
  </button>
</template>

<style scoped>
.appli {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  width: 6rem;
  padding: 0.6rem 0.3rem;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: white;
  font: inherit;
  cursor: pointer;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
}

.appli:hover:not(:disabled),
.appli:focus-visible {
  border-color: rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.15);
  outline: none;
}

.appli:disabled {
  opacity: 0.5;
  cursor: default;
}

.appli__icone {
  font-size: 2rem;
  line-height: 1;
}

.appli__titre {
  font-size: 0.8rem;
  text-align: center;
  overflow-wrap: anywhere;
}
</style>
