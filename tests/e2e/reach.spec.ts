import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { E2E } from './config.ts';
import { addOshi, login, query } from './database.ts';
import { watchProblems } from './problems.ts';

const SHARED = 'public, max-age=0, s-maxage=600';
const channelOf = (n: number) => `UC${String(n).padStart(22, '0')}`;

async function addSky(n: number) {
  const { rows } = await query('INSERT INTO channels (youtube_channel_id, handle, plane_count) VALUES ($1, $2, 1) RETURNING id', [
    channelOf(n),
    `oshi${n}`,
  ]);
  const id = rows[0].id as string;
  await query("INSERT INTO planes (channel_id, request_id, flown_on, is_special) VALUES ($1, gen_random_uuid(), '2026-01-01', false)", [id]);
  return id;
}
const statusOf = async (id: string) => {
  const { rows } = await query('SELECT status, hidden_by FROM channels WHERE id = $1', [id]);
  return [rows[0].status, rows[0].hidden_by];
};

test('申請から非公開まで、キーボードだけで進められる', async ({ page }) => {
  const problems = await watchProblems(page);
  const skyId = await addSky(7001);
  await page.goto('/about-for-creators');
  await page.getByRole('link', { name: '非公開・再公開を申請する' }).press('Enter');
  await page.getByLabel('YouTubeチャンネルのURL').fill('https://www.youtube.com/@oshi7001');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/visibility\/[0-9a-f-]{36}$/);
  const code = await page.getByLabel('確認コード', { exact: true }).inputValue();
  expect(code).toMatch(/^sokusai-/);

  await expect(page.getByText('非公開の記録も消えます')).toBeVisible();
  const verify = page.getByRole('button', { name: '確認する' });
  await verify.press('Enter');
  await expect(page.getByRole('alert')).toContainText('概要欄に確認コードが見つかりません');
  // 確認は1分に1回まで
  await verify.press('Enter');
  await expect(page.getByRole('alert')).toContainText('1分に1回');
  expect(await statusOf(skyId)).toEqual(['open', null]);

  const requestId = page.url().split('/').at(-1);
  await query("DELETE FROM rate_limits WHERE key = $1", [`verifyMinute:${requestId}`]);
  await page.request.get(`http://127.0.0.1:${E2E.youtubePort}/description?id=${channelOf(7001)}&text=${code}`);
  await verify.press('Enter');
  await expect(page.getByRole('heading', { name: '夜空を非公開にしました' })).toBeVisible();
  expect(await statusOf(skyId)).toEqual(['hidden', 'owner']);
  for (const path of [`/sky/${skyId}`, `/sky/${skyId}/card.png`]) {
    const response = await page.request.get(path);
    expect([path, response.status(), response.headers()['cache-control']]).toEqual([path, 404, 'no-store']);
  }
  expect(problems).toEqual([]);
});

test('共有カードはキャッシュでき、別表記では画像を作らない', async ({ request }) => {
  const id = await addSky(7002);
  const get = (path: string) => request.get(path, { maxRedirects: 0 });
  const card = await get(`/sky/${id}/card.png`);
  expect([card.status(), card.headers()['content-type'], card.headers()['cache-control']]).toEqual([200, 'image/png', SHARED]);
  expect(card.headers()['set-cookie']).toBeUndefined();
  const query = await get(`/sky/${id}/card.png?x=1`);
  expect([query.status(), query.headers().location, query.headers()['cache-control']]).toEqual([302, `/sky/${id}/card.png`, 'no-store']);
  // 消去の対象にない別表記は、中身を返しても、キャッシュさせてはいけない
  for (const path of [`/sky/${id.toUpperCase()}/card.png`, `/sky/${id}/card.png.data`, `/sky/${id}/card.png/`, `/api/skies/${id}.data`, `/sky/${randomUUID()}/card.png`]) {
    expect([path, (await get(path)).headers()['cache-control']]).not.toEqual([path, SHARED]);
  }
});

