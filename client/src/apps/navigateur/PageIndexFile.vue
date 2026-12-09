<script setup lang="ts">
import { computed } from 'vue'
import '@/styles/style_google.css'
import BarreNavigateur from '@/apps/navigateur/BarreNavigateur.vue'
import type { IndexFileData, PageView } from '@escape/shared'
import IndexFile from '@/templates/IndexFile.vue'

const props = defineProps<{ page: PageView }>()
defineEmits<{ back: []; google: [] }>()

const data = computed(() => props.page.data as IndexFileData)

</script>

<template>
  <div class="browser-window browser-window--maximized fake-site-browser">
    <!-- Barre du faux navigateur, commune à toutes les pages -->
    <BarreNavigateur :url="page.url" :icone="page.onglet?.icone" @back="$emit('back')" @google="$emit('google')" />

    <!-- 3. Le contenu du site : le template reçoit uniquement `data` -->
    <IndexFile :data="data" />
  </div>
</template>
