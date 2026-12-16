<script setup lang="ts">
import { computed } from 'vue'
import { Puzzle } from 'lucide-vue-next'
import openai from '@lobehub/icons-static-svg/icons/openai.svg'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import copilot from '@lobehub/icons-static-svg/icons/githubcopilot.svg'
import cursor from '@lobehub/icons-static-svg/icons/cursor.svg'
import grok from '@lobehub/icons-static-svg/icons/grok.svg'
import kiro from '@lobehub/icons-static-svg/icons/kiro-color.svg'
import perplexity from '@lobehub/icons-static-svg/icons/perplexity-color.svg'
import openrouter from '@lobehub/icons-static-svg/icons/openrouter.svg'
import huggingface from '@lobehub/icons-static-svg/icons/huggingface-color.svg'
import deepseek from '@lobehub/icons-static-svg/icons/deepseek-color.svg'
import { active, services, toggleService } from '../studio'

const props = defineProps<{ compact?: boolean }>()
const icons = [openai, claude, gemini, copilot, cursor, grok, kiro, perplexity, openrouter, huggingface, deepseek]
const visible = computed(() => props.compact ? services.slice(0, 4) : services)
</script>

<template>
  <div :class="{ compact }">
    <div v-for="(item, i) in visible" :key="item.name" class="service-item">
      <button role="switch" class="service" :aria-label="item.name" :aria-checked="active.selected.includes(item.name)" @click="toggleService(item.name)">
        <span class="app-logo" :class="{ mint: i === 0, peach: i === 1, lilac: i === 2 }">
          <img v-if="icons[i]" :src="icons[i]" alt=""><Puzzle v-else/>
        </span>
        <span class="label"><b>{{ item.name }}</b><small>{{ item.sub }}</small></span>
        <span class="toggle"></span>
      </button>
      <details v-if="!compact"><summary>{{ item.domains.length }} 个域名</summary><p class="domain-list">{{ item.domains.join(' · ') }}</p></details>
    </div>
  </div>
</template>
