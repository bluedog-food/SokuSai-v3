import { existsSync } from 'node:fs';
import { migrateDatabase } from '../server/db/migrate.ts';
import { startPostgres } from './postgres.ts';

const databaseDir = '.pgdata';
const database = await startPostgres({ databaseDir, port: 54329, create: !existsSync(`${databaseDir}/PG_VERSION`) });
await migrateDatabase(database.url);
console.log(`DBを起動しました: ${database.url}（Ctrl+C で停止）`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await database.stop();
    process.exit(0);
  });
}