test('夜空の共有情報は、固定URLだけを使いhandleを含まない', async ({ page }) => {
  const id = await addSky(7003);
  await page.goto('/@oshi7003');
  const content = (property: string) => page.locator(`meta[property="${property}"]`).getAttribute('content');
  expect(await content('og:url')).toBe(`${E2E.origin}/sky/${id}`);
  expect(await content('og:image')).toBe(`${E2E.origin}/sky/${id}/card.png`);
  const metas = await page.locator('meta').evaluateAll((all) => all.map((meta) => meta.getAttribute('content')).join());
  expect(metas).not.toContain('oshi7003');
});

test('案内文をコピーでき、できない環境では選択した状態にする', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const oshi = await addOshi(await login(context), 'ひみつの名前');
  await page.goto(`/oshi/${oshi.id}`);
  await page.getByRole('button', { name: '固定コメント用の案内文をコピーする' }).click();
  await expect(page.getByText('コピーしました')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(`${E2E.origin}/sky/${oshi.channelId}`);
  expect(copied).not.toContain('ひみつの名前');

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('不可'));
  });
  await page.getByRole('button', { name: '夜空のURLをコピーする' }).click();
  await expect(page.getByText('コピーできませんでした')).toBeVisible();
  const selected = await page.getByLabel('夜空のURL', { exact: true }).evaluate((field: HTMLTextAreaElement) => field.selectionEnd - field.selectionStart);
  expect(selected).toBe(`${E2E.origin}/sky/${oshi.channelId}`.length);
});

test('運営者だけが、理由を付けて夜空を止められる', async ({ page, context }) => {
  const problems = await watchProblems(page);
  const skyId = await addSky(7005);
  const userId = await login(context);
  const forbidden = () =>
    context.request.post('/admin/channels', { form: { intent: 'hide', skyId, reason: 'x' }, headers: { Origin: E2E.origin } });
  expect((await page.goto('/admin/channels'))?.status()).toBe(404);
  expect((await forbidden()).status()).toBe(404);
  expect(await statusOf(skyId)).toEqual(['open', null]);

  await query('UPDATE users SET is_operator = true WHERE id = $1', [userId]);
  await page.goto('/admin/channels');
  await page.getByLabel('チャンネルか夜空のURL').fill('@oshi7005');
  await page.getByRole('button', { name: '探す' }).click();
  await expect(page).toHaveURL(`${E2E.origin}/admin/channels?sky=${skyId}`);
  await page.getByRole('button', { name: '非公開にする' }).click();
  await expect(page.getByLabel('操作の理由')).toHaveAccessibleDescription(/1〜500文字/);
  await page.getByLabel('操作の理由').fill('事務所からの依頼');
  await page.getByRole('button', { name: '非公開にする' }).click();
  await expect(page.getByText('非公開（運営者）')).toBeVisible();
  await expect(page.getByText('事務所からの依頼')).toBeVisible();
  expect(await statusOf(skyId)).toEqual(['hidden', 'operator']);
  expect(problems).toEqual([]);
});

test('すべての画面から規約とプライバシーを開け、幅320pxでもはみ出さない', async ({ page, context }) => {
  const skyId = await addSky(7006);
  await page.setViewportSize({ width: 320, height: 640 });
  const oshi = await addOshi(await login(context));
  for (const path of ['/', '/login', '/search', `/sky/${skyId}`, '/home', `/oshi/${oshi.id}`, '/about-for-creators', '/visibility/new', '/terms', '/privacy']) {
    await page.goto(path);
    await expect(page.getByRole('link', { name: '利用規約', exact: true })).toHaveAttribute('href', '/terms');
    await expect(page.getByRole('link', { name: 'プライバシーポリシー', exact: true }).last()).toHaveAttribute('href', '/privacy');
    expect([path, await page.evaluate(() => document.documentElement.scrollWidth)]).toEqual([path, 320]);
  }
});

test('workerが動いていなければ、監視用のURLが異常を返す', async ({ request }) => {
  const response = await request.get('/healthz/worker');
  expect([response.status(), response.headers()['cache-control']]).toEqual([503, 'no-store']);
});
