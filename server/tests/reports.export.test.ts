import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { createApp } from '../src/app.ts';
import type { Store } from '../src/data/store.ts';
import type { IdentityResolver } from '../src/middleware/identity.ts';
import { csvCell, reportFileName, reportToCsv } from '../src/modules/reports/reports.export.ts';
import { buildReport, getAdminReport } from '../src/modules/reports/reports.service.ts';
import { admin, student, makeEntry, makeStore, expectApiError } from './fixtures.ts';

const day = { startDate: '2026-10-22', endDate: '2026-10-22' };

function served(id: string, userId: string, wait: number, serviceId = 'ctap', completedAt = '2026-10-22T16:00:00.000Z') {
  const end = Date.parse(completedAt);
  return makeEntry({
    id, userId, serviceId, status: 'served', completedAt, endedAt: completedAt,
    serviceStartedAt: new Date(end - 5 * 60_000).toISOString(),
    joinedAt: new Date(end - (wait + 5) * 60_000).toISOString(),
  });
}

function sampleStore() {
  return makeStore([
    { ...served('maya-1', 'maya', 10), userName: 'Maya Patel', userEmail: 'mpatel@cougarnet.uh.edu' },
    { ...served('maya-2', 'maya', 20, 'support', '2026-10-22T18:00:00.000Z'), userName: 'Maya Patel', userEmail: 'mpatel@cougarnet.uh.edu' },
    { ...served('jordan-1', 'jordan', 4), userName: 'Jordan Lee' },
    makeEntry({ id: 'jordan-left', userId: 'jordan', userName: 'Jordan Lee', status: 'left', endedAt: '2026-10-22T17:00:00.000Z' }),
    makeEntry({ id: 'waiting-1', userId: 'waiting-a' }),
    makeEntry({ id: 'waiting-2', userId: 'waiting-b' }),
    makeEntry({ id: 'serving-1', userId: 'serving-a', serviceId: 'support', status: 'serving', serviceStartedAt: '2026-10-22T19:00:00.000Z' }),
  ]);
}

test('report lists each student with their participation history', () => {
  const report = getAdminReport(sampleStore(), admin, day);
  assert.deepEqual(report.people.map((person) => [person.userName, person.visits, person.servedVisits, person.leftVisits]), [
    ['Jordan Lee', 2, 1, 1],
    ['Maya Patel', 2, 2, 0],
  ]);
  const maya = report.people.find((person) => person.userName === 'Maya Patel')!;
  assert.equal(maya.averageWaitMinutes, 15);
  assert.equal(maya.userEmail, 'mpatel@cougarnet.uh.edu');
  assert.equal(maya.lastVisitAt, '2026-10-22T18:00:00.000Z');
  const jordan = report.people.find((person) => person.userName === 'Jordan Lee')!;
  assert.equal(jordan.averageWaitMinutes, 4);
  assert.equal(jordan.userEmail, null);
});

test('report shows service details with current and finished queue activity', () => {
  const statuses = new Map([['support', 'closed' as const]]);
  const report = getAdminReport(sampleStore(), admin, day, new Date('2026-10-22T20:00:00Z'), statuses);
  assert.deepEqual(report.serviceActivity, [
    {
      id: 'support', name: 'Bookstore Support', description: 'General support', expectedDurationMinutes: 10, priority: 0,
      queueStatus: 'closed', waitingNow: 0, servingNow: 1, servedVisits: 1, leftVisits: 0, averageWaitMinutes: 20,
    },
    {
      id: 'ctap', name: 'CTAP Pickup', description: 'Material pickup', expectedDurationMinutes: 5, priority: 0,
      queueStatus: 'open', waitingNow: 2, servingNow: 0, servedVisits: 2, leftVisits: 1, averageWaitMinutes: 7,
    },
  ]);
});

test('service filter narrows activity and participation to one service', () => {
  const report = getAdminReport(sampleStore(), admin, { ...day, serviceId: 'support' });
  assert.deepEqual(report.serviceActivity.map((service) => service.id), ['support']);
  assert.deepEqual(report.people.map((person) => person.userName), ['Maya Patel']);
  assert.equal(report.people[0].visits, 1);
});

test('people without a stored name fall back to their ID and sort alphabetically on ties', () => {
  const report = getAdminReport(makeStore([served('a', 'zed', 1), served('b', 'amy', 1)]), admin, day);
  assert.deepEqual(report.people.map((person) => [person.userId, person.userName]), [['amy', null], ['zed', null]]);
});

