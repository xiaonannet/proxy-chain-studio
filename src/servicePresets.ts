// Company domains follow v2fly/domain-list-community (category-ai-!cn, checked 2026-12-27).
// Include account, API and content hosts. Leave out analytics and hosts shared with other tenants.
const assistants = [
  { name: 'OpenAI', sub: 'ChatGPT · Codex · Sora', domains: [
    'openai.com', 'chatgpt.com', 'chat.com', 'chatgpt.site', 'sora.com', 'searchgpt.com', 'oaistatic.com',
    'oaiusercontent.com', 'oaistatsig.com', 'openai.com.cdn.cloudflare.net', 'chatgpt.livekit.cloud',
  ] },
  { name: 'Claude', sub: 'Claude Code · Anthropic', domains: [
    'claude.ai', 'claude.com', 'clau.de', 'anthropic.com', 'claudeusercontent.com', 'claude.app',
    'claude.site', 'claude.dev', 'claude.new', 'claudepages.dev', 'claudeacademy.com',
    'claudemcpclient.com', 'claudemcpcontent.com', 'anthropic.auth0.com', 'anthropic.com.cdn.cloudflare.net',
    'servd-anthropic-website.b-cdn.net', 'anthropic-com.ghost.io',
  ] },
  { name: 'Gemini', sub: 'Google AI Studio · Gemini API', domains: [
    'gemini.google.com', 'gemini.google', 'bard.google.com', 'gemini.gstatic.com', 'geminiweb-pa.clients.google.com',
    'geminiweb-pa.clients6.google.com', 'proactivebackend-pa.googleapis.com', 'robinfrontend-pa.googleapis.com',
    'aistudio.google.com', 'makersuite.google.com', 'ai.studio', 'ai.dev', 'ai.google.dev',
    'generativelanguage.googleapis.com', 'alkalicore-pa.clients6.google.com', 'alkalimakersuite-pa.clients6.google.com',
    'alkalimakersuiteapplets.pa.clients6.google.com', 'webchannel-alkalimakersuite-pa.clients6.google.com',
  ] },
  { name: 'NotebookLM', sub: 'Gemini Notebook · 笔记', domains: [
    'notebooklm.google.com', 'notebooklm.google', 'notebook.google.com', 'notebook.google',
    'notebooklm-pa.googleapis.com', 'notebooklm.googleapis.com', 'labstailwind.pa.googleapis.com',
  ] },
  { name: 'Meta AI / Muse', sub: 'Muse Spark · Vibes · Llama', domains: [
    'meta.ai', 'muse.ai', 'vibes.ai', 'metaaiusercontent.com', 'metaaivm.com', 'ai.meta.com', 'aidemos.meta.com',
    'auth.meta.com', 'llama.com',
  ] },
  { name: 'Grok', sub: 'xAI · Grokipedia', domains: ['grok.com', 'x.ai', 'grok.x.com', 'grokbot.com', 'grokipedia.com'] },
  { name: 'Copilot', sub: '微软 Microsoft 365 Copilot', domains: ['copilot.com', 'copilot.microsoft.com', 'copilot.cloud.microsoft'] },
  { name: 'Perplexity', sub: 'Search · API', domains: [
    'perplexity.ai', 'perplexity.com', 'pplx.ai', 'ppl-ai-file-upload.s3.amazonaws.com', 'pplx-res.cloudinary.com',
  ] },
  { name: 'Mistral', sub: 'Le Chat · API', domains: ['mistral.ai'] },
  { name: 'DeepSeek', sub: '深度求索 · Chat · API', domains: ['deepseek.com', 'deepseeksvc.com'] },
  { name: 'Kimi', sub: '月之暗面 Moonshot', domains: ['kimi.com', 'kimi.ai', 'moonshot.ai', 'moonshot.cn'] },
  { name: 'Qwen', sub: '通义千问国际版', domains: ['qwen.ai', 'qwen.com', 'qwenlm.ai'] },
  { name: 'Z.ai', sub: '智谱 GLM 国际版', domains: ['z.ai', 'z-cdn.chatglm.cn'] },
  { name: 'Dola', sub: '豆包国际版 · Cici', domains: ['dola.com', 'cici.com', 'ciciai.com', 'ciciaicdn.com'] },
  { name: 'Poe', sub: 'Quora 多模型聚合', domains: ['poe.com', 'poecdn.net'] },
  { name: 'Genspark', sub: 'AI 智能体', domains: ['genspark.ai', 'genspark.space', 'gensparkspace.com'] },
  { name: 'Manus', sub: 'AI 智能体', domains: ['manus.im', 'manuscdn.com', 'manus.space', 'manus.computer'] },
  { name: 'Character.AI', sub: '角色对话', domains: ['character.ai', 'c.ai', 'characterai.io'] },
  { name: 'Duck.ai', sub: 'DuckDuckGo AI', domains: ['duck.ai'] },
  { name: 'You.com', sub: 'AI 搜索', domains: ['you.com'] },
  { name: 'Venice', sub: 'Venice.ai', domains: ['venice.ai'] },
  { name: 'Pi', sub: 'Inflection AI', domains: ['pi.ai'] },
]

