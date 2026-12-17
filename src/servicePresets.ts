const ai = [
  { name: 'OpenAI', sub: 'ChatGPT · Codex · Sora', domains: ['openai.com', 'chatgpt.com', 'oaistatic.com', 'oaiusercontent.com', 'sora.com'] },
  { name: 'Claude', sub: 'Claude Code · Anthropic', domains: [
    'claude.ai', 'claude.com', 'clau.de', 'anthropic.com', 'claudeusercontent.com', 'claude.app',
    'claudemcpclient.com', 'claudemcpcontent.com', 'anthropic.auth0.com', 'anthropic.com.cdn.cloudflare.net',
    'servd-anthropic-website.b-cdn.net', 'anthropic-com.ghost.io',
  ] },
  { name: 'Gemini', sub: 'Google AI Studio', domains: ['gemini.google.com', 'aistudio.google.com', 'ai.google.dev', 'generativelanguage.googleapis.com'] },
  { name: 'GitHub Copilot', sub: 'Copilot Chat · API', domains: ['githubcopilot.com', 'copilot.github.com', 'copilot.githubusercontent.com', 'copilot-proxy.githubusercontent.com'] },
  { name: 'Cursor', sub: 'Anysphere', domains: ['cursor.com', 'cursor.sh', 'anysphere.co'] },
  { name: 'Grok', sub: 'xAI', domains: ['grok.com', 'x.ai'] },
  { name: 'Kiro', sub: 'Amazon Q', domains: ['kiro.dev', 'amazonq.aws.dev'] },
  { name: 'Perplexity', sub: 'Search · API', domains: ['perplexity.ai', 'pplx.ai'] },
  { name: 'OpenRouter', sub: 'API', domains: ['openrouter.ai'] },
  { name: 'Hugging Face', sub: 'Hub · Inference', domains: ['huggingface.co', 'hf.co'] },
  { name: 'DeepSeek', sub: 'Chat · API', domains: ['deepseek.com'] },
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
  { name: 'AI 服务', items: ai },
  { name: '常用服务', items: everyday },
  { name: '社交与通讯', items: social },
]
export const services = serviceCategories.flatMap(category => category.items)

export function filterPresets(query: string) {
  const key = query.trim().toLowerCase()
  if (!key) return serviceCategories
  return serviceCategories.map(({ name, items }) => ({
    name,
    items: items.filter(item => [name, item.name, item.sub, ...item.domains].some(value =>
      value.toLowerCase().includes(key)) || item.domains.some(domain => key.endsWith('.' + domain))),
  })).filter(group => group.items.length)
}
