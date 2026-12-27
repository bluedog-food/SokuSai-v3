import { expect, test } from '@playwright/test';
import { watchProblems } from './problems.ts';

test('トップがCSP違反なしで動き、画面遷移できる', async ({ page }) => {
  const problems = await watchProblems(page);
  const response = await page.goto('/');
  const csp = response?.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("script-src 'self' 'sha256-");
  expect(csp).not.toContain('unsafe');
  expect(response?.headers()['set-cookie']).toBeUndefined();
  // 全体を読み直さずに移動できる = ハイドレーションが成功している
  await page.evaluate(() => Object.assign(window, { kept: true }));
  await page.getByRole('link', { name: '夜空の試作を見る' }).click();
  await expect(page.getByTestId('sky')).toHaveAttribute('data-state', 'ready');
  expect(await page.evaluate(() => 'kept' in window)).toBe(true);
  expect(problems).toEqual([]);
});

test('夜空を描き、更新と切り替えをしても壊れない', async ({ page }) => {
  const problems = await watchProblems(page);
  await page.goto('/lab/sky?planes=1000000');
  await expect(page.getByTestId('sky')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('stats')).toContainText('fps');
  await page.getByRole('link', { name: '10分後の更新を再現する' }).click();
  await expect(page).toHaveURL(/step=1/);
  await page.getByRole('link', { name: '100機', exact: true }).click();
  await expect(page.getByTestId('sky')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('canvas')).toHaveCount(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('canvas')).toHaveCSS('width', '390px');
  expect(problems).toEqual([]);
});

test('動きを抑える設定では、またたきを止める', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/lab/sky?planes=3000');
  await expect(page.getByTestId('sky')).toHaveAttribute('data-state', 'ready');
  const first = await page.getByTestId('sky').screenshot();
  await page.waitForTimeout(1_500);
  expect((await page.getByTestId('sky').screenshot()).equals(first)).toBe(true);
  await expect(page.getByTestId('stats')).toHaveText('計測しています');
});

test('存在しないページは404で、キャッシュさせない', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  expect(response?.headers()['cache-control']).toBe('no-store');
  await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
});

test('幅320pxでも横にはみ出さない', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/', '/lab/sky']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
});
