import { Router } from 'express';
import type { Pool } from 'pg';
import type { Store } from '../../data/store.ts';
import {
  getIdentity,
  requireAdministrator,
} from '../../middleware/identity.ts';
import { loadQueueStatuses, loadServiceCatalog } from '../services/services.catalog.ts';
import {
  createMemoryServiceRepository,
  type ServiceRepository,
} from '../services/services.repository.ts';
import { reportFileName, reportToCsv } from './reports.export.ts';
import { buildReport, getAdminReport } from './reports.service.ts';

export function createReportsRouter(
  store: Store,
  repository: ServiceRepository =
    createMemoryServiceRepository(store.services),
  database?: Pool,
) {
  const router = Router();

  async function loadData() {
    return Promise.all([
      loadServiceCatalog(store, repository, database),
      loadQueueStatuses(database),
    ]);
  }

  router.get('/', async (request, response) => {
    const actor = requireAdministrator(getIdentity(response));
    const [catalog, statuses] = await loadData();
    response.set('Cache-Control', 'no-store');
    response.json({
      data: getAdminReport(catalog, actor, request.query, new Date(), statuses),
    });
  });

  router.get('/export.csv', async (request, response) => {
    const actor = requireAdministrator(getIdentity(response));
    const [catalog, statuses] = await loadData();
    const report = buildReport(catalog, actor, request.query, new Date(), statuses);
    response.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${reportFileName(report)}"`,
      'Cache-Control': 'no-store',
    });
    response.send(`\uFEFF${reportToCsv(report)}`);
  });

  return router;
}
