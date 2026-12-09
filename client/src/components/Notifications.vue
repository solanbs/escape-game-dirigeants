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

<style scoped>
/* En bas à droite, au-dessus de la barre des tâches et de toutes les fenêtres. */
.notifications {
  position: fixed;
  z-index: 30;
  right: 1rem;
  bottom: 4.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  width: min(22rem, calc(100% - 2rem));
  pointer-events: none;
}

.notif {
  position: relative;
  padding: 0.8rem 2.2rem 0.8rem 1rem;
  border-left: 4px solid #2563eb;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.97);
  color: #1f2937;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.3);
  pointer-events: auto;
}

.notif__fermer {
  position: absolute;
  top: 0.4rem;
  right: 0.5rem;
  border: 0;
  background: transparent;
  font-size: 1.1rem;
  color: #6b7280;
  cursor: pointer;
}

.notif-enter-active,
.notif-leave-active {
  transition: opacity 0.25s, transform 0.25s;
}

.notif-enter-from,
.notif-leave-to {
  opacity: 0;
  transform: translateX(1.5rem);
}
</style>
