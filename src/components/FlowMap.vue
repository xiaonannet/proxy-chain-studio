<script setup lang="ts">
import { computed } from 'vue'
import { ArrowRight, ChevronDown, Dot, Globe2, Laptop, LockKeyhole, Pencil, Router, ShieldCheck } from 'lucide-vue-next'
import { active, client, clients, fields, modes, panel, plan, rocket, type Panel } from '../studio'

const nodes = computed(() => [
  { label: '本机设备', icon: Laptop, info: client.value === 'mihomo' ? 'Mihomo' : clients[client.value].label.replace(' Rev', ''), color: 'blue', target: 'source' },
  { label: '中转节点', icon: Router, info: fields.value.relayMode === 'manual' && plan.value.manualNode
    ? plan.value.manualNode : modes[fields.value.relayMode], color: 'orange', target: 'relays' },
  { label: '落地节点', icon: ShieldCheck, info: rocket.value ? active.value.rocketExit : plan.value.exit.server && plan.value.exit.name,
    color: 'teal', target: 'exit' },
  { label: '目标服务', icon: Globe2, info: plan.value.aiDomains.length + ' 个域名', color: 'violet', target: 'rules' },
] as const)
function open(target: Panel) { panel.value = target }
</script>

<template>
  <section class="card flow">
    <div class="section-title">
      <h2>链路预览</h2>
      <button class="safe" @click="panel = 'guide'"><LockKeyhole/>故障阻断</button>
    </div>
    <div class="route-map">
      <template v-for="(node,i) in nodes" :key="node.label">
        <div v-if="i" class="wire" aria-hidden="true"><Dot/><span></span><ArrowRight/></div>
        <button class="hop" :class="node.color" @click="open(node.target)">
          <span class="device"><component :is="node.icon"/></span>
          <b>{{ node.label }}</b>
          <span class="info" :class="{ unset: !node.info }">
            <span>{{ node.info || '点击配置' }}</span>
            <Pencil v-if="!node.info"/><ChevronDown v-else-if="i === 1"/>
          </span>
        </button>
      </template>
    </div>
  </section>
</template>
