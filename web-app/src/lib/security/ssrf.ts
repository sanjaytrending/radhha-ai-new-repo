import dns from 'dns';

/**
 * SSRF protection for outbound server-side fetches.
 *
 * Tenants/admins can configure integration endpoints and event-bus webhook
 * destinations. Before the server fetches any such URL we must ensure it does
 * not resolve to an internal/loopback/link-local/metadata address, which would
 * let a malicious or misconfigured endpoint exfiltrate secrets (e.g. cloud
 * metadata service) or probe internal infrastructure.
 */

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
  'metadata.internal',
]);

function parseIpv4(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((nums[0] << 24) | (nums[1] << 16) | (nums[2] << 8) | nums[3]) >>> 0;
}

function isPrivateIpv4(ip: string): boolean {
  const n = parseIpv4(ip);
  if (n === null) return false;
  // 10.0.0.0/8
  if ((n & 0xff000000) === 0x0a000000) return true;
  // 172.16.0.0/12
  if ((n & 0xfff00000) === 0xac100000) return true;
  // 192.168.0.0/16
  if ((n & 0xffff0000) === 0xc0a80000) return true;
  // 127.0.0.0/8 (loopback)
  if ((n & 0xff000000) === 0x7f000000) return true;
  // 169.254.0.0/16 (link-local / cloud metadata)
  if ((n & 0xffff0000) === 0xa9fe0000) return true;
  // 100.64.0.0/10 (CGNAT)
  if ((n & 0xffc00000) === 0x64400000) return true;
  // 0.0.0.0/8
  if ((n & 0xff000000) === 0x00000000) return true;
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase().split('%')[0];
  if (lower === '::1') return true;
  if (lower === '::') return true;
  // fc00::/7 (unique local)
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  // fe80::/10 (link-local)
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) return true;
  // ::ffff:0:0/96 IPv4-mapped — inspect embedded v4
  if (lower.startsWith('::ffff:')) {
    return isPrivateIpv4(lower.substring(7));
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(h)) return true;
  if (h.endsWith('.internal')) return true;
  if (h.endsWith('.localhost')) return true;
  return false;
}

/**
 * Throws if the URL is unsafe to fetch from the server. Resolves the hostname
 * and rejects private/loopback/link-local/metadata addresses and non-http(s)
 * schemes. Must be awaited before any `fetch()` to a caller-supplied URL.
 */
export async function assertSafeOutboundUrl(rawUrl: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`SSRF guard: invalid URL "${rawUrl}"`);
  }

  const scheme = parsed.protocol.toLowerCase();
  if (scheme !== 'http:' && scheme !== 'https:') {
    throw new Error(`SSRF guard: scheme "${scheme}" is not allowed (expected http/https)`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    throw new Error('SSRF guard: missing hostname');
  }

  if (isBlockedHostname(hostname)) {
    throw new Error(`SSRF guard: hostname "${hostname}" is not allowed`);
  }

  // Resolve all A/AAAA records and reject if any resolves to a private range.
  let addresses: dns.LookupAddress[];
  try {
    addresses = await dns.promises.lookup(hostname, { all: true });
  } catch {
    // DNS failure — do not fetch. Surface a clear error rather than guessing.
    throw new Error(`SSRF guard: unable to resolve hostname "${hostname}"`);
  }

  if (addresses.length === 0) {
    throw new Error(`SSRF guard: hostname "${hostname}" resolved to no addresses`);
  }

  for (const { address } of addresses) {
    if (isPrivateIpv4(address) || isPrivateIpv6(address)) {
      throw new Error(`SSRF guard: hostname "${hostname}" resolves to a private/internal address (${address})`);
    }
  }
}
