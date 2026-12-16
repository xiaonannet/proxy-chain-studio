<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { X } from 'lucide-vue-next'
import { panel } from '../studio'
defineProps<{ title: string; wide?: boolean }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
</script>
<template>
  <dialog ref="dialog" :class="{ wide }" aria-labelledby="dialog-title" @cancel.prevent="panel = undefined"
    @click.self="panel = undefined">
    <div class="sheet">
      <header>
        <h2 id="dialog-title">{{ title }}</h2>
        <button class="icon" aria-label="关闭" @click="panel = undefined"><X/></button>
      </header>
      <div class="content stack"><slot/></div>
      <footer v-if="$slots.footer"><slot name="footer"/></footer>
    </div>
  </dialog>
</template>
