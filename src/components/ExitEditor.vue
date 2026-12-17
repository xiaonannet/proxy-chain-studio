<script setup lang="ts">
import { computed, ref } from 'vue'
import { CheckCircle2, Eye, EyeOff, Link2, LockKeyhole, PenLine } from 'lucide-vue-next'
import { active, fields, rocket, exits } from '../studio'
import { parseProxyUrl, exitNode } from '../engine/inputs'


const props = defineProps<{ index: number }>()
const item = computed(() => active.value.additional[props.index - 1])
const exit = computed(() => exits.value[props.index])
const alias = computed({
  get: () => exit.value.name,
  set: (value: string) => {
    if (!props.index) active.value.rocketExit = value
    else item.value.rocketName = value
  },
})
const emit = defineEmits<{ busy: [value: boolean] }>()
const revealUsername = ref(false)
const revealPassword = ref(false)
const revealServer = ref(false)
const editingLink = ref(false)
const link = ref('')
const result = ref('')
const invalid = ref('')
const error = computed(() => {
  try {
    const node = exitNode(exit.value, active.value.client)
    if (exits.value.some((other, i) => i !== props.index && other.name.trim().toLowerCase() === node.name.toLowerCase())) return '请使用不同的节点名称。'
    return ''
  } catch (err) { return (err as Error).message }
})
const standardPorts = { socks5: 1080, http: 80, https: 443 }
function setProtocol(event: Event) {
  const type = (event.target as HTMLSelectElement).value as typeof exit.value.type
  if (exit.value.port === standardPorts[exit.value.type]) exit.value.port = standardPorts[type]
  exit.value.type = type
}
function pasteLink() {
  try {
    const node = parseProxyUrl(link.value)
    if (!link.value.includes('#') && exit.value.name.trim()) node.name = exit.value.name.trim()
    if (props.index === 0) fields.value.exit = node
    else item.value.node = node
    switchEditor(false)
    result.value = '已在本机解析并清除原链接，请核对节点信息。'
  } catch (err) {
    invalid.value = (err as Error).message
  }
}
function switchEditor(importing: boolean) {
  if (editingLink.value === importing) return
  revealServer.value = revealUsername.value = revealPassword.value = false
  link.value = invalid.value = result.value = ''
  editingLink.value = importing
  emit('busy', importing)
}
</script>
<template>
  <div v-if="rocket" class="stack">
    <label>小火箭首页的落地节点名称<input v-model.trim="alias" placeholder="例如 美国住宅 A" autocomplete="off"></label>
    <p class="hint">使用小火箭首页的唯一备注。请在小火箭内添加该节点并填写认证信息。</p>
    <div class="note">导入后在该节点的「代理通过」绑定 PCS-Relay，核对完毕后再把 {{ props.index ? 'PCS-Exit-' + (props.index + 1) : 'PCS-Exit' }} 从 REJECT 切至此节点。</div>
  </div>
  <div v-else class="stack">
    <div class="mode-tabs">
      <button :aria-pressed="!editingLink" @click="switchEditor(false)"><PenLine/>手动填写</button>
      <button :aria-pressed="editingLink" @click="switchEditor(true)"><Link2/>链接导入</button>
    </div>
    <template v-if="editingLink">
      <label>落地节点链接<input v-model.trim="link" type="password" autocomplete="off" spellcheck="false"
        placeholder="粘贴代理链接或四段式 SOCKS5 信息" @input="invalid = ''" @keyup.enter="pasteLink"></label>
      <div class="examples">
        <code>socks5://地址:端口:用户名:密码</code>
        <code>socks5://用户名:密码@地址:端口</code>
        <small>第一种可省略 socks5://，第二种也支持 HTTP 和 HTTPS。账号或密码中的特殊字符请先做 URL 编码。</small>
      </div>
      <p class="error" role="alert" v-if="invalid">{{ invalid }}</p>
      <button class="btn primary" :disabled="!link" @click="pasteLink">解析并填写</button>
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
        <div class="credential">
          <label for="exit-server">服务器地址</label>
          <span class="password">
            <input id="exit-server" v-model.trim="exit.server" :type="revealServer ? 'text' : 'password'"
              :aria-invalid="!!exit.server && error.includes('服务器')" autocapitalize="off" autocomplete="off"
              spellcheck="false" placeholder="输入 IP 地址或域名" required>
            <button class="icon" :aria-label="revealServer ? '隐藏地址' : '显示地址'" @click="revealServer = !revealServer">
              <EyeOff v-if="revealServer"/><Eye v-else/>
            </button>
          </span>
        </div>
        <label>端口<input v-model.number="exit.port" type="number" min="1" max="65535" placeholder="1080" required></label>
      </div>
      <div class="pair">
        <div class="credential">
          <label for="exit-user">用户名</label>
          <span class="password">
            <input id="exit-user" v-model="exit.username" :type="revealUsername ? 'text' : 'password'"
              autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="可选">
            <button type="button" class="icon" :aria-label="revealUsername ? '隐藏用户名' : '显示用户名'"
              @click="revealUsername = !revealUsername"><EyeOff v-if="revealUsername"/><Eye v-else/></button>
          </span>
        </div>
        <div class="credential">
          <label for="exit-password">密码</label>
          <span class="password">
            <input id="exit-password" v-model="exit.password" :type="revealPassword ? 'text' : 'password'"
              autocomplete="new-password" autocapitalize="off" spellcheck="false" placeholder="可选">
            <button type="button" class="icon" :aria-label="revealPassword ? '隐藏密码' : '显示密码'"
              @click="revealPassword = !revealPassword"><EyeOff v-if="revealPassword"/><Eye v-else/></button>
          </span>
        </div>
      </div>
      <p v-if="!error && !result" class="parsed"><CheckCircle2/>节点信息格式正确，实际连通性请在客户端验证。</p>
    </template>
    <p v-if="!editingLink && exit.username && exit.type !== 'https'" class="hint">
      <LockKeyhole/>工作台在本机处理账号密码。{{ exit.type.toUpperCase() }} 认证未启用 TLS，请使用可信中转。
    </p>
    <p v-else class="hint"><LockKeyhole/>账号密码仅在本机填写和生成配置，导出的文件可能包含明文凭据。</p>
  </div>
</template>
<style scoped>
.parsed, .hint { display: flex; align-items: center; gap: 7px; font-size: 13px }
.parsed { color: var(--teal) }
svg { width: 16px }
.mode-tabs { margin-bottom: 3px }
.mode-tabs button { padding: 11px }
.examples, .credential { display: grid; gap: 7px; min-width: 0 }
.examples { background: var(--soft); padding: 14px; border-radius: 10px; overflow-wrap: anywhere }
.examples code { font-size: 13px }
</style>
