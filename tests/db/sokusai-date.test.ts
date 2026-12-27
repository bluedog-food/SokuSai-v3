import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { useDatabase } from './helpers.ts';

const context = useDatabase();

test.each([
  ['2026-12-26T02:59:59.999+09:00', '2026-12-25'],
  ['2026-12-26T03:00:00+09:00', '2026-12-26'],
  ['2027-01-01T02:59:59+09:00', '2026-12-31'],
  ['2026-12-25T18:00:00Z', '2026-12-26'],
])('%s は %s', async (at, expected) => {
  const { rows } = await context.db.execute(sql`SELECT sokusai_date(${at}::timestamptz)::text AS d`);
  expect(rows[0]?.d).toBe(expected);
});

test('DBのタイムゾーン設定に左右されない', async () => {
  await context.db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL TimeZone = 'America/Los_Angeles'`);
    const { rows } = await tx.execute(sql`SELECT sokusai_date('2026-12-26T03:00:00+09:00')::text AS d`);
    expect(rows[0]?.d).toBe('2026-12-26');
  });
});
