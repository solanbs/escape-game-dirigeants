<script setup lang="ts">
/*
 * Champ de saisie protégé (nœud PasswordLock du scénario) : code d'alarme,
 * session Windows, mot de passe…
 *
 * Le nœud arrive de la vue poussée par le serveur (connexion.vue.nodes). Le front
 * n'a pas la réponse : il envoie la saisie (network/commandes.ts) et affiche le
 * message renvoyé par le serveur, tel quel.
 */
import { computed, ref } from 'vue'
import type { CommandResult, NodeView } from '@escape/shared'
import { envoyer } from '@/network/commandes'

const props = defineProps<{ node: NodeView }>()

/** Ce que le serveur envoie d'un PasswordLock (jamais la réponse). */
type PasswordLockData = { label: string; solved: boolean; attempts: number }
const data = computed(() => props.node.data as PasswordLockData)

const saisie = ref('')
const enCours = ref(false)
/** Dernière réponse du serveur : sert seulement à afficher le message. */
const resultat = ref<CommandResult | null>(null)

// Résolu : c'est la vue qui le dit (un autre joueur ou le MJ a pu le résoudre).
const bloque = computed(() => !props.node.enabled || data.value.solved)

async function valider() {
  if (!saisie.value || enCours.value || bloque.value) return
  enCours.value = true
  resultat.value = await envoyer(props.node.id, 'submit', saisie.value)
  if (!resultat.value.ok) saisie.value = ''
  enCours.value = false
}
</script>

<template>
  <form class="verrou" :class="{ 'verrou--inactif': !node.enabled }" @submit.prevent="valider">
    <label class="verrou__label" :for="`verrou-${node.id}`">
      <span v-if="data.solved" aria-hidden="true">✅</span>
      {{ data.label }}
    </label>
    <!-- Déjà résolu (par ce joueur, un autre ou le MJ) : on le dit, plutôt qu'un champ grisé muet. -->
    <p v-if="data.solved" class="verrou__resolu" role="status">✅ Déverrouillé</p>
    <div v-else class="verrou__ligne">
      <input
        :id="`verrou-${node.id}`"
        v-model="saisie"
        type="password"
        autocomplete="off"
        :disabled="bloque || enCours"
      />
      <button type="submit" :disabled="bloque || enCours || !saisie">Valider</button>
    </div>
    <p
      v-if="resultat?.message"
      class="verrou__message"
      :class="resultat.ok ? 'verrou__message--ok' : 'verrou__message--ko'"
      role="status"
    >
      {{ resultat.message }}
    </p>
  </form>
</template>

<style scoped>
.verrou {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  padding: 0.8rem 1rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.95);
  color: #1f2937;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
}

.verrou--inactif {
  opacity: 0.55;
}

.verrou__label {
  font-weight: 600;
  font-size: 0.9rem;
}

.verrou__ligne {
  display: flex;
  gap: 0.5rem;
}

.verrou__ligne input {
  flex: 1;
  min-width: 0;
  padding: 0.45rem 0.6rem;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font: inherit;
}

.verrou__ligne button {
  padding: 0.45rem 0.9rem;
  border: none;
  border-radius: 6px;
  background: #2563eb;
  color: white;
  font: inherit;
  cursor: pointer;
}

.verrou__ligne button:disabled {
  background: #94a3b8;
  cursor: default;
}

.verrou__resolu {
  margin: 0;
  padding: 0.45rem 0;
  font-weight: 600;
  color: #15803d;
}

.verrou__message {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 600;
}

.verrou__message--ok {
  color: #15803d;
}

.verrou__message--ko {
  color: #b91c1c;
}
</style>
