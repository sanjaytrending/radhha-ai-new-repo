/**
 * Radha AI — Channel Manager Utilities
 * Handles encryption, signature validation, and header normalization.
 */

import { getAdapter } from '../adapters';
import type { ChannelProvider } from '../types';
import { encryptSecret, decryptSecret } from '@/lib/security/secrets';

/**
 * Normalizes HTTP headers to lowercase keys for case-insensitive lookup.
 */
export function normalizeHeaders(headers: Headers | Record<string, string | string[] | undefined>): Record<string, string> {
  const result: Record<string, string> = {};
  
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      result[key.toLowerCase()] = value;
    });
  } else {
    for (const [key, value] of Object.entries(headers)) {
      if (value !== undefined) {
        result[key.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
      }
    }
  }
  
  return result;
}

/**
 * Encrypts sensitive fields inside a credentials JSON object.
 */
export function encryptCredentials(credentials: Record<string, any>): Record<string, any> {
  const encrypted: Record<string, any> = {};
  for (const [key, value] of Object.entries(credentials)) {
    const keyLower = key.toLowerCase();
    const shouldEncrypt = 
      typeof value === 'string' && 
      (keyLower.includes('secret') || 
       keyLower.includes('key') || 
       keyLower.includes('token') || 
       keyLower.includes('password'));
       
    if (shouldEncrypt) {
      encrypted[key] = encryptSecret(value);
    } else {
      encrypted[key] = value;
    }
  }
  return encrypted;
}

/**
 * Decrypts encrypted fields inside a credentials JSON object.
 */
export function decryptCredentials(credentials: Record<string, any>): Record<string, any> {
  const decrypted: Record<string, any> = {};
  for (const [key, value] of Object.entries(credentials)) {
    if (typeof value === 'string' && value.includes(':')) {
      const { decrypted: decryptedValue } = decryptSecret(value);
      decrypted[key] = decryptedValue;
    } else {
      decrypted[key] = value;
    }
  }
  return decrypted;
}

/**
 * Encrypts a webhook verification secret.
 */
export function encryptWebhookSecret(secret: string): string {
  if (!secret) return '';
  return encryptSecret(secret);
}

/**
 * Decrypts a webhook verification secret.
 */
export function decryptWebhookSecret(encryptedSecret: string): string {
  if (!encryptedSecret) return '';
  const { decrypted } = decryptSecret(encryptedSecret);
  return decrypted;
}

/**
 * Standard utility to verify incoming webhook signatures.
 */
export function verifyWebhookSignature(
  provider: ChannelProvider,
  headers: Record<string, string>,
  body: string,
  secret: string
): boolean {
  try {
    const adapter = getAdapter(provider);
    const normalized = normalizeHeaders(headers);
    const decryptedSecret = secret.includes(':') ? decryptWebhookSecret(secret) : secret;
    return adapter.verifyWebhook(normalized, body, decryptedSecret);
  } catch (err) {
    console.error(`[Webhook Verification Error] Failed verifying for ${provider}:`, err);
    return false;
  }
}
