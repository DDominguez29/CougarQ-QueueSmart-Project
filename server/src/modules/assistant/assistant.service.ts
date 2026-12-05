import type { Store } from '../../data/store.ts';
import { ApiError } from '../../shared/ApiError.ts';
import type { Identity } from '../../shared/models.ts';
import { askModel, type AiConfig } from './assistant.ai.ts';
import { collectFacts } from './assistant.facts.ts';
import { answerWithRules } from './assistant.rules.ts';

export const MESSAGE_LIMIT = 300;

export function validateQuestion(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object.');
  }
  const { message } = body as { message?: unknown };
  if (message === undefined || message === null) throw new ApiError(400, 'VALIDATION_ERROR', 'Message is required.');
  if (typeof message !== 'string') throw new ApiError(400, 'VALIDATION_ERROR', 'Message must be a string.');
  const trimmed = message.trim();
  if (!trimmed) throw new ApiError(400, 'VALIDATION_ERROR', 'Message is required.');
  if (trimmed.length > MESSAGE_LIMIT) {
    throw new ApiError(400, 'VALIDATION_ERROR', `Message must be ${MESSAGE_LIMIT} characters or fewer.`);
  }
  return trimmed;
}

export function readAiConfig(env: Record<string, string | undefined>): AiConfig | null {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey, model: env.OPENAI_MODEL?.trim() || 'gpt-4o-mini' };
}

export async function answerQuestion(
  store: Store,
  actor: Identity,
  message: string,
  ai: AiConfig | null,
  queueStatuses: Map<string, 'open' | 'closed'> = new Map(),
  now = new Date(),
) {
  const facts = collectFacts(store, actor, queueStatuses, now);
  const systemAnswer = answerWithRules(message, facts);
  if (!ai) return { reply: systemAnswer, source: 'queue-data' as const };
  try {
    return { reply: await askModel(ai, message, facts, systemAnswer), source: 'ai' as const };
  } catch {
    // The built-in answer is always available, so an AI outage never blocks the student.
    return { reply: systemAnswer, source: 'queue-data' as const };
  }
}