const coding = [
  { name: 'GitHub Copilot', sub: 'Copilot Chat · API', domains: [
    'githubcopilot.com', 'copilot.github.com', 'copilot.githubusercontent.com', 'copilot-proxy.githubusercontent.com',
    'copilot-workspace.githubnext.com', 'copilotprodattachments.blob.core.windows.net',
    'production-copilot-host-westus.webpubsub.azure.com',
  ] },
  { name: 'Cursor', sub: 'Anysphere', domains: [
    'cursor.com', 'cursor.sh', 'cursorapi.com', 'cursor-cdn.com', 'cursorvm.com', 'anysphere.co',
  ] },
  { name: 'Devin / Windsurf', sub: 'Cognition · Codeium · DeepWiki', domains: [
    'devin.ai', 'devinenterprise.com', 'cognition.ai', 'cognition.com', 'deepwiki.com', 'windsurf.com', 'codeium.com', 'codeiumdata.com',
  ] },
  { name: 'Antigravity', sub: 'Gemini CLI · Code Assist · Jules', domains: [
    'antigravity.google', 'antigravity.google.com', 'antigravity-pa.googleapis.com', 'antigravity.googleapis.com',
    'antigravity-unleash.goog', 'antigravity.static.usercontent.goog', 'cloudcode-pa.googleapis.com',
    'daily-cloudcode-pa.googleapis.com', 'cloudaicompanion.googleapis.com', 'jules.google', 'jules.google.com',
  ] },
  { name: 'Kiro', sub: 'Amazon Q', domains: ['kiro.dev', 'amazonq.aws.dev'] },
  { name: 'Trae', sub: '字节跳动 · 国际版', domains: ['trae.ai', 'traecdn.ai', 'marscode.com'] },
  { name: 'JetBrains AI', sub: 'Junie · Grazie', domains: ['jetbrains.ai', 'grazie.ai', 'grazie.aws.intellij.net'] },
  { name: 'Augment', sub: 'Augment Code', domains: ['augmentcode.com', 'augment-assets.com'] },
  { name: 'Factory', sub: 'Droid', domains: ['factory.ai', 'factory.com'] },
  { name: 'Warp', sub: 'AI 终端', domains: ['warp.dev'] },
  { name: 'OpenCode', sub: 'OpenCode Zen', domains: ['opencode.ai'] },
  { name: 'Cline', sub: 'VS Code 插件', domains: ['cline.bot'] },
  { name: 'Kilo Code', sub: 'VS Code 插件', domains: ['kilo.ai', 'kilocode.ai', 'kilo.codes'] },
  { name: 'Replit', sub: '在线开发 · 应用托管', domains: ['replit.com', 'replit.dev', 'replit.app', 'repl.co'] },
  { name: 'Lovable', sub: '网页应用生成', domains: ['lovable.dev', 'lovable.app', 'lovableproject.com'] },
  { name: 'Bolt', sub: 'StackBlitz · 网页应用生成', domains: ['bolt.new', 'bolt.host', 'stackblitz.com', 'webcontainer.io', 'webcontainer-api.io'] },
  { name: 'v0', sub: 'Vercel · 网页应用生成', domains: ['v0.app', 'v0.dev', 'v0.com'] },
]

