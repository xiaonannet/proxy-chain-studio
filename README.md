<div align="center">

<img src="public/mark.svg" width="60" alt="">

# ProxyChain Studio

在浏览器里创建代理链，为指定服务固定落地节点，让内网直连，其他网站沿用原有规则。

**[打开工作台](https://xiaonannet.github.io/proxy-chain-studio/)**　·　[下载 Web 版](https://github.com/xiaonannet/proxy-chain-studio/releases/latest)　·　[更新记录](CHANGELOG.md)　·　[反馈问题](https://github.com/xiaonannet/proxy-chain-studio/issues)

</div>

## 工作台如何运作

工作台根据订阅和分流设置生成配置，由手机或电脑上的代理客户端联网。例如，让 OpenAI 走美国住宅 A、Claude 走美国住宅 B。切换中转后，两个服务仍各用指定的落地。某条链连接失败时，该服务的请求会被阻断。

[![ProxyChain Studio 架构总览。浏览器工作台读取订阅和用户设置，生成配置交给代理客户端执行。测试中心支持导出前自检和启用后的联网验证。](docs/images/architecture.png)](docs/images/architecture.png)

<p align="center">
  <a href="docs/images/architecture.png">查看大图</a>　·　<a href="https://raw.githubusercontent.com/xiaonannet/proxy-chain-studio/main/docs/images/architecture.excalidraw">Excalidraw 可编辑源图</a>
</p>

## 快速上手

第一次使用可以点 **载入示例**，在测试中心试试分流模拟。示例地址仅供演示。

1. **导入订阅**　选择客户端，粘贴服务商提供的 HTTPS 链接并点击「拉取订阅」。也可导入文件或粘贴文本。
2. **选择中转**　从候选列表中勾选节点，选用手动、自动优选或故障切换。可展开疑似订阅提示，按需选择。
3. **指定落地**　可直接粘贴 `地址:端口:用户名:密码` 或 `socks5://用户名:密码@地址:端口`。点「添加落地」可继续添加。小火箭使用设备上的节点备注。
4. **设置分流**　按分类勾选服务，也能搜名称、中文别名或域名。有多个落地时用下拉框逐个指定，也可按落地填写自定义域名。
5. **生成与导出**　复制、下载或扫码传输配置，在客户端导入并启用规则模式。

点击链路预览里的节点可返回修改。方案只保留在当前页面，刷新或关闭前请导出。

## 使用指南

<details>
<summary><strong>怎样为 Google、YouTube 和 Gemini 分别选落地？</strong></summary>

第四步默认勾选 OpenAI、Claude、Gemini 和 Cloudflare 验证。在「常用服务」勾选 Google 和 YouTube，再到「为服务指定落地」分别选择出口。「全选本类」和「清空本类」只影响所在分类。

| 分类 | 可选服务 |
| --- | --- |
| AI 对话 | OpenAI、Claude、Gemini、NotebookLM、Meta AI / Muse、Grok、Copilot、Perplexity、Mistral、DeepSeek、Kimi、Qwen、Z.ai、Dola、Poe、Genspark、Manus、Character.AI、Duck.ai、You.com、Venice、Pi |
| AI 编程 | GitHub Copilot、Cursor、Devin / Windsurf、Antigravity、Kiro、Trae、JetBrains AI、Augment、Factory、Warp、OpenCode、Cline、Kilo Code、Replit、Lovable、Bolt、v0 |
| AI 模型平台 | OpenRouter、Hugging Face、Groq、Cerebras、Together AI、Fireworks AI、Replicate、fal、NVIDIA NIM、Cohere、Ollama、Arena |
| AI 创作与办公 | Midjourney、Google Labs、Runway、Kling、MiniMax、Luma、Pika、Higgsfield、HeyGen、Suno、Udio、ElevenLabs、FLUX、Ideogram、Leonardo.Ai、Krea、Stability AI、Adobe Firefly、PixPix、Civitai、Notion、DeepL、Grammarly、Gamma |
| 常用服务 | Google、YouTube、GitHub、Wikipedia、Bing、Netflix、Spotify、Cloudflare 验证、reCAPTCHA、hCaptcha |
| 社交与通讯 | X、Telegram、Instagram、Discord、Facebook、Reddit、WhatsApp、LinkedIn |

Google 覆盖 `google.com` 及其子域名，包括 Gmail。单独勾选 Gemini 时，`gemini.google.com` 等更具体的规则优先。YouTube 包含播放和缩略图域名，可独立选择。用「测试中心 → 分流模拟」检查每个域名实际匹配的规则。

Cloudflare 验证只覆盖人机验证使用的 `challenges.cloudflare.com`，不含 `cloudflare.com` 的其他服务。它由多个网站共用，只能指定一个落地。

reCAPTCHA 与谷歌搜索共用 `www.google.com`，默认不勾选。单独勾选后，谷歌搜索网页也会走它的落地。同时勾选 Google 时，`google.com` 下的验证跟随 Google 的落地。

很多 AI 产品使用多个域名，例如 Muse 使用 `muse.ai` 和 `meta.ai`，可灵使用 `kling.ai` 和 `klingai.com`。预设收录了已知的登录、接口和内容域名，会一起走同一个落地。鼠标悬停在服务上可查看完整列表。Meta AI / Muse 使用 Facebook 或 Instagram 账号登录时，请一并勾选对应服务。

预设只匹配列出的域名及其子域名。共享登录页和其他地区站点可能走其他规则。

在 Mihomo 和 Clash Verge 中，应用直接通过 IP 联网时，配置会从连接中识别域名，再按保护规则处理。连接未携带域名，或网站启用了 ECH 时无法识别，建议关闭浏览器的「安全 DNS」。小火箭配置不含这项识别。

</details>

<details>
<summary><strong>如何让 OpenAI 和 Claude 使用不同的出口？</strong></summary>

在第三步填写第一个节点，再点「添加落地」填入第二个节点。第四步选中 OpenAI 和 Claude，在「为服务指定落地」中分别选择对应的节点名称。右侧链路预览会同步列出绑定关系。「载入示例」可以直接体验这组设置。

同一域名只能绑定一个落地，子域名可单独指定更具体的规则。各落地共享中转策略，Mihomo 和 Clash Verge 的保护域名 DoH 请求随对应落地转发。移除节点前，先调整绑定到它的服务和域名。

</details>

<details>
<summary><strong>公司内网有很多子域名，需要逐个填写吗？</strong></summary>

在第四步「直连名单」填写主域名即可，自动包含所有子域名。例如填写 `corp.example`，`git.corp.example` 和 `a.b.corp.example` 都会直连。`*.corp.example`、`+.corp.example` 和 `.corp.example` 的效果相同。

`cn`、`com.cn` 等公共后缀会让无关的公网网站直连，因此不能填写。`lan`、`internal` 等内网专用后缀可以填写。内网域名与保护域名重叠时，按提示移除其中一项。

</details>

<details>
<summary><strong>怎样配置多个公司 DNS、Host 和 Fake-IP？</strong></summary>

展开第四步「直连名单 → DNS 设置」即可配置通用内网解析规则。

- 「直连域名使用的 DNS 服务器」每行填写一个解析器，例如 `10.168.0.103#DIRECT` 和 `10.168.0.102#DIRECT`。也支持 `system`、DoT、DoH、DoQ 及其他 Mihomo DNS 地址。
- 「其他域名 DNS 策略」可以添加多组域名后缀和解析器。适合把 `corpautohome.com`、`autohome.com.cn`、测试域名和其他私有区域分别交给不同 DNS。
- 「Fake-IP 真 IP 域名」用于让指定域名返回真实地址，避免内网连接被 Fake-IP 替换。
- 「精确 Host 映射」每行填写 `host = IP`。同一个主机可以写多个 IP，适合固定服务地址或 DNS 暂时不稳定的场景。

规则会写入 Clash Verge 全局扩展脚本或 Mihomo 配置。再次生成时，工作台只撤销自己上次写入的内容，保留订阅和用户原有的 DNS、Host、Fake-IP 规则。Shadowrocket 不支持这些高级 DNS 设置。

</details>

<details>
<summary><strong>数据库或服务器只允许白名单 IP 访问，怎样直连？</strong></summary>

在第四步「直连名单 → 直连公网 IP」填写目标地址，例如 `203.0.113.10` 或 `203.0.113.0/24`。流量会从本机真实公网 IP 发出，不经过中转和落地。仅支持 IPv4，网段最宽 `/24`，不需要填写端口。

保护域名的规则始终优先。通过域名访问的服务请填到「内网域名」，这条规则主要匹配直接使用 IP 发起的连接。

</details>

<details>
<summary><strong>订阅链接拉取失败，或者只有节点没有规则？</strong></summary>

浏览器直接向订阅服务商请求数据。服务商限制跨域读取或要求跳转时，请从服务商处下载配置，在第一步切换到「本地文件」导入。

支持 Clash / Mihomo YAML、Shadowrocket 配置，以及纯文本或 Base64 编码的常见节点列表。只有节点链接时，生成的 Mihomo 配置让其他流量走「订阅节点」分组。部分特殊协议参数无法转换时会提示跳过的数量。

节点备注带有「流量倍率」等信息时，可正常选择。若有疑似流量余量、到期提醒等备注，点击第二步的「显示疑似提示」即可查看并主动勾选。自动选择时会跳过疑似提示。

点击「刷新订阅」可更新列表。导入或刷新失败时，选择「继续使用原数据」即可保留上次成功导入的内容。更新后请核对中转范围并重新导出。

</details>

<details>
<summary><strong>如何导入 Clash Verge Rev、Mihomo 或小火箭？</strong></summary>

**Clash Verge Rev**　将生成的 JS 粘贴到「订阅 → 全局扩展脚本」。网页拉取方便预览和勾选中转，脚本实际读取客户端当前订阅。请确保两边使用同一订阅，已在客户端订阅也可以跳过网页拉取。

**Mihomo**　下载合并后的 YAML，在客户端中作为本地配置导入。通过 `PCS · 中转选择` 切换策略。配置以 Mihomo v1.19.35 校验，独立筛选中转时可能额外拉取一次 HTTP 提供器。

**Shadowrocket（实验性）**　网页可从 Clash YAML 或节点列表提取备注，另行导入 .conf 可保留原规则。中转和落地备注必须不同，并分别与小火箭首页对应。含配置分隔符的备注需在客户端改名后手动填写。

**已经绑定过中转**　在第五步勾选「导入时预选」对应的落地，配置会写入出口选择，扫码传输也会保留。导入后核对「代理分组」即可。离开导出步骤后，勾选会重置。

**第一次用或更换设备**　先保持未勾选。工作台只引用节点备注，无法替手机上的节点设置「代理通过」。

1. 在手机上添加订阅和落地节点。断开连接后导入并选用 .conf，全局路由选「配置」并关闭「启用回退」。
2. 在首页点落地节点右侧 ⓘ →「代理通过」→ `PCS-Relay` → 保存。
3. 首页下拉打开「代理分组」，按导出页的对应关系，将 `PCS-Exit` 等从 `REJECT`（阻断）切到各自落地，再连接。

预选仅设置默认出口。请核对每台设备的中转绑定与实际选项，真机导入和断链行为仍待验证。

</details>

<details>
<summary><strong>如何扫码传到手机？</strong></summary>

选择「扫码传输」，用手机相机打开接收页。在发送设备点击「查看解锁码」，将 16 位解锁码输入手机，再下载或分享给客户端。离开发送页面前请完成解锁，二维码和解锁码应分开保管。

配置太大时可下载文件，也可用自己托管的 HTTPS 文件直链生成客户端唤起码。唤起码包含完整托管链接，请仅在可信设备间传递。

</details>

<details>
<summary><strong>订阅、密码和在线测试数据会发给谁？</strong></summary>

订阅解析、配置生成、自检、分流模拟和扫码加解密都在浏览器中进行。方案保存在当前页面的内存中。可在「数据与隐私」中清空全部方案和凭据。

| 主动操作 | 接收方和可见信息 |
| --- | --- |
| 拉取或刷新订阅 | 订阅服务商收到你填写的地址，包括其中的订阅令牌。 |
| 测节点或整链 | 本机控制器收到密钥与测速指令。gstatic 可见探测请求的出口 IP。 |
| 查询出口 | Net.Coffee 可见本次请求的公网 IP，预期 IP 只在本地比对。 |

工作台不会把订阅链接、控制器密钥或落地账号密码附在发往 gstatic 和 Net.Coffee 的请求中。实际代理认证由客户端完成，普通 SOCKS5 的账号密码认证采用明文，请使用可信中转。下载文件和剪贴板可能含有凭据，分享前请脱敏。

</details>

<details>
<summary><strong>怎样确认分流、连接和出口 IP？</strong></summary>

在 **测试中心** 使用配置自检和分流模拟。载入示例后，可以对比以下结果。

| 测试目标 | 预计结果 |
| --- | --- |
| `api.openai.com` · TCP | 美国住宅 A |
| `api.anthropic.com` · TCP | 美国住宅 B |
| `chatgpt.com` · UDP | 阻断请求 |
| `git.corp.example` | 内网直连 |
| `mail.google.com` | 沿用原订阅规则 |

**延迟对比**　启用配置后，在「节点与整链」填写本机 Mihomo 控制器地址和密钥，点击「读取当前链路」。用「批量测速」比较中转节点，或用「测试全部落地」对比各条链路访问 `www.gstatic.com/generate_204` 的延迟。数值越小响应越快，失败和超时单独显示。测速不会替你切换策略。

**出口 IP 与网站分流验证**

1. 第四步默认启用「使用固定出口核对 IP」，为 `ip.net.coffee` 选择需要验证的落地。
2. 第五步生成并导入配置，在客户端启用规则模式。
3. 点击导出页的 [Net.Coffee](https://ip.net.coffee/) 入口，查看当前公网 IP 和不同网站的分流结果。
4. 在「测试中心 → 出口 IP」点击「检测当前出口」，可查看查询耗时，并在本地比对预期 IP。

自动检测请求 Net.Coffee 的同域名接口 `/cdn-cgi/trace`，与验证网站使用相同的分流规则。需核对其他落地时，在第四步重新选择并导入配置。其他网站测试遵循各自的分流规则，实际公网 IP 可能由服务商轮换。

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
