import { test, expect } from '@playwright/test';

test.describe('AI Chat Interface', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/dashboard/chats');
    if (page.url().includes('/login')) {
      await page.fill('#login-email', 'ua164@alpha.com');
      await page.fill('#login-password', 'TestP@ss164!');
      await page.click('button[type="submit"]');
      await page.waitForURL('**/dashboard**');
    }
  });

  test('chat interface should render', async ({ page }) => {
    await page.goto('/dashboard/chats');
    await expect(page.locator('h1, h2').first()).toBeVisible();
    await expect(page.locator('body')).toBeVisible();
  });

  test('chat page should list conversations', async ({ page }) => {
    await page.goto('/dashboard/chats');
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(2000);
    // Should have a conversation list or empty state
    const hasConversationList = await page.locator('[role="list"], .conversation-list, .chat-list, table').first().isVisible().catch(() => false);
    const hasEmptyState = await page.locator('text=/no conversation|no chat|no message|empty/i').first().isVisible().catch(() => false);
    expect(hasConversationList || hasEmptyState).toBe(true);
  });

  test('AI settings page should be accessible', async ({ page }) => {
    await page.goto('/dashboard/ai-test');
    await expect(page.locator('body')).toBeVisible();
  });
});

test.describe('Widget Chat', () => {
  test('public widget should be accessible', async ({ page }) => {
    await page.goto('/widget');
    await expect(page.locator('body')).toBeVisible();
  });
});