const platforms = [
  { name: 'OpenRouter', sub: 'API', domains: ['openrouter.ai'] },
  { name: 'Hugging Face', sub: 'Hub · Inference', domains: ['huggingface.co', 'hf.co', 'hf.space'] },
  { name: 'Groq', sub: 'GroqCloud API', domains: ['groq.com'] },
  { name: 'Cerebras', sub: 'API', domains: ['cerebras.ai'] },
  { name: 'Together AI', sub: 'API', domains: ['together.ai', 'together.xyz'] },
  { name: 'Fireworks AI', sub: 'API', domains: ['fireworks.ai'] },
  { name: 'Replicate', sub: 'API', domains: ['replicate.com', 'replicate.delivery', 'replicateassets.com'] },
  { name: 'fal', sub: 'API · 图像和视频', domains: ['fal.ai', 'fal.run', 'fal.media'] },
  { name: 'NVIDIA NIM', sub: '英伟达 build.nvidia.com', domains: ['build.nvidia.com', 'integrate.api.nvidia.com', 'ai.api.nvidia.com'] },
  { name: 'Cohere', sub: 'Command · API', domains: ['cohere.com', 'cohere.ai'] },
  { name: 'Ollama', sub: '模型下载 · Cloud', domains: ['ollama.com'] },
  { name: 'Arena', sub: 'LMArena 模型对比', domains: ['arena.ai', 'lmarena.ai'] },
]

const creative = [
  { name: 'Midjourney', sub: '图像', domains: ['midjourney.com'] },
  { name: 'Google Labs', sub: 'Flow · Veo · Opal · Stitch', domains: [
    'labs.google', 'labs.google.com', 'flow.google', 'flow.google.com', 'opal.google', 'opal.google.com',
    'stitch.withgoogle.com', 'aisandbox-pa.googleapis.com',
  ] },
  { name: 'Runway', sub: '视频', domains: ['runwayml.com', 'runway.com'] },
  { name: 'Kling', sub: '可灵 · 视频', domains: ['kling.ai', 'klingai.com'] },
  { name: 'MiniMax', sub: '海螺 Hailuo · 视频和语音', domains: ['minimax.io', 'hailuoai.video', 'hailuoai.com'] },
  { name: 'Luma', sub: 'Dream Machine · 视频', domains: ['lumalabs.ai', 'cdn-luma.com'] },
  { name: 'Pika', sub: '视频', domains: ['pika.art'] },
  { name: 'Higgsfield', sub: '视频', domains: ['higgsfield.ai', 'higgs.ai'] },
  { name: 'HeyGen', sub: '数字人视频', domains: ['heygen.com', 'heygen.ai', 'liveavatar.com'] },
  { name: 'Suno', sub: '音乐', domains: ['suno.com', 'suno.ai'] },
  { name: 'Udio', sub: '音乐', domains: ['udio.com'] },
  { name: 'ElevenLabs', sub: '语音', domains: ['elevenlabs.io', 'elevenlabs.com', 'elevenlabsusercontent.com'] },
  { name: 'FLUX', sub: 'Black Forest Labs · 图像', domains: ['bfl.ai', 'blackforestlabs.ai'] },
  { name: 'Ideogram', sub: '图像', domains: ['ideogram.ai'] },
  { name: 'Leonardo.Ai', sub: '图像', domains: ['leonardo.ai'] },
  { name: 'Krea', sub: '图像和视频', domains: ['krea.ai'] },
  { name: 'Stability AI', sub: 'Stable Diffusion · Stable Audio', domains: ['stability.ai', 'stableaudio.com'] },
  { name: 'Adobe Firefly', sub: '图像', domains: [
    'firefly.adobe.com', 'geo-firefly.adobe.com', 'firefly.adobe.io', 'firefly-api.adobe.io', 'firefly-3p.ff.adobe.io',
  ] },
  { name: 'PixPix', sub: '电商图像', domains: ['pixpix.com', 'pixpix.media'] },
  { name: 'Civitai', sub: '模型社区', domains: ['civitai.com', 'civitai.red', 'civitai.green'] },
  { name: 'Notion', sub: 'Notion AI · 文档', domains: [
    'notion.com', 'notion.so', 'notion.site', 'notion.new', 'notion-static.com', 'notionusercontent.com',
  ] },
  { name: 'DeepL', sub: '翻译', domains: ['deepl.com'] },
  { name: 'Grammarly', sub: 'Superhuman · 写作', domains: ['grammarly.com', 'grammarly.io', 'grammarlyaws.com', 'superhuman.com'] },
  { name: 'Gamma', sub: '演示文稿', domains: ['gamma.app', 'gamma.site'] },
]

