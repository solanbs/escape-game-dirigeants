<script setup lang="ts">
/*
 * Fil de mails avec un contact (nœud MailThread du scénario), ex. David.
 *
 * Le nœud arrive de la vue poussée par le serveur (connexion.vue.nodes) :
 * `data` = { contact, envoyes }. Le joueur envoie un mail (cmd `send`, sans
 * valeur) ; le serveur répond « Mail envoyé » et déclenche la suite du scénario.
 * Le contenu des mails n'est pas dans le nœud : rien de tel en dur ici.
 */
import { computed, ref } from 'vue'
import type { CommandResult, NodeView } from '@escape/shared'
import { envoyer } from '@/network/commandes'

const props = defineProps<{ node: NodeView }>()

/** Ce que le serveur envoie d'un MailThread. */
type MailThreadData = { contact: string; envoyes: number }
const data = computed(() => props.node.data as MailThreadData)

const enCours = ref(false)
/** Dernière réponse du serveur : sert seulement à afficher le message. */
const resultat = ref<CommandResult | null>(null)

async function envoyerMail() {
  if (enCours.value) return
  enCours.value = true
  resultat.value = await envoyer(props.node.id, 'send')
  enCours.value = false
}
</script>

<template>
  <form class="fil" @submit.prevent="envoyerMail">
    <header class="fil__entete">
      <span aria-hidden="true">✉️</span>
      <span>Nouveau message</span>
    </header>

    <p class="fil__ligne">
      <span class="fil__champ">À</span>
      <span class="fil__contact">{{ data.contact }}</span>
    </p>

    <div class="fil__pied">
      <!-- Le nombre d'envois vient de la vue : il suit aussi les envois des autres. -->
      <span v-if="data.envoyes > 0" class="fil__compteur">
        {{ data.envoyes }} envoyé{{ data.envoyes > 1 ? 's' : '' }}
      </span>
      <button type="submit" :disabled="enCours">
        {{ enCours ? 'Envoi…' : 'Envoyer' }}
      </button>
    </div>

    <p
      v-if="resultat?.message"
      class="fil__message"
      :class="resultat.ok ? 'fil__message--ok' : 'fil__message--ko'"
      role="status"
    >
      {{ resultat.message }}
    </p>
  </form>
</template>

<style scoped>
.fil {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.8rem 1rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.95);
  color: #1f2937;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
}

.fil__entete {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-weight: 600;
  font-size: 0.9rem;
}

.fil__ligne {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
  margin: 0;
  padding: 0.4rem 0;
  border-bottom: 1px solid #e5e7eb;
  font-size: 0.85rem;
}

.fil__champ {
  color: #6b7280;
}

.fil__contact {
  min-width: 0;
  overflow-wrap: anywhere;
}

.fil__pied {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.6rem;
}

.fil__compteur {
  margin-right: auto;
  font-size: 0.8rem;
  color: #6b7280;
}

.fil__pied button {
  padding: 0.45rem 1.1rem;
  border: none;
  border-radius: 999px;
  background: #0b57d0;
  color: white;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.fil__pied button:disabled {
  background: #94a3b8;
  cursor: default;
}

.fil__message {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 600;
}

.fil__message--ok {
  color: #15803d;
}

.fil__message--ko {
  color: #b91c1c;
}
</style>
