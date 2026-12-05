import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createDatabasePool, getDatabaseConfig, initializeSchema } from '../src/data/database.ts';
import { seedDatabaseAccounts } from '../src/data/seed-accounts.ts';
import { seedDatabaseServices } from '../src/data/seed-services.ts';
import { startBackend, stopBackend } from '../src/start.ts';

// Explicit opt-in. Never silently reuse DATABASE_URL for integration tests.
const config = getDatabaseConfig({ DATABASE_URL: process.env.TEST_DATABASE_URL });

test('reports and the queue assistant read live PostgreSQL data', async (t) => {
  const admin = createDatabasePool(config);
  const schema = `queuesmart_final_${randomUUID().replaceAll('-', '')}`;
  const serverConfig = { ...config, options: `-c search_path=${schema}` };
  const database = createDatabasePool(serverConfig);
  t.after(async () => {
    await database.end();
    try {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  });
  await admin.query(`CREATE SCHEMA ${schema}`);
  await initializeSchema(database);
  await seedDatabaseAccounts(database);
  await seedDatabaseServices(database);

  const pool = createDatabasePool(serverConfig);
  const server = await startBackend(pool, 0);
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  t.after(() => stopBackend(server, pool).catch(() => {}));

  async function call<T = Record<string, unknown>>(path: string, method = 'GET', body?: unknown, token?: string) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const json = response.headers.get('content-type')?.includes('json') && text ? JSON.parse(text) : null;
    return { status: response.status, data: json?.data as T, text, headers: response.headers };
  }

  async function login(email: string, password: string) {
    return (await call<{ token: string }>('/auth/login', 'POST', { email, password })).data.token;
  }

  const adminToken = await login('admin@uh.edu', 'Admin123');
  const studentToken = await login('student@cougarnet.uh.edu', 'Cougar123');
  await call('/auth/register', 'POST', { fullName: 'Maya Patel', email: 'mpatel@cougarnet.uh.edu', password: 'Cougar2026' });
  const mayaToken = await login('mpatel@cougarnet.uh.edu', 'Cougar2026');

  const { rows: services } = await database.query<{ id: string; name: string }>('SELECT id, name FROM services ORDER BY name');
  const main = services.find((service) => service.name === 'CTAP Main Lane')!;
  const express = services.find((service) => service.name === 'CTAP Express')!;
  const helpDesk = services.find((service) => service.name === 'Support Table Help Desk')!;

  await t.test('assistant answers from the student\'s real queue entry', async () => {
    assert.equal((await call(`/services/${main.id}/queue`, 'POST', {}, mayaToken)).status, 201);
    assert.equal((await call(`/services/${main.id}/queue`, 'POST', {}, studentToken)).status, 201);
    const answer = await call<{ reply: string; source: string }>('/assistant', 'POST', { message: 'How many people are ahead of me?' }, studentToken);
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.data, { reply: 'You\'re #2 in line for CTAP Main Lane, with 1 person ahead of you.', source: 'queue-data' });
    const wait = await call<{ reply: string }>('/assistant', 'POST', { message: 'how long is my wait?' }, studentToken);
    assert.match(wait.data.reply, /about 5 minutes/);
  });

  await t.test('assistant skips closed queues when suggesting a shorter line', async () => {
    assert.equal((await call(`/services/${express.id}/queue/status`, 'PATCH', { status: 'closed' }, adminToken)).status, 200);
    const answer = await call<{ reply: string }>('/assistant', 'POST', { message: 'Is there a shorter line?' }, studentToken);
    assert.match(answer.data.reply, /^Support Table Help Desk is shorter right now/);
    const open = await call<{ reply: string }>('/assistant', 'POST', { message: 'Which services are open?' }, studentToken);
    assert.match(open.data.reply, /Closed: CTAP Express\.$/);
  });

  await t.test('reports include student emails, service activity, and queue status', async () => {
    const queue = await call<{ nextEntryId: string }>(`/services/${main.id}/queue`, 'GET', undefined, adminToken);
    const nextEntryId = queue.data.nextEntryId;
    const serving = await call(`/services/${main.id}/queue/serve-next`, 'POST', { expectedEntryId: nextEntryId }, adminToken);
    assert.equal(serving.status, 200);
    assert.equal((await call(`/queue/${nextEntryId}/complete`, 'POST', {}, adminToken)).status, 200);

    const report = await call<{
      people: { userName: string; userEmail: string; servedVisits: number }[];
      serviceActivity: { name: string; queueStatus: string; waitingNow: number; servedVisits: number }[];
    }>('/admin/reports', 'GET', undefined, adminToken);
    assert.equal(report.status, 200);
    assert.deepEqual(report.data.people.map((person) => [person.userName, person.userEmail, person.servedVisits]), [
      ['Maya Patel', 'mpatel@cougarnet.uh.edu', 1],
    ]);
    const activity = Object.fromEntries(report.data.serviceActivity.map((service) => [service.name, service]));
    assert.equal(activity['CTAP Express'].queueStatus, 'closed');
    assert.equal(activity['CTAP Main Lane'].queueStatus, 'open');
    assert.equal(activity['CTAP Main Lane'].waitingNow, 1);
    assert.equal(activity['CTAP Main Lane'].servedVisits, 1);
    assert.equal(activity[helpDesk.name].servedVisits, 0);
  });

  await t.test('csv export downloads the same data for administrators only', async () => {
    const csv = await call('/admin/reports/export.csv', 'GET', undefined, adminToken);
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition') ?? '', /^attachment; filename="queuesmart-report-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv"$/);
    assert.match(csv.text, /Maya Patel,mpatel@cougarnet\.uh\.edu,1,1,0,/);
    assert.match(csv.text, /CTAP Express,.*,closed,0,0,0,0,/);
    assert.equal((await call('/admin/reports/export.csv', 'GET', undefined, studentToken)).status, 403);
  });
});
