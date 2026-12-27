import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { E2E } from './config.ts';
import { addOshi, login, query } from './database.ts';
import { watchProblems } from './problems.ts';

const ACTIONS = ['一つずつ折る', '左の角を折る', '右の角を折る', '左の翼を折る', '右の翼を折る', '翼を広げる'];
const planesOf = async (channelId: string) =>
  (await query('SELECT is_special FROM planes WHERE channel_id = $1', [channelId])).rows;

test('キーボードだけで折って飛ばし、同じ日は使用済みになる', async ({ page, context }) => {
  const problems = await watchProblems(page);
  const { channelId } = await addOshi(await login(context), 'ほしの推し');
  await page.goto('/home');
  await page.getByRole('link', { name: 'ほしの推しへの紙飛行機を折る' }).press('Enter');
  for (const name of ACTIONS) await page.getByRole('button', { name }).press('Enter');
  await expect(page.getByText('6/6')).toBeVisible();
  expect(await planesOf(channelId)).toHaveLength(0);
  await page.getByRole('button', { name: '飛ばす' }).press('Enter');
  await expect(page.getByTestId('plane')).toBeVisible();
  await expect(page.getByTestId('star')).toBeVisible({ timeout: 10_000 });
  // 飛び終えたら、メッセージへ移動して読み上げられる
  await expect(page.getByRole('heading', { name: '想いが届きますように。' })).toBeFocused({ timeout: 10_000 });
  expect(await planesOf(channelId)).toEqual([{ is_special: false }]);

  await page.getByRole('link', { name: '推しの一覧へ' }).click();
  await expect(page.getByText('今日はもう飛ばしました')).toBeVisible();
  await page.goBack();
  await expect(page.getByText('今日の紙飛行機は、もう飛ばしました')).toBeVisible();
  expect(problems).toEqual([]);
});

test('記念日は特別な用紙になり、おまかせで折れる', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const userId = await login(context);
  const { id, channelId } = await addOshi(userId);
  await query(
    `INSERT INTO anniversaries (user_id, channel_id, slot, month, day, effective_from)
     SELECT $1, $2, 1, extract(month FROM d), extract(day FROM d), d FROM sokusai_date(now()) d`,
    [userId, channelId],
  );
  await page.goto(`/oshi/${id}/fold`);
  await expect(page.getByText('今日は記念日です')).toBeVisible();
  await page.getByRole('button', { name: 'おまかせで折る' }).click();
  await page.getByRole('button', { name: '飛ばす' }).click({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: '想いが届きますように。' })).toBeVisible();
  await expect(page.getByTestId('star')).toBeInViewport({ ratio: 1 });
  expect(await planesOf(channelId)).toEqual([{ is_special: true }]);
});

test('用紙に宛名と今日の日付があり、記録を待つあいだだけ構える', async ({ page, context }) => {
  const problems = await watchProblems(page);
  const { id } = await addOshi(await login(context), 'とても長い名前のほしの推し');
  const today = (await query("SELECT to_char(sokusai_date(now()), 'YYYY.MM.DD') AS d", [])).rows[0].d;
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/planes', async (route) => {
    await held;
    await route.abort();
  });
  await page.goto(`/oshi/${id}/fold`);
  const paper = page.getByTestId('paper');
  await expect(paper).toContainText('とても長い名前のほ…へ');
  await expect(paper).toContainText(today);
  for (const name of ACTIONS) await page.getByRole('button', { name }).click();
  await expect(paper).not.toContainText(today);
  await expect(page.getByText('想いを込めて飛ばしましょう。')).toBeVisible();
  await page.getByRole('button', { name: '飛ばす' }).click();
  await expect(paper).not.toHaveCSS('rotate', 'none');
  release();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(paper).toHaveCSS('rotate', 'none');
  expect(problems).toEqual([]);
});

test('応答が失われても、再送で2機目にならず、飛行を見られる', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { id, channelId } = await addOshi(await login(context));
  const sent: string[] = [];
  await page.route('**/planes', async (route) => {
    sent.push(route.request().postData() ?? '');
    if (sent.length > 1) return route.continue();
    await route.fetch(); // サーバーには届いたが、応答が返らない
    await route.abort();
  });
  await page.goto(`/oshi/${id}/fold`);
  for (const name of ACTIONS) await page.getByRole('button', { name }).click();
  await page.getByRole('button', { name: '飛ばす' }).click();
  await expect(page.getByRole('alert')).toContainText('飛ばせたか確認できませんでした');
  // 完成した機体のまま待ち、もう一度飛ばせる
  await expect(page.getByText('推しへ、想いを込めて飛ばしましょう。')).toBeVisible();
  await page.getByRole('button', { name: '飛ばす' }).click();
  await expect(page.getByRole('heading', { name: '想いが届きますように。' })).toBeVisible();
  expect(sent[0]).toBe(sent[1]);
  expect(await planesOf(channelId)).toHaveLength(1);
});

