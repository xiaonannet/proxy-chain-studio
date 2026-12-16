<script setup lang="ts">
import { computed, ref } from 'vue'
import { CheckCircle2, Eye, EyeOff, Link2, LockKeyhole, PenLine } from 'lucide-vue-next'
import { active, exit, fields, rocket } from '../studio'
import { parseProxyUrl } from '../engine/inputs'
import { stepErrors } from '../progress'

const emit = defineEmits<{ busy: [value: boolean] }>()
const reveal = ref(false)
const editingLink = ref(false)
const link = ref('')
const result = ref('')
const invalid = ref('')
const error = computed(() => stepErrors.value[2])
const standardPorts = { socks5: 1080, http: 80, https: 443 }
function setProtocol(event: Event) {
  const type = (event.target as HTMLSelectElement).value as typeof exit.value.type
  if (exit.value.port === standardPorts[exit.value.type]) exit.value.port = standardPorts[type]
  exit.value.type = type
}
function pasteLink() {
  try {
    fields.value.exit = parseProxyUrl(link.value)
    result.value = '已解析链接，请核对下方信息。'
    invalid.value = ''
    editingLink.value = false
    emit('busy', false)
  } catch (err) {
    invalid.value = (err as Error).message
  }
}
function switchEditor(importing: boolean) {
  link.value = invalid.value = result.value = ''
  editingLink.value = importing
  emit('busy', importing)
}
</script>
<template>
  <div v-if="rocket" class="stack">
    <label>小火箭首页的落地节点名称<input v-model.trim="active.rocketExit" placeholder="例如 美国住宅 A" autocomplete="off"></label>
    <p class="hint">使用小火箭首页的唯一备注。请在小火箭内添加该节点并填写认证信息。</p>
    <div class="note">导入后在该节点的「代理通过」绑定 PCS-Relay，核对完毕后再把 PCS-Exit 从 REJECT 切至此节点。</div>
  </div>
  <div v-else class="stack">
    <div class="mode-tabs">
      <button :aria-pressed="!editingLink" @click="switchEditor(false)"><PenLine/>手动填写</button>
      <button :aria-pressed="editingLink" @click="switchEditor(true)"><Link2/>链接导入</button>
    </div>
    <template v-if="editingLink">
      <label>落地节点链接<input v-model.trim="link" type="password" autocomplete="off" placeholder="socks5://user:pass@server:1080#名称" @input="invalid = ''" @keyup.enter="pasteLink"></label>
      <p class="hint">支持 SOCKS5、HTTP 和 HTTPS。含特殊字符的账号或密码请使用 URL 编码。</p>
      <p class="error" role="alert" v-if="invalid">{{ invalid }}</p>
      <button class="btn primary" @click="pasteLink">解析并填写</button>
    </template>
    <template v-else>
      <p class="parsed" role="status" v-if="result && !error"><CheckCircle2/>{{ result }}</p>
      <div class="pair">
        <label>节点名称<input v-model="exit.name" placeholder="自定义名称" autocomplete="off" required></label>
        <label>代理协议<select :value="exit.type" @change="setProtocol">
          <option value="socks5">SOCKS5</option><option value="http">HTTP</option><option value="https">HTTPS</option>
        </select></label>
      </div>
      <div class="pair address">
        <label>服务器地址<input v-model.trim="exit.server" :aria-invalid="!!exit.server && error.includes('服务器')" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="输入 IP 地址或域名" required></label>
        <label>端口<input v-model.number="exit.port" type="number" min="1" max="65535" placeholder="1080" required></label>
      </div>
      <div class="pair">
        <label>用户名<input v-model="exit.username" autocomplete="off" spellcheck="false" placeholder="可选"></label>
        <label>密码<span class="password"><input v-model="exit.password" :type="reveal ? 'text' : 'password'" autocomplete="new-password" placeholder="可选">
          <button class="icon" :aria-label="reveal ? '隐藏密码' : '显示密码'" @click="reveal = !reveal"><EyeOff v-if="reveal"/><Eye v-else/></button>
        </span></label>
      </div>
      <p v-if="!error && !result" class="parsed"><CheckCircle2/>节点信息格式正确，实际连通性请在客户端验证。</p>
    </template>
    <p class="hint"><LockKeyhole/>保护域名仅使用此落地。连接失败时阻断请求。</p>
  </div>
</template>
<style scoped>
.parsed, .hint { display: flex; align-items: center; gap: 7px; font-size: 13px }
.parsed { color: var(--teal) }
svg { width: 16px }
.mode-tabs { margin-bottom: 3px }
.mode-tabs button { padding: 11px }
</style>
