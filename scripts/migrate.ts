import { migrateDatabase } from '../server/db/migrate.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL を設定してください');
await migrateDatabase(url);
console.log('マイグレーションを適用しました');
