import { db } from '../db/client';
import crypto from 'crypto';

export const PASSWORD_POLICY = {
  minLength: 8,
  maxLength: 128,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecialChars: true,
  historySize: 5,
  maxAgeDays: 90,
  rotationWarningDays: 14,
  lockoutThresholds: [
    { attempts: 5, durationMs: 15 * 60 * 1000 },
    { attempts: 10, durationMs: 60 * 60 * 1000 },
    { attempts: 15, durationMs: 24 * 60 * 60 * 1000 },
  ],
} as const;

interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
  score: number;
}

export function validatePasswordStrength(password: string): PasswordValidationResult {
  const errors: string[] = [];
  let score = 0;

  if (password.length < PASSWORD_POLICY.minLength) {
    errors.push(`Password must be at least ${PASSWORD_POLICY.minLength} characters.`);
  } else {
    score += Math.min(20, password.length - PASSWORD_POLICY.minLength);
  }

  if (password.length > PASSWORD_POLICY.maxLength) {
    errors.push(`Password must not exceed ${PASSWORD_POLICY.maxLength} characters.`);
  }

  if (PASSWORD_POLICY.requireUppercase && !/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter.');
  } else if (/[A-Z]/.test(password)) {
    score += 15;
  }

  if (PASSWORD_POLICY.requireLowercase && !/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter.');
  } else if (/[a-z]/.test(password)) {
    score += 15;
  }

  if (PASSWORD_POLICY.requireNumbers && !/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number.');
  } else if (/[0-9]/.test(password)) {
    score += 15;
  }

  if (PASSWORD_POLICY.requireSpecialChars && !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    errors.push('Password must contain at least one special character.');
  } else if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    score += 15;
  }

  const commonPatterns = [
    /^password$/i, /^admin$/i, /^123456/, /^qwerty/i, /^letmein/i,
    /^welcome/i, /^monkey/i, /^dragon/i, /^master/i, /^abc123/i,
  ];
  if (commonPatterns.some(p => p.test(password))) {
    errors.push('Password is too common or easily guessable.');
  } else {
    score += 10;
  }

  const sequentialChars = /(.)\1{3,}/;
  if (sequentialChars.test(password)) {
    errors.push('Password contains repeated characters (4+ times).');
    score -= 10;
  }

  if (/(?:012|123|234|345|456|567|678|789|abc|bcd|cde|def|efg|fgh|ghi|hij|ijk|jkl|klm|lmn|mno|nop|opq|pqr|qrs|rst|stu|tuv|uvw|vwx|wxy|xyz)/i.test(password)) {
    score -= 5;
  }

  score = Math.max(0, Math.min(100, score));

  return { valid: errors.length === 0, errors, score };
}

export async function checkPasswordHistory(userId: string, newPasswordHash: string): Promise<boolean> {
  const result = await db.query(
    `SELECT password_hash FROM password_history 
     WHERE user_id = $1 
     ORDER BY created_at DESC 
     LIMIT $2`,
    [userId, PASSWORD_POLICY.historySize]
  );

  if (result.rowCount === 0) return true;

  const bcrypt = await import('bcryptjs');
  for (const row of result.rows) {
    if (bcrypt.compareSync(newPasswordHash, row.password_hash)) {
      return false;
    }
  }
  return true;
}

export async function addPasswordHistory(userId: string, passwordHash: string): Promise<void> {
  await db.query(
    `INSERT INTO password_history (user_id, password_hash) VALUES ($1, $2)`,
    [userId, passwordHash]
  );

  await db.query(
    `DELETE FROM password_history 
     WHERE user_id = $1 
       AND id NOT IN (
         SELECT id FROM password_history 
         WHERE user_id = $1 
         ORDER BY created_at DESC 
         LIMIT $2
       )`,
    [userId, PASSWORD_POLICY.historySize]
  );
}

export async function checkPasswordExpiry(userId: string, hotelId?: string | null): Promise<{ expired: boolean; daysRemaining: number }> {
  const query = `SELECT password_changed_at, created_at FROM users WHERE id = $1`;
  const result = hotelId
    ? await db.tenantQuery(hotelId, query, [userId])
    : await db.query(query, [userId]);

  if (result.rowCount === 0) {
    return { expired: true, daysRemaining: 0 };
  }

  const changedAt = new Date(result.rows[0].password_changed_at || result.rows[0].created_at);
  const daysSinceChange = Math.floor((Date.now() - changedAt.getTime()) / 86400000);
  const daysRemaining = PASSWORD_POLICY.maxAgeDays - daysSinceChange;

  return {
    expired: daysRemaining <= 0,
    daysRemaining: Math.max(0, daysRemaining),
  };
}

export function generatePasswordResetToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function estimatePasswordStrength(password: string): { label: string; color: string; score: number } {
  const { score } = validatePasswordStrength(password);
  if (score < 25) return { label: 'Weak', color: 'red', score };
  if (score < 50) return { label: 'Fair', color: 'orange', score };
  if (score < 75) return { label: 'Good', color: 'yellow', score };
  return { label: 'Strong', color: 'green', score };
}
