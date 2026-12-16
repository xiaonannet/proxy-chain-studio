<div align="center">

<img src="public/mark.svg" width="68" alt="">

# ProxyChain Studio

**在浏览器里配置代理链，让指定服务使用固定落地节点，内网直连，其他请求沿用原订阅规则。**

[打开工作台](https://xiaonannet.github.io/proxy-chain-studio/) · [下载 Web 版](https://github.com/xiaonannet/proxy-chain-studio/releases/latest) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/xiaonannet/proxy-chain-studio/issues)

[![CI](https://github.com/xiaonannet/proxy-chain-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/xiaonannet/proxy-chain-studio/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xiaonannet/proxy-chain-studio?color=ef825e)](https://github.com/xiaonannet/proxy-chain-studio/releases)
[![MIT](https://img.shields.io/badge/License-MIT-05a58b.svg)](LICENSE)

</div>

假设你想让 Claude 和 ChatGPT 共用一个住宅出口。网络变慢时，你可以把中转从香港切到东京，继续使用同一个落地节点。公司 Git 走内网，其他网站仍按原来的规则访问。

第一次使用时，点 **载入示例** 就能查看完整链路，再到 **测试中心 → 分流模拟** 切换 TCP 和 UDP。示例使用保留地址，仅供体验配置流程。

## 代理链如何工作

**中转节点**负责连接落地服务器，可以手动选择、自动优选或按顺序故障切换。**落地节点**负责连接目标服务。网页在本地生成配置，实际流量由导入配置的客户端转发。

```mermaid
flowchart TB
    subgraph Build["配置阶段 · 浏览器本地处理"]
        direction LR
        Input["订阅与节点"] --> Editor["ProxyChain Studio"]
        Rules["保护域名、内网与 DNS"] --> Editor
        Editor --> File["JS 脚本 / YAML / .conf"]
    end

    File -.->|导入并启用| Client
    App["应用请求"] --> Client{"客户端按规则分流"}
    Client -->|保护域名| Proto{"传输协议"}
    Client -->|内网域名或网段| Direct["DIRECT · 内网直连"]
    Client -->|其他流量| Original["沿用原订阅规则"]
    Proto -->|TCP| Relay["中转节点<br/>手动 / 自动优选 / 故障切换"]
    Relay -->|建立连接| Exit["固定落地节点"]
    Exit -->|成功| Target["目标服务"]
    Proto -->|UDP| Block["阻断本次请求"]
    Relay -->|无可用中转| Block
    Exit -->|连接或认证失败| Block

    classDef editor fill:#fff1ea,stroke:#ed835d,color:#803319
    classDef chain fill:#eaf2ff,stroke:#689af1,color:#193d78
    classDef good fill:#e0f7ef,stroke:#20aa90,color:#105b49
    classDef stop fill:#ffeded,stroke:#df6666,color:#8b2525
    class Editor,File editor
    class Client,Proto,Relay chain
    class Exit,Target,Direct good
    class Block stop
```

保护规则优先匹配。对客户端已接管且识别出的保护域名，TCP 只走指定落地，UDP 显式拒绝。中转或落地失败时，该请求会被阻断。内网与保护域名重叠时，工作台会提示你先消除冲突。

| 试一试 | 匹配条件 | 预期去向 |
| --- | --- | --- |
| `api.anthropic.com` · TCP | 已选 Claude | 中转 → 固定落地 → 目标服务 |
| `chatgpt.com` · UDP | 已选 OpenAI | 拒绝请求 |
| `git.corp.example` | 内网填写 `corp.example` | 直连，可指定内网 DNS |
| `mail.google.com` | 仅选 Gemini 预设 | 沿用原订阅规则 |

> 固定落地节点后，服务商仍可能轮换公网 IP。需要确认地址时，请在客户端启用配置后核对实际出口。

## 五步生成配置

1. **客户端与订阅**　选择客户端，按提示拖入文件或粘贴原配置。Clash Verge Rev 可直接读取当前订阅。
2. **中转节点**　选择策略，按名称或地区搜索候选节点。可以限定节点和提供器的范围。
3. **落地节点**　填写 SOCKS5、HTTP 或 HTTPS 参数，也可粘贴代理链接自动解析。小火箭使用设备中的节点备注。
4. **分流规则**　从 12 组服务预设中选择，或粘贴自定义域名和网址。在「内网直连」与「DNS 设置」中调整私有网段和解析方式。
5. **生成与导出**　核对文件预览，复制、下载或扫码传输。缺少必填信息时，页面会带你回到对应步骤。

点击链路预览中的任一节点即可返回编辑。手机上点 **查看链路预览** 展开。多个方案可分别保留当前步骤，刷新或关闭页面前请导出需要的配置。

### 导入客户端

| 客户端 | 导出格式 | 启用方法 |
| --- | --- | --- |
| Clash Verge Rev | `.js` | 粘贴到「订阅 → 全局扩展脚本」，保存并启用规则模式。 |
| Mihomo | `.yaml` | 导入合并后的完整配置，在 `PCS · 中转选择` 中切换策略。 |
| Shadowrocket（实验性） | `.conf` | 在首页分别添加中转和落地节点，二者备注须不同，且各自与工作台中填写的名称一致。导入后按下方步骤绑定。 |

<details>
<summary>小火箭首次绑定与扫码导入</summary>

1. 在小火箭选择导入的配置，将全局路由设为「配置」，关闭「启用回退」。
2. 打开落地节点的详情，将「代理通过」设为 `PCS-Relay`。
3. 核对绑定后，将 `PCS-Exit` 从 `REJECT` 切换到指定落地。更新订阅后再次检查绑定。真机断链行为仍待验证。

**扫码传输** 使用手机系统相机打开接收页，下载配置或通过系统分享导入。配置经过压缩，二维码持有者可以还原其中的凭据。

**客户端唤起码** 适用于已有私有 HTTPS 文件直链的 YAML 或 .conf。配置超过单张二维码容量时，也可以直接下载文件。

</details>

## 测试中心

| 检查项目 | 使用时机 | 能确认什么 |
| --- | --- | --- |
| 配置自检 | 导出前 | 原配置能否解析、节点信息是否完整、域名是否冲突 |
| 分流模拟 | 导出前 | 输入域名、网址或 IP，预览 TCP 和 UDP 的规则去向 |
| 节点与整链 | 导入后 | 单测或批量测中转延迟，单独验证当前中转和落地组合能否连通 |
| 出口 IP | 导入后 | 将浏览器本次请求使用的公网 IPv4 或 IPv6 与预期地址比较 |

**测速**　先在本机运行已导入配置的 Mihomo 或 Clash Verge Rev，再填写控制器地址和密钥，点击「读取当前链路」。测速通过本机控制器请求 `www.gstatic.com/generate_204`。连接失败时，检查浏览器的本地网络权限和控制器允许的网页来源。

**核对出口**　在分流步骤勾选「使用固定出口核对 IP」，重新生成并启用配置。确认浏览器流量经过客户端后，点击「检测当前出口」。ipify 会看到这次请求的公网地址，预期 IP 仅在本地比对。

## 本地运行与部署

使用 Node.js 22.21+ 和 pnpm 10。在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

运行 `pnpm check`、`pnpm test`、`pnpm build` 完成类型检查、测试和构建。将 `dist/` 的内容部署到静态服务器，或下载 [Release](https://github.com/xiaonannet/proxy-chain-studio/releases/latest) 中的 Web ZIP，按 `SHA256SUMS.txt` 校验后解压部署。

- 生成器以 Mihomo v1.19.35 校验。为隔离中转筛选，客户端可能额外拉取一次 HTTP 提供器。
- `develop` 通过 CI 后自动部署 GitHub Pages。指向 `main` 历史且匹配项目版本的 `vX.Y.Z` 标签触发发布。
- 方案保存在浏览器内存中。导出的文件、二维码和剪贴板可能包含凭据，分享或提交 Issue 前请先脱敏。
