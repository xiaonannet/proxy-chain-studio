<script setup lang="ts">
import { ref } from 'vue'
import { Eye, EyeOff } from 'lucide-vue-next'
import { active, exit, rocket } from '../studio'
const reveal = ref(false)
</script>

<template>
  <div v-if="rocket" class="stack">
    <label>小火箭首页的落地节点名称<input v-model.trim="active.rocketExit" placeholder="例如 美国住宅 A" autocomplete="off"></label>
    <p class="hint">填写小火箭首页的唯一备注。认证信息由小火箭保管，导入后再绑定中转组。</p>
  </div>
  <div v-else class="stack">
    <div class="pair">
      <label>节点名称<input v-model="exit.name" placeholder="自定义名称" autocomplete="off"></label>
      <label>代理协议<select v-model="exit.type" @change="exit.port = {socks5:1080, http:80, https:443}[exit.type]">
        <option value="socks5">SOCKS5</option><option value="http">HTTP</option><option value="https">HTTPS</option>
      </select></label>
    </div>
    <div class="pair address">
      <label>服务器地址<input v-model.trim="exit.server" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="输入 IP 地址或域名"></label>
      <label>端口<input v-model.number="exit.port" type="number" min="1" max="65535" placeholder="1080"></label>
    </div>
    <div class="pair">
      <label>用户名<input v-model="exit.username" autocomplete="off" spellcheck="false" placeholder="可选"></label>
      <label>密码<span class="password"><input v-model="exit.password" :type="reveal ? 'text' : 'password'" autocomplete="new-password" placeholder="可选">
        <button class="icon" :aria-label="reveal ? '隐藏密码' : '显示密码'" @click="reveal = !reveal"><EyeOff v-if="reveal"/><Eye v-else/></button>
      </span></label>
    </div>
  </div>
</template>
