/**
 * JJ NEXUS — Shared Date Formatting Utilities
 *
 * Consolidates duplicate date-formatting logic from:
 *   - lib/analytics/index.ts (formatDateISO, parseLocalDate)
 *   - lib/analytics/reports.ts (formatDateISO, parseLocalDate)
 *   - lib/journey/index.ts (formatDate)
 *   - components/operations/shared.tsx (formatDate, formatDateTime)
 */

/**
 * Formats a Date object as an ISO date string (YYYY-MM-DD).
 * Uses local date parts — no timezone offset shift.
 */
export function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns today's date as an ISO string (YYYY-MM-DD).
 * Replaces the `new Date().toISOString().slice(0, 10)` pattern.
 */
export function todayISO(): string {
  return formatDateISO(new Date());
}

/**
 * Parses a YYYY-MM-DD string into a Date using local timezone.
 * Avoids the UTC midnight shift that `new Date('2024-01-15')` causes.
 */
export function parseLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Formats a date string for display in en-IN locale (e.g., "15 Jul 2026").
 * Returns '—' for null/undefined input.
 */
export function formatDateDisplay(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Formats a date string for display in en-US locale with weekday (e.g., "Mon, Jul 15, 2026").
 * Used for guest-facing messages (WhatsApp, email).
 */
export function formatDateFriendly(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Formats a date string as date + time in en-IN locale (e.g., "15 Jul 2026, 02:30 pm").
 * Returns '—' for null/undefined input.
 */
export function formatDateTimeDisplay(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Formats a time string (HH:MM:SS) for display in en-IN locale.
 * Returns '—' for null/undefined input.
 */
export function formatTimeDisplay(timeStr: string | null | undefined): string {
  if (!timeStr) return '—';
  return new Date(`2000-01-01T${timeStr}`).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Formats a date string as short day + month (e.g., "15 Jul").
 */
export function formatDayMonth(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
