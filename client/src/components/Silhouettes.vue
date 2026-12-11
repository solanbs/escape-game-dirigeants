<script setup lang="ts">
/*
 * Une silhouette d'agent (capuche) par place prévue dans config.yaml (joueurs.max
 * de chaque rôle). Éteinte tant que la place est libre ; dorée, avec une petite
 * animation, quand une tablette s'y connecte. Le nom du rôle est écrit dessous.
 * Utilisé par la salle d'attente des tablettes et par le back-office.
 *
 * Le front ne connaît aucun nom de rôle (CLAUDE.md §3.4) : les rôles et le nombre
 * de places viennent du serveur (`roles`).
 */
import { computed } from 'vue'
import type { PlacesRole } from '@escape/shared'
import '@/styles/style_silhouettes.css'

const props = defineProps<{ roles: Record<string, PlacesRole> }>()

const places = computed(() =>
  Object.entries(props.roles).flatMap(([role, p]) =>
    Array.from({ length: p.max }, (_, i) => ({
      cle: `${role}-${i}`,
      role,
      occupee: i < p.connectes,
    })),
  ),
)

const total = computed(() => Object.values(props.roles).reduce((n, p) => n + p.max, 0))
const connectees = computed(() => Object.values(props.roles).reduce((n, p) => n + p.connectes, 0))
</script>

<template>
  <div class="silhouettes">
    <ul class="silhouettes__liste" aria-label="Places des joueurs">
      <li
        v-for="p in places"
        :key="p.cle"
        class="silhouettes__place"
        :class="{ 'silhouettes__place--occupee': p.occupee }"
        :title="`${p.role} : ${p.occupee ? 'connectée' : 'place libre'}`"
      >
        <!-- Agent à capuche : la capuche, le visage dans l'ombre, les épaules -->
        <svg viewBox="0 0 32 40" class="silhouettes__icone" aria-hidden="true">
          <path
            class="silhouettes__corps"
            d="M3 39c0-8 5.2-13.5 13-13.5S29 31 29 39z"
          />
          <path
            class="silhouettes__corps"
            d="M16 2C9.6 2 5.5 7 5.5 13.6c0 3.7 1.2 6.6 3.1 8.6L7 25.5h18l-1.6-3.3c1.9-2 3.1-4.9 3.1-8.6C26.5 7 22.4 2 16 2z"
          />
          <ellipse class="silhouettes__visage" cx="16" cy="15" rx="5.2" ry="6.4" />
        </svg>
        <span class="silhouettes__role">{{ p.role }}</span>
        <span class="sr-only">{{ p.occupee ? 'connectée' : 'place libre' }}</span>
      </li>
    </ul>
    <p class="silhouettes__compte">
      <strong>{{ connectees }}</strong> / {{ total }} tablettes connectées
    </p>
  </div>
</template>