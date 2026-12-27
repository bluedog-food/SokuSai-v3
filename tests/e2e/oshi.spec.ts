import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { E2E } from './config.ts';
import { addOshi, login, query } from './database.ts';
import { watchProblems } from './problems.ts';

test('未ログインならログイン画面へ移り、Googleへ転送する', async ({ page }) => {
  const problems = await watchProblems(page);
  await page.goto('/oshi/new');
  await expect(page).toHaveURL(/\/login\?next=%2Foshi%2Fnew$/);
  await page.route('https://accounts.google.com/**', (route) => route.fulfill({ body: 'google' }));
  await page.getByRole('button', { name: 'Googleでログイン' }).click();
  await page.waitForURL('https://accounts.google.com/**');
  const target = new URL(page.url()).searchParams;
  expect(target.get('redirect_uri')).toBe(`${E2E.origin}/api/auth/callback/google`);
  expect(target.get('state')).toBeTruthy();
  expect(problems).toEqual([]);
});

test('画面内の遷移でログインを求められても、元の画面へ戻れる', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: '推しを登録する' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fhome$/);
});

test('トップのログインから、未ログインならログイン画面、ログイン済みなら一覧へ進む', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'ログイン' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fhome$/);
  await login(context);
  await page.goto('/');
  await page.getByRole('link', { name: 'ログイン' }).click();
  await expect(page.getByRole('heading', { name: '推しの一覧' })).toBeVisible();
});

test('一覧から、説明の付いた解除欄へ進んで解除できる', async ({ page, context }) => {
  const { id } = await addOshi(await login(context), 'やめる推し');
  await page.goto('/home');
  await page.getByRole('link', { name: 'やめる推しの登録を解除' }).press('Enter');
  await expect(page).toHaveURL(new RegExp(`/oshi/${id}#unregister$`));
  const unregister = page.getByRole('button', { name: '登録を解除する' });
  await expect(unregister).toBeInViewport();
  // キーボードの操作位置も、解除欄へ移っている
  await page.keyboard.press('Tab');
  await expect(unregister).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('まだ推しが登録されていません')).toBeVisible();
});

test('登録済みの推しを登録しようとしたら、その推しへ案内する', async ({ page, context }) => {
  const { id, channelId } = await addOshi(await login(context), '登録済みの推し');
  await query('UPDATE channels SET youtube_channel_id = $2 WHERE id = $1', [channelId, `UC${'8101'.padStart(22, '0')}`]);
  await page.goto('/oshi/new?url=@oshi8101');
  await page.getByLabel('推しのニックネーム').fill('同じ推し');
  await page.getByRole('button', { name: '登録する' }).click();
  await page.getByRole('alert').getByRole('link', { name: '登録済みの推しを見る' }).click();
  await expect(page).toHaveURL(new RegExp(`/oshi/${id}$`));
  await expect(page.getByRole('heading', { name: '登録済みの推しの設定' })).toBeVisible();
});

test('キーボードだけで、登録、変更、解除ができる', async ({ page, context }) => {
  const problems = await watchProblems(page);
  await login(context);
  const response = await page.goto('/oshi/new');
  expect(response?.headers()['cache-control']).toBe('private, no-store');

  const nickname = page.getByLabel('推しのニックネーム');
  const url = page.getByLabel('YouTubeチャンネルのURL');
  await nickname.focus();
  await page.keyboard.type('わたしの推し');
  await page.keyboard.press('Tab');
  await page.keyboard.type('https://youtu.be/abc');
  await page.keyboard.press('Enter');
  // 誤りのある欄へ移動し、理由を読み上げられる
  await expect(url).toBeFocused();
  await expect(url).toHaveAccessibleDescription(/このURLは使えません/);
  await expect(nickname).toHaveValue('わたしの推し');

  await url.fill('https://www.youtube.com/@Oshi1');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { name: 'わたしの推し' })).toBeVisible();

  await page.getByRole('link', { name: 'わたしの推しの設定' }).press('Enter');
  await nickname.fill('改名した推し');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '改名した推しの設定' })).toBeVisible();
  await expect(page.getByText('ニックネームを変更しました')).toBeVisible();
  await page.getByRole('button', { name: '登録を解除する' }).press('Enter');
  await expect(page.getByText('まだ推しが登録されていません')).toBeVisible();
  expect(problems).toEqual([]);
});

test('登録できない理由を伝える', async ({ page, context }) => {
  await login(context);
  await page.goto('/oshi/new');
  await page.getByLabel('推しのニックネーム').fill('推し');
  for (const [handle, text] of [
    ['@nobody', 'チャンネルが見つかりません'],
    ['@outage', 'YouTubeでチャンネルを確認できませんでした'],
  ] as const) {
    await page.getByLabel('YouTubeチャンネルのURL').fill(handle);
    await page.getByRole('button', { name: '登録する' }).click();
    await expect(page.getByText(text)).toBeVisible();
  }
});

test('他人の推しの設定は404になる', async ({ page, context }) => {
  await login(context);
  const owner = randomUUID();
  await query("INSERT INTO users (id, name, email) VALUES ($1, '', $2)", [owner, `${owner}@example.com`]);
  const sky = await query('INSERT INTO channels (youtube_channel_id) VALUES ($1) RETURNING id', [`UC${owner}`]);
  const { rows } = await query("INSERT INTO registrations (user_id, channel_id, nickname) VALUES ($1, $2, '秘密') RETURNING id", [owner, sky.rows[0].id]);
  for (const id of [rows[0].id, 'not-a-uuid']) {
    const response = await page.goto(`/oshi/${id}`);
    expect(response?.status()).toBe(404);
    expect(await response?.text()).not.toContain('秘密');
  }
});

test('別のサイトから送られた変更は拒否する', async ({ context }) => {
  await login(context);
  for (const headers of [{ Origin: 'https://evil.test' }, {}] as Record<string, string>[]) {
    const response = await context.request.post('/settings', { form: { intent: 'delete', understood: 'yes' }, headers });
    expect(response.status()).toBeGreaterThanOrEqual(400);
  }
  expect((await context.request.get('/home', { maxRedirects: 0 })).status()).toBe(200);
});

test('退会は確認が必要で、終わるとログアウトする', async ({ page, context }) => {
  const id = await login(context);
  await page.goto('/settings');
  await page.getByRole('button', { name: '退会する' }).click();
  await expect(page.getByRole('alert')).toContainText('退会していません');
  await page.getByLabel('上の内容を確認しました').check();
  await page.getByRole('button', { name: '退会する' }).click();
  await expect(page).toHaveURL(`${E2E.origin}/`);
  expect((await query('SELECT 1 FROM users WHERE id = $1', [id])).rowCount).toBe(0);
  await page.goto('/home');
  await expect(page).toHaveURL(/\/login/);
});

test('ログインから時間がたっていたら、退会の前に再ログインを求める', async ({ page, context }) => {
  const id = await login(context, new Date(Date.now() - 2 * 60 * 60 * 1000));
  await page.goto('/settings');
  await expect(page.getByRole('link', { name: 'ログインし直す' })).toBeVisible();
  await context.request.post('/settings', { form: { intent: 'delete', understood: 'yes' }, headers: { Origin: E2E.origin } });
  expect((await query('SELECT 1 FROM users WHERE id = $1', [id])).rowCount).toBe(1);
});
