# Testing Skill

## Trigger
Use when: Writing unit tests, integration tests, E2E tests, or security tests.

## Framework
- **Unit tests**: Vitest (`vitest.config.ts`)
- **E2E tests**: Playwright (`playwright.config.ts`)
- **Security tests**: Custom runner in `tests/security/`

## Test Patterns

### Unit Test (Vitest)
```ts
import { describe, it, expect } from "vitest";
import { calculateDynamicPrice } from "@/lib/revenue/pricing";

describe("calculateDynamicPrice", () => {
  it("applies occupancy premium when occupancy > 80%", () => {
    const price = calculateDynamicPrice({
      basePrice: 100,
      occupancyRate: 0.85,
      seasonalityFactor: 1.0,
      daysUntilArrival: 14,
    });
    expect(price).toBeGreaterThan(100);
  });

  it("returns base price at low occupancy", () => {
    const price = calculateDynamicPrice({
      basePrice: 100,
      occupancyRate: 0.4,
      seasonalityFactor: 1.0,
      daysUntilArrival: 14,
    });
    expect(price).toBe(100);
  });
});
```

### E2E Test (Playwright)
```ts
import { test, expect } from "@playwright/test";

test("hotel admin can view bookings", async ({ page }) => {
  await page.goto("/login");
  await page.fill("[name=email]", "admin@hotel.com");
  await page.fill("[name=password]", "password123");
  await page.click("button[type=submit]");
  await expect(page.locator("text=Bookings")).toBeVisible();
});
```

## Validation Checklist
- [ ] New logic has corresponding unit tests
- [ ] Tests mock external services (no real API calls)
- [ ] Tests are deterministic (no flaky assertions)
- [ ] Edge cases covered (empty, null, boundary values)
- [ ] Error paths tested alongside success paths
- [ ] E2E tests for critical user flows
- [ ] Security tests for auth and RLS boundaries
- [ ] Test file co-located with source (`src/**/*.test.ts`)

## References
- `web-app/vitest.config.ts` — Vitest configuration
- `web-app/vitest.setup.ts` — global test setup
- `web-app/playwright.config.ts` — Playwright configuration
- `src/lib/ai/agent.test.ts` — example unit test
- `tests/security/` — security test patterns
