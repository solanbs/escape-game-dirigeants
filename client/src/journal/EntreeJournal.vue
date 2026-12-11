<script setup lang="ts">
/*
 * Une entrée du journal, quel que soit son type : choisit le template du type
 * (table TEMPLATES, comme ENVELOPPES pour les pages) et affiche l'heure.
 * Utilisée par la fenêtre Journal et par les notifications.
 */
import { computed, type Component } from 'vue'
import type { JournalTypeJoueur, JournalVue } from '@escape/shared'
import Indice from './Indice.vue'
import Message from './Message.vue'
import Scenario from './Scenario.vue'
import '@/styles/style_entree_journal.css'

const props = defineProps<{ entree: JournalVue }>()

/** Un template par type que le serveur peut envoyer à une tablette (shared/src/journal). */
const TEMPLATES: Record<JournalTypeJoueur, Component> = { indice: Indice, message: Message, scenario: Scenario }

const template = computed(() => TEMPLATES[props.entree.type])

/** `at` : heure réelle de l'entrée (ms) → « 14:32 ». */
const heure = computed(() => new Date(props.entree.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))
</script>

<template>
  <article class="entree">
    <time class="entree__heure">{{ heure }}</time>
    <component :is="template" v-if="template" :data="entree.data" />
    <!-- Type inconnu (nouveau côté serveur) : on n'invente rien. -->
    <p v-else class="entree__inconnue">Entrée de type « {{ entree.type }} »</p>
  </article>
</template>