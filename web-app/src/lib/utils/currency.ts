/**
 * Radha AI — Shared Currency Formatting Utilities
 *
 * Consolidates duplicate currency formatters from:
 *   - app/dashboard/revenue/page.tsx
 *   - app/dashboard/guests/returning/page.tsx
 *   - app/dashboard/campaigns/page.tsx
 */

/**
 * Formats a number as Indian Rupees (e.g., "₹4,500").
 * Uses en-IN locale with no fractional digits.
 */
export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Formats a number as a percentage string (e.g., "85.3%").
 * Returns "0.0%" for falsy/NaN input.
 */
export function formatPercent(n: number): string {
  return `${(n || 0).toFixed(1)}%`;
}
