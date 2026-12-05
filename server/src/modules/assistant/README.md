# Queue assistant

`POST /api/assistant` with `{ "message": "How many people are ahead of me?" }`. Any signed-in user can ask; the answer is about that user's own queue entry. Messages are required, must be text, and are limited to 300 characters.

Response: `{ data: { reply, source } }`, where `source` is `ai` or `queue-data`.

## How it answers

1. **Live facts** (`assistant.facts.ts`): loads the current queue snapshot from PostgreSQL and builds the user's position, people ahead, estimated wait, and stage, plus every service's line length, estimated wait, and open/closed status, the quickest open line, today's served count and average wait, and the user's past visits. Wait times use the same estimates as the wait-time module.
2. **Built-in answer** (`assistant.rules.ts`): matches the question to a topic (place in line, wait, shorter line, open services, joining, leaving, history, how busy it is, help) and writes the answer from those facts. Closed queues are never suggested.
3. **Optional AI wording** (`assistant.ai.ts`): when `OPENAI_API_KEY` is set, the facts and the built-in answer are sent to OpenAI's chat completions API, which rewrites the reply conversationally. It is told to use only the facts given. If the key is missing, the request fails, or it takes longer than 8 seconds, the built-in answer is returned instead.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | not set | Turns on AI wording |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model used for AI wording |

Locally, add them to `.env`. On Cloudflare: `npx wrangler secret put OPENAI_API_KEY`.

## Frontend

Students open **Assistant** in the top navigation (`/assistant`). The page shows the conversation, suggested questions, and a text box.

Tests: `server/tests/assistant.test.ts` and `server/tests/final-features.integration.ts`.