// Use service-specific hosts for shared infrastructure. An entry here also
// matches every subdomain, including sites outside the selected product.
const everyday = [
  { name: 'Google', sub: '谷歌搜索 · Gmail · 地图 · 云端硬盘', domains: [
    'google.com', 'google.com.hk', 'google.com.tw', 'google.co.jp', 'google.com.sg', 'google.co.uk',
    'google.ca', 'google.de', 'google.com.au', 'google.co.kr', 'google.fr', 'google.co.in',
  ] },
  { name: 'YouTube', sub: '油管 · 视频播放 · Music · 缩略图', domains: [
    'youtube.com', 'youtu.be', 'youtube-nocookie.com', 'googlevideo.com', 'ytimg.com',
    'youtubei.googleapis.com', 'youtube.googleapis.com', 'youtubeembeddedplayer.googleapis.com',
    'yt3.ggpht.com', 'yt3.googleusercontent.com', 'youtube-ui.l.google.com', 'wide-youtube.l.google.com',
  ] },
  { name: 'GitHub', sub: '代码托管 · 下载 · 容器镜像', domains: [
    'github.com', 'githubusercontent.com', 'githubassets.com', 'ghcr.io',
  ] },
  { name: 'Wikipedia', sub: '维基百科 · Wikimedia', domains: ['wikipedia.org', 'wikimedia.org'] },
  { name: 'Bing', sub: '必应搜索', domains: ['bing.com', 'bing.net'] },
  { name: 'Netflix', sub: '奈飞 · 网飞 · 影片播放', domains: ['netflix.com', 'netflix.net', 'nflxvideo.net', 'nflximg.net', 'nflximg.com', 'nflxso.net', 'nflxext.com'] },
  { name: 'Spotify', sub: '音乐 · 播客', domains: ['spotify.com', 'scdn.co', 'spotifycdn.com', 'spotifycdn.net', 'spotify.link'] },
  // Only the challenge host: cloudflare.com also serves the dashboard, docs and API.
  { name: 'Cloudflare 验证', sub: 'CF 人机验证 · Turnstile', domains: ['challenges.cloudflare.com'] },
  // Sites load reCAPTCHA from www.google.com, which rules cannot separate from Search.
  { name: 'reCAPTCHA', sub: '人机验证 · 我不是机器人', domains: ['www.google.com', 'recaptcha.google.com', 'recaptcha.net'] },
  { name: 'hCaptcha', sub: '共享验证码服务', domains: ['hcaptcha.com'] },
]

const social = [
  { name: 'X', sub: 'Twitter · 推特', domains: ['x.com', 'twitter.com', 'twimg.com', 't.co'] },
  { name: 'Telegram', sub: '电报 · 网页版与分享链接', domains: ['telegram.org', 't.me', 'telegram.me', 'telegram-cdn.org'] },
  { name: 'Instagram', sub: 'IG · 图片和视频', domains: ['instagram.com', 'cdninstagram.com'] },
  { name: 'Discord', sub: '社区 · 邀请链接', domains: ['discord.com', 'discord.gg', 'discordapp.com', 'discordapp.net', 'discord.media'] },
  { name: 'Facebook', sub: '脸书 · Messenger', domains: ['facebook.com', 'facebook.net', 'fbcdn.net', 'fb.com', 'messenger.com', 'm.me'] },
  { name: 'Reddit', sub: '社区 · 帖子和媒体', domains: ['reddit.com', 'redd.it', 'redditmedia.com', 'redditstatic.com'] },
  { name: 'WhatsApp', sub: '网页版与分享链接', domains: ['whatsapp.com', 'whatsapp.net', 'wa.me'] },
  { name: 'LinkedIn', sub: '领英 · 职场社交', domains: ['linkedin.com', 'licdn.com', 'lnkd.in'] },
]

export const serviceCategories = [
  { name: 'AI 对话', items: assistants },
  { name: 'AI 编程', items: coding },
  { name: 'AI 模型平台', items: platforms },
  { name: 'AI 创作与办公', items: creative },
  { name: '常用服务', items: everyday },
  { name: '社交与通讯', items: social },
]
export const services = serviceCategories.flatMap(category => category.items)

// Google Search and reCAPTCHA share a host. A selected Google preset keeps it, so
// the reCAPTCHA exit never silently takes over Search.
export function presetDomains(service: { name: string; domains: string[] }, selected: string[]) {
  if (service.name !== 'reCAPTCHA' || !selected.includes('Google')) return service.domains
  return service.domains.filter(domain => !domain.endsWith('.google.com'))
}

export function filterPresets(query: string) {
  const key = query.trim().toLowerCase()
  if (!key) return serviceCategories
  return serviceCategories.map(({ name, items }) => ({
    name,
    items: items.filter(item => [name, item.name, item.sub, ...item.domains].some(value =>
      value.toLowerCase().includes(key)) || item.domains.some(domain => key.endsWith('.' + domain))),
  })).filter(group => group.items.length)
}
