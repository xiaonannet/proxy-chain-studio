<script setup lang="ts">
import { serviceIcons, serviceSymbols } from '../serviceIcons'
defineProps<{ name: string }>()
</script>

<template>
  <span class="service-icon" aria-hidden="true">
    <img v-if="serviceIcons[name]" :src="serviceIcons[name]" alt="">
    <component v-else-if="serviceSymbols[name]" :is="serviceSymbols[name][0]" :color="serviceSymbols[name][1]"/>
    <span v-else>{{ name[0] }}</span>
  </span>
</template>

<style scoped>
.service-icon { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 7px; background: white; color: #39445c; flex: none }
img, svg { width: 19px; height: 19px }
</style>
