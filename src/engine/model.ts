export interface Plan {
  exit: {
    name: string
    type: 'socks5' | 'http' | 'https'
    server: string
    port: number
    username: string
    password: string
  }
  relayMode: 'auto' | 'fallback' | 'manual'
  manualNode: string
  relayNames: string[]
  providerNames: string[]
  aiDomains: string[]
  intranetDomains: string[]
  intranetCidrs: string[]
  aiDns: string
  intranetDns: string
}

export type Client = 'verge' | 'mihomo' | 'shadowrocket'
