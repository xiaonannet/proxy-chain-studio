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
  /** Domain suffixes resolved by one or more DNS servers. */
  dnsPolicies?: { domains: string[]; servers: string[] }[]
  /** Domain suffixes that must resolve to their real IP instead of a fake IP. */
  fakeIpRealDomains?: string[]
  /** Exact DNS host mappings, with one or more IPv4 or IPv6 addresses per host. */
  hostMappings?: { host: string; addresses: string[] }[]
  /** Draft-only host mappings entered as one "host = IP" row per line. */
  hostMappingLines?: string[]
  aiDns: string
  intranetDns: string
}

export type Client = 'verge' | 'mihomo' | 'shadowrocket'
