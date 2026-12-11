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

import '@/styles/style_mail_thread.css'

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