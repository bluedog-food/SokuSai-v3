const port = 4173;
const databasePort = 54330;
const youtubePort = 4174;
const origin = `http://127.0.0.1:${port}`;
const databaseUrl = `postgres://postgres:postgres@127.0.0.1:${databasePort}/postgres`;

export const E2E = {
  databasePort,
  youtubePort,
  origin,
  databaseUrl,
  env: {
    PORT: String(port),
    HOST: '127.0.0.1',
    SOKUSAI_LAB: '1',
    DATABASE_URL: databaseUrl,
    APP_URL: origin,
    BETTER_AUTH_SECRET: 'e2e-secret-e2e-secret-e2e-secret-e2e',
    GOOGLE_CLIENT_ID: 'e2e-client',
    GOOGLE_CLIENT_SECRET: 'e2e-client-secret',
    YOUTUBE_API_KEY: 'e2e-key',
    YOUTUBE_API_ROOT: `http://127.0.0.1:${youtubePort}/`,
  },
};
