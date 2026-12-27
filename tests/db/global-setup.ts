import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { freePort } from '../free-port.ts';
import { startPostgres } from '../../scripts/postgres.ts';
import { migrateDatabase } from '../../server/db/migrate.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    pgUrl: string;
    template: string;
  }
}

/** Docker を使えない開発機のため embedded-postgres で起動する。TEST_PG_URL があればそれを使う。 */
export default async function setup(project: TestProject) {
  const stops: (() => Promise<unknown>)[] = [];
  let url = process.env.TEST_PG_URL;
  if (!url) {
    const dir = await mkdtemp(join(tmpdir(), 'sokusai-pg-'));
    const server = await startPostgres({ databaseDir: join(dir, 'data'), port: await freePort(), create: true });
    stops.push(server.stop, () => rm(dir, { recursive: true, force: true }));
    url = server.url;
  }
  const template = `sokusai_template_${randomBytes(4).toString('hex')}`;
  const admin = async (query: string) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    await client.query(query).finally(() => client.end());
  };
  await admin(`CREATE DATABASE ${template}`);
  stops.unshift(() => admin(`DROP DATABASE ${template}`));
  const templateUrl = new URL(url);
  templateUrl.pathname = template;
  await migrateDatabase(templateUrl.href);
  project.provide('pgUrl', url);
  project.provide('template', template);
  return async () => {
    for (const stop of stops) await stop();
  };
}
