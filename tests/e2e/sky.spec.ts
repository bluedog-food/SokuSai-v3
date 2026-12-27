import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { E2E } from './config.ts';
import { addOshi, login, query } from './database.ts';
import { watchProblems } from './problems.ts';

const SHARED = 'public, max-age=0, s-maxage=600';
let serial = 900;

async function addSky(stars: number, handle = `sky${randomUUID().slice(0, 8)}`) {
  const { rows } = await query(
    'INSERT INTO channels (youtube_channel_id, handle, plane_count) VALUES ($1, $2, $3) RETURNING id',
    [`UC${randomUUID()}`, handle, stars],
  );
  const id = rows[0].id as string;
  await query(
    `INSERT INTO planes (channel_id, request_id, flown_on, is_special)
     SELECT $1, gen_random_uuid(), '2026-01-01', false FROM generate_series(1, $2::int)`,
    [id, stars],
  );
  return { id, handle };
}

test('共通の応答はキャッシュでき、ログイン中でもCookieや利用者の情報を含まない', async ({ context }) => {
  const userId = await login(context);
  const { id, handle } = await addSky(5);
  await query('UPDATE planes SET user_id = $1 WHERE id = (SELECT id FROM planes WHERE channel_id = $2 LIMIT 1)', [userId, id]);
  // セッションの更新時期が来ていても、Set-Cookie を付けない
  await query("UPDATE sessions SET updated_at = now() - interval '3 days', expires_at = now() + interval '1 hour' WHERE user_id = $1", [userId]);
  for (const path of [`/@${handle}`, `/@${handle}.data`, `/sky/${id}`, `/sky/${id}.data`, `/api/skies/${id}`]) {
    const response = await context.request.get(path);
    expect([path, response.status(), response.headers()['cache-control']]).toEqual([path, 200, SHARED]);
    expect(response.headers()['set-cookie']).toBeUndefined();
    expect(await response.text()).not.toContain(userId);
  }
  const mine = await context.request.get(`/api/skies/${id}/mine`);
  expect(mine.headers()['cache-control']).toBe('private, no-store');
  expect((await mine.json()).normal).toHaveLength(1);
});

test('消し漏れる別表記は、転送するかキャッシュさせない', async ({ request }) => {
  const { id, handle } = await addSky(1);
  const get = (path: string) => request.get(path, { maxRedirects: 0 });
  for (const path of [`/@${handle.toUpperCase()}`, `/%40${handle}`, `/@${handle}/`]) {
    const response = await get(path);
    expect([path, response.status(), response.headers().location]).toEqual([path, 302, `/@${handle}`]);
    expect(response.headers()['cache-control']).toBe('no-store');
  }
  expect((await get(`/sky/${id.toUpperCase()}`)).headers().location).toBe(`/sky/${id}`);
  const redirected = await get(`/api/skies/${id}?x=1`);
  expect([redirected.status(), redirected.headers().location]).toEqual([302, `/api/skies/${id}`]);
  for (const path of [`/@${handle}?x=1`, `/sky/${id}?x=1`]) {
    const response = await get(path);
    expect([response.status(), response.headers()['cache-control']]).toEqual([200, 'no-store']);
  }
  expect((await get(`/api/skies/${id.toUpperCase()}`)).status()).toBe(404);
});

test('非公開と存在しない夜空は、同じ404になりキャッシュされない', async ({ request }) => {
  const { id, handle } = await addSky(3);
  await query("UPDATE channels SET status = 'hidden', hidden_by = 'owner' WHERE id = $1", [id]);
  const bodies: string[] = [];
  for (const path of [`/sky/${id}`, `/sky/${randomUUID()}`, `/@${handle}`]) {
    const response = await request.get(path);
    expect([response.status(), response.headers()['cache-control']]).toEqual([404, 'no-store']);
    const body = await response.text();
    expect(body).toContain('この夜空は見られません');
    bodies.push(body.replaceAll(path, ''));
  }
  expect(bodies[0]).toBe(bodies[1]);
  expect((await request.get(`/api/skies/${id}`)).status()).toBe(404);
  const unknown = await request.get('/@nobody-knows');
  expect(unknown.status()).toBe(404);
  expect(await unknown.text()).toContain('夜空が見つかりません');
});

test('handleが .data で終わる夜空は、固定URLへ移す', async ({ request }) => {
  const { id } = await addSky(1, 'evil.data');
  const response = await request.get('/@evil.data.data', { maxRedirects: 0 });
  expect(await response.text()).toContain(`/sky/${id}`);
});

test('飛ばした直後から、夜空に自分の星が見える', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const problems = await watchProblems(page);
  const oshi = await addOshi(await login(context));
  await page.goto(`/oshi/${oshi.id}/fold`);
  for (const name of ['一つずつ折る', '左の角を折る', '右の角を折る', '左の翼を折る', '右の翼を折る', '翼を広げる', '飛ばす']) {
    await page.getByRole('button', { name }).click();
  }
  const mine = page.waitForResponse(`**/api/skies/${oshi.channelId}/mine`);
  await page.getByRole('link', { name: '推しの夜空を見る' }).click();
  expect((await (await mine).json()).normal).toHaveLength(1);
  await expect(page.getByTestId('sky')).toHaveAttribute('data-state', 'ready');
  expect(problems).toEqual([]);
});

test('1機も届いていない夜空でも、寂しい文言を出さない', async ({ page }) => {
  const { handle } = await addSky(0);
  await page.goto(`/@${handle}`);
  await expect(page.getByTestId('sky')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('body')).not.toContainText('届いていません');
});

test('検索から、夜空または「一番乗り」の登録へ進める', async ({ page, context }) => {
  const n = serial++;
  const channel = `UC${String(n).padStart(22, '0')}`;
  const search = async (url: string) => {
    await page.goto('/search');
    await page.getByLabel('YouTubeチャンネルのURL').fill(url);
    await page.getByRole('button', { name: '探す' }).click();
  };
  await login(context);
  await search(`https://www.youtube.com/@oshi${n}`);
  await expect(page.getByText('まだ紙飛行機は届いていません')).toBeVisible();
  await page.getByRole('link', { name: '一番乗りで紙飛行機を飛ばしに行く' }).click();
  await expect(page.getByLabel('YouTubeチャンネルのURL')).toHaveValue(`https://www.youtube.com/@oshi${n}`);

  await query('INSERT INTO channels (youtube_channel_id, handle, plane_count) VALUES ($1, $2, 1)', [channel, `oshi${n}`]);
  await search(`@oshi${n}`);
  await expect(page).toHaveURL(`${E2E.origin}/@oshi${n}`);
  await query("UPDATE channels SET status = 'hidden', hidden_by = 'owner' WHERE youtube_channel_id = $1", [channel]);
  await search(`@oshi${n}`);
  await expect(page.getByText('この夜空は見られません')).toBeVisible();
});

test('表示中に非公開になったら、次の更新で夜空を消す', async ({ page }) => {
  await page.clock.install();
  const { id } = await addSky(10);
  await page.goto(`/sky/${id}`);
  await expect(page.getByTestId('sky')).toHaveAttribute('data-state', 'ready');
  await query("UPDATE channels SET status = 'hidden', hidden_by = 'operator' WHERE id = $1", [id]);
  await page.clock.fastForward('10:31');
  await expect(page.getByRole('heading', { name: 'この夜空は見られません' })).toBeVisible();
});
