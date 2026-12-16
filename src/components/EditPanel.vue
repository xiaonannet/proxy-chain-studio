<script setup lang="ts">
import { ref } from 'vue'
import { CopyPlus, Plus, Trash2 } from 'lucide-vue-next'
import { active, current, newWorkspace, panel, workspaces } from '../studio'
import Modal from './Modal.vue'

defineProps<{ section: 'plans' | 'guide' | 'privacy' }>()
const titles = { plans: '管理方案', guide: '使用指南', privacy: '本地处理' }
const confirmDelete = ref(false)
function submit() {
  if (panel.value === 'plans') active.value.name = active.value.name.trim() || '未命名方案'
  panel.value = undefined
}
function removePlan() {
  if (!confirmDelete.value) { confirmDelete.value = true; return }
  workspaces.splice(current.value, 1)
  for (const workspace of workspaces) {
    if (workspace.sampleOrigin === current.value) workspace.sampleOrigin = 0
    if (workspace.sampleOrigin > current.value) workspace.sampleOrigin--
  }
  current.value = 0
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
      <p>方案仅在当前标签页保留，刷新或关闭前请导出需要的配置。</p>
    </template>
    <template v-if="panel === 'privacy'">
      <p>导入、规则合并和二维码生成均在浏览器中完成。测试中心的联网检查仅在手动触发后执行。订阅和凭据仅保存在页面内存中，刷新或关闭会清空方案。</p>
      <p>下载文件、复制内容和配置二维码可能包含密码与订阅密钥，请仅在可信设备间传递。扫码页面从链接片段读取数据，读取后清除地址栏片段。</p>
    </template>
    <template v-if="panel === 'guide'">
      <h4>选择客户端与中转</h4><p>Clash Verge Rev 可直接使用当前订阅。Mihomo 需导入原 YAML。小火箭可导入原 .conf，并填写首页节点备注。</p>
      <h4>指定落地和分流规则</h4><p>填写落地地址或从链接导入。勾选需要保护的服务，在「测试中心」模拟域名和 IP 的分流结果。</p>
      <h4>生成并导入</h4><p>在第五步查看安装步骤，复制、下载或扫码传输配置。客户端必须启用规则模式。仅已被客户端接管并匹配的流量受保护。</p>
      <h4>核对实际连接</h4><p>导入后进入「测试中心」。在「节点与整链」连接本机 Mihomo 控制器，测量中转节点和落地链的响应时间。「出口 IP」可核对本次浏览器请求使用的公网地址。</p>
      <h4>故障阻断的范围</h4><p>保护域名的 UDP 会被拒绝，TCP 仅允许经过指定的落地节点。中转为空或落地拨号失败时不能访问这些域名。服务商可能自行轮换实际出口 IP，请在客户端核对。</p>
      <button class="btn" @click="newWorkspace('sample')">载入独立示例方案</button>
    </template>

    <template #footer><button class="btn primary" @click="submit">完成</button></template>
  </Modal>
</template>