test('full report keeps every visit while the screen version is paged', () => {
  const entries = Array.from({ length: 30 }, (_, index) => served(`visit-${index}`, `student-${index}`, 2));
  const store = makeStore(entries);
  assert.equal(buildReport(store, admin, day).visits.length, 30);
  const paged = getAdminReport(store, admin, { ...day, page: '2' });
  assert.equal(paged.visits.length, 5);
  assert.equal(paged.totalVisits, 30);
  assert.equal(paged.people.length, 30);
});

test('only administrators can build a report', () => {
  expectApiError(() => buildReport(sampleStore(), student, day), 403, 'FORBIDDEN');
});

test('csv cells are quoted when needed and formulas are neutralized', () => {
  assert.equal(csvCell('Maya Patel'), 'Maya Patel');
  assert.equal(csvCell('Pickup, express'), '"Pickup, express"');
  assert.equal(csvCell('Say "hi"'), '"Say ""hi"""');
  assert.equal(csvCell('line one\nline two'), '"line one\nline two"');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('+1 713'), "'+1 713");
  assert.equal(csvCell('@sum'), "'@sum");
  assert.equal(csvCell(-3), '-3');
  assert.equal(csvCell(4.5), '4.5');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
});

test('csv export contains every report section', () => {
  const report = buildReport(sampleStore(), admin, day);
  const csv = reportToCsv(report, new Date('2026-10-22T21:00:00Z'));
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'QueueSmart Report');
  assert.equal(lines[1], 'Date range,2026-10-22 to 2026-10-22');
  assert.equal(lines[2], 'Service,All services');
  assert.equal(lines[4], 'Generated,"10/22/2026, 4:00 PM"');
  for (const heading of ['Summary', 'Service activity', 'Daily usage', 'Student participation', 'Visit history']) {
    assert.ok(lines.includes(heading), heading);
  }
  assert.ok(lines.includes('3,2,11.3,1'));
  assert.ok(lines.includes('CTAP Pickup,Material pickup,5,0,open,2,0,2,1,7'));
  assert.ok(lines.includes('Maya Patel,mpatel@cougarnet.uh.edu,2,2,0,15,"10/22/2026, 1:00 PM"'));
  assert.ok(lines.some((line) => line.startsWith('Jordan Lee,,CTAP Pickup,') && line.endsWith(',,Left queue')));
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(reportFileName(report), 'queuesmart-report-2026-10-22-to-2026-10-22.csv');
});

test('csv export names the filtered service and leaves missing values blank', () => {
  const store = makeStore([{ ...served('legacy', 'student-1', 3), serviceStartedAt: 'not a date' }]);
  const csv = reportToCsv(buildReport(store, admin, { ...day, serviceId: 'ctap' }));
  assert.ok(csv.includes('\r\nService,CTAP Pickup\r\n'));
  assert.ok(csv.includes('\r\n1,1,,0\r\n'));
  assert.ok(csv.includes(',,Served\r\n'));
});

const testIdentity: IdentityResolver = (request) => {
  if (request.headers.authorization === 'Bearer test-admin') return admin;
  if (request.headers.authorization === 'Bearer test-student') return student;
  return null;
};

async function startApp(t: TestContext, store: Store) {
  const server = createApp(store, { resolveIdentity: testIdentity }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
}

test('csv export endpoint downloads a file for administrators only', async (t) => {
  const url = await startApp(t, sampleStore());
  const query = 'startDate=2026-10-22&endDate=2026-10-22';
  const response = await fetch(`${url}/admin/reports/export.csv?${query}`, { headers: { Authorization: 'Bearer test-admin' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="queuesmart-report-2026-10-22-to-2026-10-22.csv"');
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  const body = new TextDecoder().decode(bytes);
  assert.ok(body.startsWith('QueueSmart Report'));
  assert.ok(body.includes('Maya Patel'));

  const forbidden = await fetch(`${url}/admin/reports/export.csv?${query}`, { headers: { Authorization: 'Bearer test-student' } });
  assert.equal(forbidden.status, 403);
  assert.equal((await fetch(`${url}/admin/reports/export.csv?${query}`)).status, 401);
  const invalid = await fetch(`${url}/admin/reports/export.csv?startDate=2026-02-30`, { headers: { Authorization: 'Bearer test-admin' } });
  assert.equal(invalid.status, 400);
});

test('report endpoint returns the new sections', async (t) => {
  const url = await startApp(t, sampleStore());
  const response = await fetch(`${url}/admin/reports?startDate=2026-10-22&endDate=2026-10-22`, { headers: { Authorization: 'Bearer test-admin' } });
  const { data } = await response.json() as { data: { people: unknown[]; serviceActivity: unknown[] } };
  assert.equal(data.people.length, 2);
  assert.equal(data.serviceActivity.length, 2);
});
