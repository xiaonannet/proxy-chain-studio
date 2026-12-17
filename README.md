<div align="center">

<img src="public/mark.svg" width="60" alt="">

# ProxyChain Studio

在浏览器里创建代理链，为指定服务固定落地节点，让内网直连，其他网站沿用原有规则。

**[打开工作台](https://xiaonannet.github.io/proxy-chain-studio/)**　·　[下载 Web 版](https://github.com/xiaonannet/proxy-chain-studio/releases/latest)　·　[更新记录](CHANGELOG.md)　·　[反馈问题](https://github.com/xiaonannet/proxy-chain-studio/issues)

</div>

## 工作台如何运作

工作台把你的订阅和分流设置生成配置，手机或电脑上的代理客户端负责实际联网。比如，你可以把中转从香港换到东京，Claude 和 ChatGPT 仍使用同一个落地节点。

[![ProxyChain Studio 架构总览。浏览器工作台读取订阅和用户设置，生成配置交给代理客户端执行。测试中心支持导出前自检和启用后的联网验证。](docs/images/architecture.png)](docs/images/architecture.png)

<p align="center">
  <a href="docs/images/architecture.png">查看大图</a>　·　<a href="https://raw.githubusercontent.com/xiaonannet/proxy-chain-studio/main/docs/images/architecture.excalidraw">Excalidraw 可编辑源图</a>
</p>

## 快速上手

第一次使用可以点 **载入示例**，在测试中心试试分流模拟。示例地址仅供演示。

1. **导入订阅**　选择客户端，粘贴服务商提供的 HTTPS 链接并点击「拉取订阅」。也可导入文件或粘贴文本。
2. **选择中转**　从候选列表中勾选节点，选用手动、自动优选或故障切换。
3. **指定落地**　填写落地信息或导入代理链接。小火箭使用设备上的节点备注。
4. **设置分流**　勾选服务或填写域名，按需展开内网和 DNS 设置。
5. **生成与导出**　复制、下载或扫码传输配置，在客户端导入并启用规则模式。

点击链路预览里的节点可返回修改。方案只保留在当前页面，刷新或关闭前请导出。

## 使用指南

<details>
<summary><strong>订阅链接拉取失败，或者只有节点没有规则？</strong></summary>

浏览器直接向订阅服务商请求数据。服务商限制跨域读取或要求跳转时，请从服务商处下载配置，在第一步切换到「本地文件」导入。

支持 Clash / Mihomo YAML、Shadowrocket 配置，以及纯文本或 Base64 编码的常见节点列表。只有节点链接时，生成的 Mihomo 配置让其他流量走「订阅节点」分组。部分特殊协议参数无法转换时会提示跳过的数量。

点击「刷新订阅」可更新列表。失败时保留上次可用的配置。更新后请核对中转范围并重新导出。

</details>

<details>
<summary><strong>如何导入 Clash Verge Rev、Mihomo 或小火箭？</strong></summary>

**Clash Verge Rev**　将生成的 JS 粘贴到「订阅 → 全局扩展脚本」。网页拉取方便预览和勾选中转，脚本实际读取客户端当前订阅。请确保两边使用同一订阅，已在客户端订阅也可以跳过网页拉取。

**Mihomo**　下载合并后的 YAML，在客户端中作为本地配置导入。通过 `PCS · 中转选择` 切换策略。配置以 Mihomo v1.19.35 校验，独立筛选中转时可能额外拉取一次 HTTP 提供器。

**Shadowrocket（实验性）**　网页可从节点列表提取备注，另行导入 .conf 可保留原规则。中转和落地备注必须不同，并分别与小火箭首页对应。

1. 在设备上添加订阅和落地节点，导入 .conf，全局路由选「配置」并关闭「启用回退」。
2. 在落地节点详情中，将「代理通过」设为 `PCS-Relay`。
3. 核对绑定后，把 `PCS-Exit` 从 `REJECT` 切换到落地节点。真机断链行为仍待验证。

</details>

<details>
<summary><strong>如何扫码传到手机？</strong></summary>

选择「扫码传输」，用手机相机打开接收页，下载或分享给客户端。配置太大时，可使用自己托管的 HTTPS 配置文件直链生成客户端唤起码。

配置文件、二维码和剪贴板可能包含凭据。只在可信设备间传递，提交问题前请先脱敏。

</details>

<details>
<summary><strong>怎样确认分流、连接和出口 IP？</strong></summary>

在 **测试中心** 使用配置自检和分流模拟。载入示例后，可以对比以下结果。

| 测试目标 | 预计结果 |
| --- | --- |
| `api.anthropic.com` · TCP | 通过固定落地访问 |
| `chatgpt.com` · UDP | 阻断请求 |
| `git.corp.example` | 内网直连 |
| `mail.google.com` | 沿用原订阅规则 |

**节点与整链**　启用配置后，填写本机 Mihomo 控制器地址和密钥。可测单节点、批量测速，或通过整条代理链访问 `www.gstatic.com/generate_204`。连接失败时请核对本地网络权限及允许访问控制器的网页来源。

**出口 IP**　在分流步骤勾选「使用固定出口核对 IP」，生成并启用配置，再点击「检测当前出口」。浏览器向 ipify 查询本次请求的出口，预期地址在本地比对。落地节点固定后，公网 IP 仍可能由服务商轮换。

</details>

<details>
<summary><strong>本地开发与独立部署</strong></summary>

使用 Node.js 22.21+ 和 pnpm 10。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

用 `pnpm check`、`pnpm test`、`pnpm build` 检查并构建。把 `dist/` 的内容部署到静态服务器，或下载 [Release](https://github.com/xiaonannet/proxy-chain-studio/releases/latest) 中的 Web ZIP，按 `SHA256SUMS.txt` 校验后解压部署。

`develop` 通过 CI 后更新 GitHub Pages。指向 `main` 历史且匹配项目版本的 `vX.Y.Z` 标签触发发布。

</details>

---

[MIT 许可证](LICENSE)　·　[开发分支](https://github.com/xiaonannet/proxy-chain-studio/tree/develop)　·　[构建状态](https://github.com/xiaonannet/proxy-chain-studio/actions/workflows/ci.yml)
