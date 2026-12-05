import type { AssistantFacts } from './assistant.facts.ts';

export interface AiConfig {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const INSTRUCTIONS = `You are the CougarQ queue assistant for the University of Houston Campus Store.
Answer the student's question in one to three short, friendly sentences.
Use only the queue facts provided. Never invent numbers, services, or policies.
Wait times are estimates. If the facts do not answer the question, say so and mention what you can help with:
place in line, estimated wait, shortest line, open services, and joining or leaving a queue.`;

export async function askModel(
  config: AiConfig,
  message: string,
  facts: AssistantFacts,
  systemAnswer: string,
): Promise<string> {
  const response = await (config.fetch ?? fetch)('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(config.timeoutMs ?? 8000),
    body: JSON.stringify({
      model: config.model,
      temperature: 0.3,
      max_tokens: 200,
      messages: [
        { role: 'system', content: INSTRUCTIONS },
        {
          role: 'user',
          content: `Queue facts: ${JSON.stringify(facts)}\nAnswer from the queue system: ${systemAnswer}\n\nStudent question: ${message}`,
        },
      ],
    }),
  });
  if (!response.ok) throw new Error(`OpenAI request failed with status ${response.status}`);
  const body = await response.json() as { choices?: { message?: { content?: unknown } }[] };
  const reply = body.choices?.[0]?.message?.content;
  if (typeof reply !== 'string' || !reply.trim()) throw new Error('OpenAI returned an empty reply');
  return reply.trim().slice(0, 600);
}
