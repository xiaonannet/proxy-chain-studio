<script setup lang="ts">
import { ref } from 'vue'
import { CopyPlus, Plus, Trash2 } from 'lucide-vue-next'
import { active, current, newWorkspace, panel, removeCurrentWorkspace, workspaces } from '../studio'
import Modal from './Modal.vue'
import PrivacyPanel from './PrivacyPanel.vue'

defineProps<{ section: 'plans' | 'guide' | 'privacy' }>()
const titles = { plans: '管理方案', guide: '使用指南', privacy: '数据与隐私' }
const confirmDelete = ref(false)
function submit() {
  if (panel.value === 'plans') active.value.name = active.value.name.trim() || '未命名方案'
  panel.value = undefined
}
function removePlan() {
  if (!confirmDelete.value) { confirmDelete.value = true; return }
  removeCurrentWorkspace()
  confirmDelete.value = false
}
</script>
<template>
  <Modal :title="titles[section]">
    <template v-if="panel === 'plans'">
      <label>当前方案<select v-model.number="current" @change="confirmDelete = false"><option v-for="(w,i) in workspaces" :key="i" :value="i">{{ w.name }}</option></select></label>
      <label>编辑名称<input v-model="active.name" maxlength="50"></label>
      <div class="line wrap"><button class="btn" @click="newWorkspace('blank')"><Plus/>新建</button><button class="btn" @click="newWorkspace('copy')"><CopyPlus/>复制当前方案</button>
        <button v-if="workspaces.length>1 && current > 0" class="link danger" @click="removePlan"><Trash2/>{{ confirmDelete ? '确认删除' : '删除' }}</button></div>
      <p>复制方案会一并复制订阅和凭据，仅保留在本页内存中。刷新或关闭前请导出需要的配置。</p>
    </template>
    <PrivacyPanel v-if="panel === 'privacy'"/>
    <template v-if="panel === 'guide'">
      <h4>选择客户端与中转</h4><p>第一步粘贴机场提供的 HTTPS 订阅链接，点击「拉取订阅」。若服务商限制网页读取，请下载后导入文件或粘贴原文。Clash Verge Rev 可直接使用客户端当前订阅。</p>
      <h4>更新订阅</h4><p>在当前方案回到第一步，点击「刷新订阅」，核对中转范围后重新导出。小火箭需先在 App 中添加订阅，再按首页备注勾选中转。</p>
      <h4>为不同服务分配落地</h4><p>第三步添加落地节点，可直接粘贴四段式 SOCKS5。第四步按分类勾选或搜索服务，再为每个服务指定落地。默认使用第一个落地节点，也可以按落地填写自定义域名。</p>
      <p>Google 和 YouTube 在「常用服务」里。Google 覆盖 google.com 下的子域名，单独勾选 Gemini 后，Gemini 的专用域名优先使用它自己的落地。</p>
      <h4>生成并导入</h4><p>在第五步查看安装步骤，复制、下载或扫码传输配置。客户端必须启用规则模式。仅已被客户端接管并匹配的流量受保护。</p>
      <p>小火箭首次使用时，在导出页保持未勾选，按提示在手机上设置。已将「代理通过」设为 PCS-Relay 的落地可以勾选预选，导入后核对即可。</p>
      <h4>核对实际连接</h4><p>导入后进入「测试中心」。在「节点与整链」连接本机 Mihomo 控制器，测量中转节点和落地链的响应时间。「出口 IP」可核对本次浏览器请求使用的公网地址。</p>
      <h4>故障阻断的范围</h4><p>保护域名的 UDP 会被拒绝，TCP 仅允许经过指定的落地节点。中转为空或落地拨号失败时不能访问这些域名。服务商可能自行轮换实际出口 IP，请在客户端核对。</p>
      <p>浏览器启用「安全 DNS」后可能直接通过 IP 联网。Mihomo 和 Clash Verge 的配置会尝试识别其中的域名，网站启用 ECH 时无法识别，建议关闭「安全 DNS」。</p>
      <p>Clash Verge 中出现「PCS · 生成失败已阻断」分组，表示脚本无法处理当前订阅，代理流量已全部阻断。请更新订阅，或到脚本日志查看原因。</p>
      <button class="btn" @click="newWorkspace('sample')">载入独立示例方案</button>
    </template>

    <template #footer><button class="btn primary" @click="submit">完成</button></template>
  </Modal>
</template>
