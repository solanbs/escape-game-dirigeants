<script setup lang="ts">
/*
 * Un compte à rebours du scénario (nœud Timer), ex. « Ronde de l'agent ».
 *
 * Le nœud arrive de la vue poussée par le serveur (connexion.vue.nodes) :
 *   - en cours : { titre?, etat: 'en-cours', finMs } : l'heure de fin, en heure
 *     du SERVEUR ; la tablette décompte elle-même, en corrigeant son horloge
 *     avec connexion.decalageServeurMs ;
 *   - en pause / arrêté / fini : { titre?, etat, restantMs } : figé.
 * Aucune action : c'est un affichage.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { NodeView } from '@escape/shared'
import { connexion } from '@/state/connexion'

const props = defineProps<{ node: NodeView }>()

/** Ce que le serveur envoie d'un Timer. */
type TimerData =
  | { titre?: string; etat: 'en-cours'; finMs: number }
  | { titre?: string; etat: 'en-pause' | 'arrete' | 'fini'; restantMs: number }
const data = computed(() => props.node.data as TimerData)

// L'heure de la tablette, rafraîchie chaque seconde (pour le décompte).
const maintenant = ref(Date.now())
let minuteur: ReturnType<typeof setInterval> | undefined
onMounted(() => (minuteur = setInterval(() => (maintenant.value = Date.now()), 1000)))
onUnmounted(() => clearInterval(minuteur))

const restantMs = computed(() => {
  const d = data.value
  if (d.etat !== 'en-cours') return d.restantMs
  return Math.max(0, d.finMs - (maintenant.value + connexion.decalageServeurMs))
})

/** 754 000 ms → « 12:34 » ; au-delà d'une heure → « 1:02:34 ». */
const affichage = computed(() => {
  const total = Math.ceil(restantMs.value / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const deux = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${deux(m)}:${deux(s)}` : `${deux(m)}:${deux(s)}`
})

/** Dernière minute : le compteur passe en rouge. */
const urgent = computed(() => data.value.etat === 'en-cours' && restantMs.value <= 60_000)
</script>

<template>
  <div class="minuteur" :class="{ 'minuteur--urgent': urgent, 'minuteur--fini': data.etat === 'fini' }" role="timer">
    <span v-if="data.titre" class="minuteur__titre">{{ data.titre }}</span>
    <span class="minuteur__temps">
      <span v-if="data.etat === 'en-pause'" aria-label="En pause">⏸ </span>{{ affichage }}
    </span>
  </div>
</template>

<style scoped>
.minuteur {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.8rem 1rem;
  border-radius: 8px;
  background: rgba(15, 23, 35, 0.85);
  color: white;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  backdrop-filter: blur(10px);
}

.minuteur__titre {
  font-size: 0.85rem;
  font-weight: 600;
  opacity: 0.85;
}

.minuteur__temps {
  font-size: 1.8rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.05em;
}

.minuteur--urgent .minuteur__temps {
  color: #f87171;
}

.minuteur--fini {
  opacity: 0.6;
}
</style>
