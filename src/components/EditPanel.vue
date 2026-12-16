<script setup lang="ts">
import { computed, ref } from 'vue'
import { CopyPlus, FileUp, Plus, Trash2 } from 'lucide-vue-next'
import { matchRoute, parseProxyUrl } from '../engine/inputs'
import { mihomoCandidates } from '../engine/mihomo'
import { shadowrocketConf } from '../engine/shadowrocket'
import { active, current, fields, lanRanges, modes, newWorkspace, notify, original, panel, plan, rocket,
  relayUnavailable, services, workspaces } from '../studio'
import ExitForm from './ExitForm.vue'
import Modal from './Modal.vue'
import RelaySettings from './RelaySettings.vue'
import ServiceList from './ServiceList.vue'

const titles = {
  plans: '管理方案', source: '导入原配置', relays: '中转节点', exit: '落地节点', rules: '分流规则',
  dns: 'DNS 设置', detector: '规则检测', guide: '使用指南', url: '导入落地链接', privacy: '本地处理',
  intranet: '内网直连', export: '配置导出',
}
const source = ref(original.value)
const link = ref('')
const target = ref('api.anthropic.com')
const error = ref('')
const fileInput = ref<HTMLInputElement>()
const confirmDelete = ref(false)
const result = computed(() => {
  if (!target.value.trim()) return ''
  try {
    const match = matchRoute(target.value, plan.value)
    if (match === 'direct') return '内网直连 · DIRECT'
    if (match === 'original') return rocket.value && !original.value ? '其他流量 · 默认代理' : '其他流量 · 沿用原订阅规则'
    if (active.value.client === 'mihomo' && !original.value.trim()) return '保护域名 · 待导入原始 YAML'
    if (relayUnavailable(plan.value)) return '保护域名 · 无可用中转，阻断访问'
    if (!plan.value.exit.name || (!rocket.value && !plan.value.exit.server)) return '保护域名 · 待配置落地节点'
    return '保护域名 · ' + modes[fields.value.relayMode] + ' → ' + (plan.value.exit.name || '待配置落地') + '，UDP 阻断'
  } catch (err) { return (err as Error).message }
})
async function readSource(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  if (file.size > 4 * 1024 * 1024) { error.value = '请选择 4 MB 以内的文本配置。'; return }
  try { source.value = await file.text(); error.value = '' }
  catch { error.value = '读取失败，请检查文件或直接粘贴。' }
}
function submit() {
  try {
    if (panel.value === 'url') {
      fields.value.exit = parseProxyUrl(link.value)
      notify('已写入落地节点')
    }
    if (panel.value === 'source') {
      if (source.value.length > 4 * 1024 * 1024) throw new Error('配置超过 4 MB，请精简后导入。')
      if (rocket.value) {
        shadowrocketConf({ ...plan.value, exit: { ...plan.value.exit, name: plan.value.exit.name || 'PCS临时检查' } }, source.value)
        active.value.conf = source.value
      } else {
        const pool = mihomoCandidates({ ...plan.value, relayNames: [], providerNames: [] }, source.value)
        if (source.value.trim() && !/(?:^|[\s{,])["']?(?:proxies|proxy-providers|rules|proxy-groups)["']?\s*:/m.test(source.value)) {
          throw new Error('未找到节点或分流规则，请导入 Clash / Mihomo YAML。')
        }
        active.value.yaml = source.value
        notify('找到 ' + pool.nodes.length + ' 个可用节点，' + pool.providers.length + ' 个提供器')
      }
      if (!source.value.trim()) notify('已移除原配置')
    }
    if (panel.value === 'plans' && !active.value.name.trim()) throw new Error('请填写方案名称。')
    panel.value = undefined
  } catch (err) { error.value = (err as Error).message }
}
function removePlan() {
  if (!confirmDelete.value) { confirmDelete.value = true; return }
  workspaces.splice(current.value, 1)
  current.value = 0
  confirmDelete.value = false
}
</script>
<template>
  <Modal :title="titles[panel!]">
    <template v-if="panel === 'source'">
      <p>导入{{ rocket ? '小火箭 .conf' : 'Clash / Mihomo YAML' }}，保留原有分流规则。{{ active.client === 'verge' ? '生成扩展脚本时可跳过，脚本会读取客户端当前订阅。' : '' }}</p>
      <input ref="fileInput" hidden type="file" :accept="rocket ? '.conf,.txt' : '.yaml,.yml,.txt'" @change="readSource">
      <button class="file-pick" @click="fileInput?.click()"><FileUp/>选择本地文件</button>
      <label>或粘贴配置文本<textarea v-model="source" class="code" rows="9" spellcheck="false" :placeholder="rocket ? '[General] …' : 'proxies: …'"></textarea></label>
      <div class="line"><small>原始文件仅在此页面读取</small><button class="link" @click="source = ''">清空文本</button></div>
    </template>
    <RelaySettings v-if="panel === 'relays'"/>
    <template v-if="panel === 'exit'">
      <button v-if="!rocket" class="link" @click="panel = 'url'">粘贴代理链接自动填写</button>
      <ExitForm/>
      <p class="note">受保护域名只使用指定落地节点。固定节点无法防止服务商在后台轮换公网 IP。</p>
    </template>
    <template v-if="panel === 'url'">
      <label>代理链接<input v-model="link" type="password" autocomplete="off" placeholder="socks5://user:pass@server:1080#名称" @keyup.enter="submit"></label>
      <p>支持 SOCKS5、HTTP 和 HTTPS。含特殊字符的账号或密码请使用 URL 编码。</p>
    </template>
    <template v-if="panel === 'rules'">
      <label>自定义保护域名<textarea v-model="active.customDomains" placeholder="每行一个域名或网址，自动包含子域名"></textarea></label>
      <div class="line"><b>预设服务 · 已选 {{ active.selected.length }} 个</b>
        <button class="link" @click="active.selected = active.selected.length === services.length ? [] : services.map(s => s.name)">{{ active.selected.length === services.length ? '清空预设' : '全部选择' }}</button>
      </div>
      <ServiceList/>
    </template>
    <template v-if="panel === 'intranet'">
      <label>内网域名<textarea v-model="active.privateDomains" placeholder="corp.example&#10;填写主域名即可覆盖其子域名"></textarea></label>
      <label>直连网段（CIDR）<textarea v-model="active.ranges" rows="4" placeholder="10.0.0.0/8"></textarea></label>
      <div class="line"><button class="link" @click="active.ranges = lanRanges.join('\n')">恢复常用私有网段</button>
        <button class="link" @click="panel = 'dns'">配置内网 DNS</button></div>
      <p class="note">与保护域名重叠时会提示冲突。其余访问沿用导入的原始分流规则。</p>
    </template>
    <template v-if="panel === 'dns'">
      <p v-if="rocket">小火箭的受保护域名依赖代理远端解析。导入后请检查客户端的 DNS 和回退选项。</p>
      <template v-else>
        <label>保护域名的 DoH 地址<input v-model.trim="fields.aiDns" placeholder="留空沿用原 DNS"></label>
        <div class="chips"><button v-for="ip in ['1.1.1.1','8.8.8.8']" :key="ip" @click="fields.aiDns = 'https://' + ip + '/dns-query'">{{ ip }}</button><button @click="fields.aiDns = ''">沿用原配置</button></div>
      </template>
      <label>内网域名 DNS<input v-model.trim="fields.intranetDns" placeholder="system 或内网 DNS 地址"></label>
      <div class="chips"><button @click="fields.intranetDns = 'system'">系统 DNS</button><button @click="fields.intranetDns = ''">沿用原配置</button></div>
      <p class="note">内网域名会使用指定的内网解析器。{{ rocket ? '' : '指定的 DoH 经固定出口访问。' }}其他域名保留原 DNS 策略。</p>
    </template>
    <template v-if="panel === 'detector'">
      <label>测试目标<input v-model="target" placeholder="域名、网址或 IP 地址" autocapitalize="off"></label>
      <div class="chips"><button v-for="s in ['api.anthropic.com','192.168.1.1','example.org']" :key="s" @click="target = s">{{ s }}</button></div>
      <output class="note">{{ result || '输入目标，查看匹配结果' }}</output>
      <p>按当前方案预览新增规则。实际连通性和原订阅的后续规则由客户端判定。</p>
    </template>
    <template v-if="panel === 'plans'">
      <label>当前方案<select v-model.number="current" @change="confirmDelete = false"><option v-for="(w,i) in workspaces" :key="i" :value="i">{{ w.name }}</option></select></label>
      <label>编辑名称<input v-model="active.name" maxlength="50"></label>
      <div class="line wrap"><button class="btn" @click="newWorkspace('blank')"><Plus/>新建</button><button class="btn" @click="newWorkspace('copy')"><CopyPlus/>复制当前方案</button>
        <button v-if="workspaces.length>1" class="link danger" @click="removePlan"><Trash2/>{{ confirmDelete ? '确认删除' : '删除' }}</button></div>
      <p>方案仅在当前标签页保留，刷新或关闭前请导出需要的配置。</p>
    </template>
    <template v-if="panel === 'privacy'">
      <p>导入、规则合并和二维码生成均在浏览器中完成。订阅和凭据仅保存在页面内存中，刷新或关闭会清空方案。</p>
      <p>下载文件、复制内容和配置二维码可能包含密码与订阅密钥，请仅在可信设备间传递。扫码页面从链接片段读取数据，读取后清除地址栏片段。</p>
    </template>
    <template v-if="panel === 'guide'">
      <h4>选择客户端与中转</h4><p>Clash Verge Rev 可直接使用当前订阅。Mihomo 需导入原 YAML。小火箭可导入原 .conf，并填写首页节点备注。</p>
      <h4>指定落地和分流规则</h4><p>填写落地地址或从链接导入。勾选需要保护的服务，使用「规则检测」预览域名或 IP 的去向。</p>
      <h4>生成并导入</h4><p>选择「生成配置」查看安装步骤。客户端必须启用规则模式。仅已被客户端接管并匹配的流量受保护。</p>
      <h4>故障阻断的范围</h4><p>保护域名的 UDP 会被拒绝，TCP 仅允许经过指定的落地节点。中转为空或落地拨号失败时不能访问这些域名。服务商可能自行轮换实际出口 IP，请在客户端核对。</p>
      <button class="btn" @click="newWorkspace('sample')">载入独立示例方案</button>
    </template>
    <div v-if="error" role="alert" class="error">{{ error }}</div>
    <template #footer>
      <button class="btn primary" @click="submit">{{ panel === 'url' || panel === 'source' ? '应用配置' : '完成' }}</button>
    </template>
  </Modal>
</template>
