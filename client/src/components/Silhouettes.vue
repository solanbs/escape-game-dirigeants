<script setup lang="ts">
/*
 * Une silhouette par place prévue dans config.yaml (joueurs.max de chaque rôle).
 * Grise tant que la place est libre, colorée selon le rôle quand une tablette
 * s'y connecte. Utilisé par la salle d'attente des tablettes et par le back-office.
 */
import { computed } from 'vue'
import type { PlacesRole } from '@escape/shared'

const props = defineProps<{ roles: Record<string, PlacesRole> }>()

/**
 * Une couleur par rôle, dans l'ordre où config.yaml les déclare (1er bleu, 2e vert…).
 * Le front ne connaît aucun nom de rôle (CLAUDE.md §3.4) : un rôle ajouté dans
 * config.yaml prend la couleur suivante, sans toucher au code.
 */
const PALETTE = ['#2563eb', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#db2777']
const COULEUR_LIBRE = '#cbd5e1'

const places = computed(() =>
  Object.entries(props.roles).flatMap(([role, p], rang) =>
    Array.from({ length: p.max }, (_, i) => ({
      cle: `${role}-${i}`,
      role,
      occupee: i < p.connectes,
      couleur: i < p.connectes ? PALETTE[rang % PALETTE.length]! : COULEUR_LIBRE,
    })),
  ),
)

const total = computed(() => Object.values(props.roles).reduce((n, p) => n + p.max, 0))
const connectees = computed(() => Object.values(props.roles).reduce((n, p) => n + p.connectes, 0))
</script>

<template>
  <div class="silhouettes">
    <ul class="silhouettes__liste" aria-label="Places des joueurs">
      <li v-for="p in places" :key="p.cle" class="silhouettes__place" :title="`${p.role} : ${p.occupee ? 'connectée' : 'place libre'}`">
        <svg viewBox="0 0 24 32" class="silhouettes__icone" :class="{ 'silhouettes__icone--occupee': p.occupee }" aria-hidden="true">
          <circle cx="12" cy="8" r="6" :fill="p.couleur" />
          <path d="M1 31c0-7.5 4.9-12 11-12s11 4.5 11 12z" :fill="p.couleur" />
        </svg>
        <span class="silhouettes__role">{{ p.role }}</span>
      </li>
    </ul>
    <p class="silhouettes__compte">{{ connectees }} / {{ total }} tablettes connectées</p>
  </div>
</template>

<style scoped>
.silhouettes__liste {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.8rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.silhouettes__place {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
}

.silhouettes__icone {
  width: 2.6rem;
  height: 3.4rem;
  transition: transform 0.3s ease;
}

.silhouettes__icone--occupee {
  transform: scale(1.08);
}

.silhouettes__icone circle,
.silhouettes__icone path {
  transition: fill 0.4s ease;
}

.silhouettes__role {
  color: #64748b;
  font-size: 0.75rem;
}

.silhouettes__compte {
  margin: 0.8rem 0 0;
  color: #64748b;
  font-size: 0.9rem;
  text-align: center;
}
</style>
