<script setup lang="ts">
import { ref } from 'vue'
import { FileLock2, Globe2, KeyRound, Laptop, Link2, ShieldCheck, Trash2 } from 'lucide-vue-next'
import { clearSession, workspaces } from '../studio'

const confirmClear = ref(false)
const disclosures = [
  { icon: Link2, label: '拉取订阅', detail: '浏览器只向你填写的服务商地址请求订阅。链接里的凭据会发给该服务商，工作台没有订阅中转服务器。' },
  { icon: Laptop, label: '配置自检与分流模拟', detail: '在本机完成。输入的测试地址只用于匹配规则。' },
  { icon: KeyRound, label: '节点与整链测速', detail: '密钥仅发送给本机控制器。由客户端通过所选链路访问 gstatic，测速站可见请求的出口 IP。普通 SOCKS5 认证使用明文，中转方可能看到落地凭据。' },
  { icon: Globe2, label: '出口 IP 核对', detail: '点击检测才会向 Net.Coffee 查询当前公网地址。预期 IP 在浏览器内比对。打开检测网站会向该网站发送普通浏览请求。工作台的检测请求不包含订阅链接或代理密码。' },
  { icon: FileLock2, label: '导出与扫码', detail: '文件和剪贴板可能含有原始凭据。扫码传输使用独立解锁码加密。客户端唤起码直接包含你提供的托管链接，请勿公开。' },
]
</script>

<template>
  <div class="summary"><ShieldCheck/><span>方案只保存在当前页面的内存里。工作台没有账号系统、云端存储或第三方统计。</span></div>
  <div class="explanations">
    <div v-for="item in disclosures" :key="item.label" class="disclosure">
      <component :is="item.icon"/>
      <div><b>{{ item.label }}</b><p>{{ item.detail }}</p></div>
    </div>
  </div>
  <div class="clear">
    <p v-if="confirmClear" role="alert">将清除本页 {{ workspaces.length }} 个方案、订阅和凭据。已经下载的文件和剪贴板需单独清理。</p>
    <div class="line wrap">
      <button v-if="confirmClear" class="btn" @click="confirmClear = false">取消</button>
      <button class="btn erase" @click="confirmClear ? clearSession() : confirmClear = true">
        <Trash2/>{{ confirmClear ? '确认清空' : '清空本页数据' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.summary, .disclosure { display: flex; align-items: start; gap: 12px }
.summary { background: var(--mint); color: var(--teal); padding: 14px; border-radius: 12px; line-height: 1.65 }
.summary svg, .disclosure svg { margin-top: 2px }
.disclosure svg { color: var(--muted); width: 18px }
.disclosure + .disclosure { margin-top: 16px }
.disclosure p, .clear p { font-size: 13px; margin-top: 4px; line-height: 1.6 }
.clear { border-top: 1px solid var(--border); padding-top: 14px }
.clear p { margin-bottom: 12px }
.erase { color: var(--action); font-size: 13px }
</style>
