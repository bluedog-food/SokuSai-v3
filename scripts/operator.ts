import { parseArgs } from 'node:util';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { users } from '../server/db/schema.ts';

/** 運営者の権限を付け外しする。対象者は、先に一度ログインしておく必要がある */
const { positionals } = parseArgs({ allowPositionals: true });
const [command, email] = positionals;
if ((command !== 'grant' && command !== 'revoke') || !email) {
  console.error('使い方: pnpm operator grant|revoke <メールアドレス>');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL を設定してください');
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const { rowCount } = await drizzle(client)
    .update(users)
    .set({ isOperator: command === 'grant' })
    .where(eq(users.email, email.toLowerCase()));
  if (rowCount === 1) console.log(command === 'grant' ? '運営者にしました' : '運営者から外しました');
  else {
    console.error('このメールアドレスの利用者がいません。先に一度ログインしてください');
    process.exitCode = 1;
  }
} finally {
  await client.end();
}
