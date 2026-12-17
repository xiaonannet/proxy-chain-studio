import openai from '@lobehub/icons-static-svg/icons/openai.svg'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg'
import copilot from '@lobehub/icons-static-svg/icons/githubcopilot.svg'
import cursor from '@lobehub/icons-static-svg/icons/cursor.svg'
import grok from '@lobehub/icons-static-svg/icons/grok.svg'
import kiro from '@lobehub/icons-static-svg/icons/kiro-color.svg'
import perplexity from '@lobehub/icons-static-svg/icons/perplexity-color.svg'
import openrouter from '@lobehub/icons-static-svg/icons/openrouter.svg'
import huggingface from '@lobehub/icons-static-svg/icons/huggingface-color.svg'
import deepseek from '@lobehub/icons-static-svg/icons/deepseek-color.svg'
import google from '@lobehub/icons-static-svg/icons/google-color.svg'
import github from '@lobehub/icons-static-svg/icons/github.svg'
import bing from '@lobehub/icons-static-svg/icons/bing-color.svg'
import { BookOpen, Clapperboard, Facebook, Instagram, Linkedin, MessageCircle, MessagesSquare, Music,
  Phone, Puzzle, Send, Twitter, Youtube } from 'lucide-vue-next'

export const serviceIcons: Record<string, string> = {
  OpenAI: openai, Claude: claude, Gemini: gemini, 'GitHub Copilot': copilot, Cursor: cursor,
  Grok: grok, Kiro: kiro, Perplexity: perplexity, OpenRouter: openrouter,
  'Hugging Face': huggingface, DeepSeek: deepseek,
  Google: google, GitHub: github, Bing: bing,
}

export const serviceSymbols: Record<string, [typeof Puzzle, string]> = {
  YouTube: [Youtube, '#e41422'], Wikipedia: [BookOpen, '#34415c'], Netflix: [Clapperboard, '#d92332'],
  Spotify: [Music, '#06834b'], hCaptcha: [Puzzle, '#148e95'], X: [Twitter, '#17203b'],
  Telegram: [Send, '#128ed0'], Instagram: [Instagram, '#cf3171'], Discord: [MessagesSquare, '#5865f2'],
  Facebook: [Facebook, '#1877f2'], Reddit: [MessageCircle, '#eb530e'], WhatsApp: [Phone, '#069765'],
  LinkedIn: [Linkedin, '#0a66c2'],
}
