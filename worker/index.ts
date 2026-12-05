import { createServer } from 'node:http';
import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { Pool } from 'pg';
import { createApp } from '../server/src/app.ts';
import { createStore } from '../server/src/data/store.ts';
import { readAiConfig } from '../server/src/modules/assistant/assistant.service.ts';

const PORT = 8080;

// Hyperdrive pools the real PostgreSQL connections, so each request opens its own client.
createServer((request, response) => {
  const database = new Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 3 });
  response.once('close', () => {
    database.end().catch(() => {});
  });
  const ai = readAiConfig({ OPENAI_API_KEY: env.OPENAI_API_KEY, OPENAI_MODEL: env.OPENAI_MODEL });
  createApp(createStore(), { database, ai })(request, response);
}).listen(PORT);

export default httpServerHandler({ port: PORT });
