import { Router } from 'express';
import type { Pool } from 'pg';
import type { Store } from '../../data/store.ts';
import { getIdentity, requireIdentity } from '../../middleware/identity.ts';
import { loadQueueStatuses, loadServiceCatalog } from '../services/services.catalog.ts';
import type { ServiceRepository } from '../services/services.repository.ts';
import type { AiConfig } from './assistant.ai.ts';
import { answerQuestion, validateQuestion } from './assistant.service.ts';

export function createAssistantRouter(
  store: Store,
  repository: ServiceRepository,
  database: Pool | undefined,
  ai: AiConfig | null,
) {
  const router = Router();

  router.post('/', async (request, response) => {
    const actor = requireIdentity(getIdentity(response));
    const message = validateQuestion(request.body);
    const [catalog, statuses] = await Promise.all([
      loadServiceCatalog(store, repository, database),
      loadQueueStatuses(database),
    ]);
    response.set('Cache-Control', 'no-store');
    response.json({ data: await answerQuestion(catalog, actor, message, ai, statuses) });
  });

  return router;
}
