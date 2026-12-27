import EmbeddedPostgres from 'embedded-postgres';

/** 開発とテスト用のPostgreSQL。本番では使わない */
export async function startPostgres(options: { databaseDir: string; port: number; create: boolean }) {
  const server = new EmbeddedPostgres({
    databaseDir: options.databaseDir,
    port: options.port,
    user: 'postgres',
    password: 'postgres',
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
  });
  if (options.create) await server.initialise();
  await server.start();
  return { url: `postgres://postgres:postgres@127.0.0.1:${options.port}/postgres`, stop: () => server.stop() };
}
