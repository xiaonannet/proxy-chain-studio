<div align="center">

<img src="public/mark.svg" width="64" alt="">

# ProxyChain Studio

**在浏览器里选中转、固定落地节点，为指定域名生成链式代理配置。**

[打开工作台](https://xiaonannet.github.io/proxy-chain-studio/) · [开发分支](https://github.com/xiaonannet/proxy-chain-studio/tree/develop) · [反馈问题](https://github.com/xiaonannet/proxy-chain-studio/issues)

[![CI](https://github.com/xiaonannet/proxy-chain-studio/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/xiaonannet/proxy-chain-studio/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/License-MIT-05a58b.svg)](LICENSE)

</div>

选中服务或添加域名，指定一个 SOCKS5、HTTP 或 HTTPS 落地节点。中转支持手动选择、自动优选和故障切换。内网可指定直连网段与 DNS，其他流量沿用原配置的分流规则。

## 快速使用

先点 **载入示例** 体验。示例使用保留地址，实际使用时请切回自己的方案。按「客户端与订阅 → 中转节点 → 落地节点 → 分流规则 → 生成与导出」完成设置。点击链路预览中的节点可返回修改，手机上点 **查看链路预览** 展开。

| 客户端 | 导入方式 |
| --- | --- |
| Clash Verge Rev | 复制 JS 到「订阅 → 全局扩展脚本」。脚本从当前订阅读取中转节点。 |
| Mihomo | 导入原始 YAML，选择中转范围，下载合并后的 YAML。在 `PCS · 中转选择` 切换策略。 |
| Shadowrocket（实验性） | 填写首页节点备注，可合并原 .conf。导入后将落地节点的「代理通过」绑定到 `PCS-Relay`，关闭全局回退，确认后把 `PCS-Exit` 从 REJECT 切到落地节点。 |

**扫码传输** 将压缩后的配置或脚本参数放进链接片段。用手机相机扫码，在接收页下载或分享给客户端。较大的 YAML 或 .conf 可使用自己的 HTTPS 文件直链生成客户端唤起码。

## 测试中心

- 导出前运行配置自检，输入域名、网址或 IP，切换 TCP 和 UDP 查看预计去向。
- 导入后，在「节点与整链」填写本机 Mihomo 控制器地址和密钥。浏览器需获准访问本机，控制器需允许当前网页来源。读取已启用的 PCS 链路后，可测单个节点、批量测速或测试整链。测速目标为 Google 的 `generate_204`。
- 在分流步骤勾选「使用固定出口核对 IP」，重新生成并启用配置。点击检测后，浏览器访问 `api64.ipify.org`，在本地对比预期 IP 和本次请求的实际出口。该结果仅代表此请求。

## 使用边界

- 开启客户端规则模式。对客户端接管且命中的保护域名，UDP 拒绝，TCP 仅走指定落地。没有可用中转或落地连接失败时访问受阻。供应商轮换公网 IP 需另行核验。
- Mihomo 以 v1.19.35 校验。HTTP 提供器为隔离中转筛选可能额外拉取一次。小火箭的绑定和断链行为需在设备上复核。
- 方案在当前页面内存中处理，刷新即清空。文件、二维码和剪贴板可能包含凭据，仅在可信设备间传递。提交问题前请脱敏。

## 本地开发

使用 Node.js 22.21+ 与 pnpm 10。执行 `pnpm install --frozen-lockfile` 和 `pnpm dev` 启动。运行 `pnpm check`、`pnpm test`、`pnpm build` 验证并生成静态目录 `dist/`。

`develop` 推送通过 CI 后自动部署 GitHub Pages。位于 `main` 历史且匹配项目版本的 `vX.Y.Z` 标签触发 Web 压缩包和 SHA-256 校验文件发布。
