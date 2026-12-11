<script setup lang="ts">
/*
 * Les notifications à l'écran : les entrées du journal marquées `notifier: true`
 * par le serveur, arrivées depuis la connexion et pas encore fermées.
 * Lit state/journal.ts ; le × appelle fermerNotification(id) (network/journal.ts).
 * L'entrée reste dans le Journal une fois la notification fermée.
 */
import EntreeJournal from '@/journal/EntreeJournal.vue'
import { fermerNotification } from '@/network/journal'
import { journal } from '@/state/journal'
import '@/styles/style_notifications.css'
</script>

<template>
  <!-- aria-live : un lecteur d'écran annonce chaque nouvelle notification. -->
  <div class="notifications" aria-live="polite">
    <TransitionGroup name="notif">
      <div v-for="n in journal.notifications" :key="n.id" class="notif" role="status">
        <EntreeJournal :entree="n" />
        <button class="notif__fermer" type="button" aria-label="Fermer la notification" @click="fermerNotification(n.id)">
          ×
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>