for (const [status, text] of [
  ['hidden', 'この夜空は見られません。'],
  ['detached', 'この夜空は見られますが、新しくは飛ばせません。'],
] as const) {
  test(`折っている間に ${status} になったら、状態に合う案内を出す`, async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { id, channelId } = await addOshi(await login(context));
    await page.goto(`/oshi/${id}/fold`);
    for (const name of ACTIONS) await page.getByRole('button', { name }).click();
    await query(
      status === 'hidden'
        ? "UPDATE channels SET status = 'hidden', hidden_by = 'owner' WHERE id = $1"
        : "UPDATE channels SET status = 'detached', youtube_channel_id = NULL, detached_at = now() WHERE id = $1",
      [channelId],
    );
    await page.getByRole('button', { name: '飛ばす' }).click();
    await expect(page.getByRole('alert')).toContainText(text);
    await expect(page.getByRole('button', { name: '飛ばす' })).toHaveCount(0);
    expect(await planesOf(channelId)).toHaveLength(0);
  });
}

test('飛ばすAPIは、不正な要求を断る', async ({ context, playwright }) => {
  const { id, channelId } = await addOshi(await login(context));
  const url = `/api/registrations/${id}/planes`;
  const origin = { Origin: E2E.origin };
  const post = (data: unknown, headers: Record<string, string> = origin) => context.request.post(url, { data, headers });
  expect((await post({ requestId: 'x' })).status()).toBe(400);
  // 画面を持たないルートが例外で終わっても、キャッシュさせない
  for (const [status, response] of [
    [403, await post({ requestId: randomUUID() }, { Origin: 'https://evil.test' })],
    [400, await context.request.get(url)],
  ] as const) {
    expect([response.status(), response.headers()['cache-control']]).toEqual([status, 'no-store']);
  }
  const anonymous = await playwright.request.newContext({ baseURL: E2E.origin });
  const denied = await anonymous.post(url, { data: { requestId: randomUUID() }, headers: origin });
  expect(denied.status()).toBe(401);
  expect((await denied.json()).error.code).toBe('UNAUTHENTICATED');
  await anonymous.dispose();
  expect(await planesOf(channelId)).toHaveLength(0);

  const requestId = randomUUID();
  const first = await post({ requestId });
  expect([first.status(), first.headers()['cache-control']]).toEqual([201, 'private, no-store']);
  const again = await post({ requestId });
  expect([again.status(), await again.json()]).toEqual([200, await first.json()]);
  expect((await post({ requestId: randomUUID() })).status()).toBe(409);
  const paper = await context.request.get(`/api/registrations/${id}/paper`);
  expect(await paper.json()).toEqual({ paper: 'used', date: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
});

test('記念日を追加し、変更すると30日のあいだ変えられない', async ({ page, context }) => {
  const { id } = await addOshi(await login(context));
  await page.goto(`/oshi/${id}`);
  const add = page.getByRole('group', { name: '記念日を追加する' });
  await add.getByLabel('月', { exact: true }).selectOption('2');
  await add.getByLabel('日', { exact: true }).selectOption('30');
  await page.getByRole('button', { name: '追加する' }).click();
  await expect(page.getByRole('alert')).toContainText('日付を確認してください');
  await add.getByLabel('日', { exact: true }).selectOption('29');
  await page.getByRole('button', { name: '追加する' }).click();
  await expect(page.getByRole('heading', { name: '2月29日' })).toBeVisible();
  const item = page.getByRole('listitem').filter({ hasText: '明日から有効になります' });
  await item.getByLabel('月', { exact: true }).selectOption('3');
  await page.getByRole('button', { name: '2月29日を変更する' }).click();
  await expect(page.getByRole('heading', { name: '3月29日' })).toBeVisible();
  await expect(page.getByText('次に変更や削除ができるのは')).toBeVisible();
  await expect(page.getByRole('button', { name: '3月29日を変更する' })).toHaveCount(0);
});
