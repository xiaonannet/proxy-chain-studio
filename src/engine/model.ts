export interface Plan {
  exit: {
    name: string
    type: 'socks5' | 'http' | 'https'
    server: string
    port: number
    username: string
    password: string
  }
  /** Exit 1 is the original exit. Extra exits start at 2. */
  extraExits?: Plan['exit'][]
  /** A normalized protected suffix maps to exactly one fixed exit. Unlisted suffixes use exit 1. */
  domainExits?: Record<string, number>
  relayMode: 'auto' | 'fallback' | 'manual'
  manualNode: string
  relayNames: string[]
  providerNames: string[]
  aiDomains: string[]
  intranetDomains: string[]
  intranetCidrs: string[]
  /** Public IPv4 destinations that bypass every exit, stored as /24 to /32 networks. */
  directIps?: string[]
  aiDns: string
  intranetDns: string
}

export type Client = 'verge' | 'mihomo' | 'shadowrocket'
