import { NextRequest } from 'next/server';

// Load list of trusted proxy IPs from the environment
const TRUSTED_PROXIES = (process.env.TRUSTED_PROXIES || '127.0.0.1,::1,172.16.0.0/12,10.0.0.0/8,192.168.0.0/16')
  .split(',')
  .map(ip => ip.trim().toLowerCase());

/**
 * Checks if a given IP address matches a trusted proxy IP or falls within private network blocks.
 */
function isTrustedProxy(ip: string): boolean {
  const cleanIp = ip.trim().toLowerCase();
  
  // Direct matches
  if (TRUSTED_PROXIES.includes(cleanIp)) {
    return true;
  }

  // Helper to match private range subnets (simplified string prefix check for typical container networks)
  if (cleanIp.startsWith('127.') || cleanIp === '::1') return true;
  if (cleanIp.startsWith('10.')) return true;
  if (cleanIp.startsWith('192.168.')) return true;
  
  // 172.16.0.0/12 check
  if (cleanIp.startsWith('172.')) {
    const parts = cleanIp.split('.');
    if (parts.length >= 2) {
      const secondOctet = parseInt(parts[1], 10);
      if (secondOctet >= 16 && secondOctet <= 31) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Secures client IP extraction by verifying the connection peer.
 * Protects against X-Forwarded-For header spoofing.
 */
export function getClientIp(req: NextRequest): string {
  // Direct socket address (if available in edge runtime/Next.js request)
  const peerAddress = (req as any).ip || req.headers.get('x-real-ip') || '127.0.0.1';
  const xForwardedFor = req.headers.get('x-forwarded-for');

  if (!xForwardedFor) {
    return peerAddress;
  }

  // If the direct peer is not a trusted proxy, ignore X-Forwarded-For to prevent header spoofing
  if (!isTrustedProxy(peerAddress)) {
    return peerAddress;
  }

  // Parse comma-separated list of proxy hops
  const ips = xForwardedFor.split(',').map(ip => ip.trim());

  // Traversal: Scan from right (nearest proxy) to left (client)
  // The first untrusted IP we encounter is the true client IP
  for (let i = ips.length - 1; i >= 0; i--) {
    const currentIp = ips[i];
    if (!isTrustedProxy(currentIp)) {
      return currentIp;
    }
  }

  // Fallback: If all proxy hops are trusted, default to the oldest client-provided IP
  return ips[0] || peerAddress;
}
