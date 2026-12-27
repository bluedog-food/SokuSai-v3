import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../env.ts';
import * as schema from './schema.ts';

export const createDb = (pool: pg.Pool) => drizzle(pool, { schema });
export type Db = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// 開発時の再読み込みで接続が増え続けないよう、プロセスに1つだけ持つ
const shared = globalThis as { sokusaiPool?: pg.Pool };

export function pool(): pg.Pool {
  shared.sokusaiPool ??= new pg.Pool({ connectionString: env().DATABASE_URL, max: 10 });
  return shared.sokusaiPool;
}

let cached: Db | undefined;
export function db(): Db {
  cached ??= createDb(pool());
  return cached;
}
