import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { createApp } from '../src/app.ts';
import type { Store } from '../src/data/store.ts';
import type { IdentityResolver } from '../src/middleware/identity.ts';
import { askModel, type AiConfig } from '../src/modules/assistant/assistant.ai.ts';
import { collectFacts, type AssistantFacts } from '../src/modules/assistant/assistant.facts.ts';
import { answerWithRules, detectIntent } from '../src/modules/assistant/assistant.rules.ts';
import { answerQuestion, readAiConfig, validateQuestion } from '../src/modules/assistant/assistant.service.ts';
import type { QueueEntry } from '../src/shared/models.ts';
import { admin, student, makeEntry, makeStore, expectApiError } from './fixtures.ts';

const now = new Date('2026-10-22T20:00:00.000Z');

function queued(id: string, userId: string, minute: number, serviceId = 'ctap'): QueueEntry {
  return makeEntry({ id, userId, serviceId, joinedAt: `2026-10-22T19:${String(minute).padStart(2, '0')}:00.000Z` });
}

function servedToday(id: string, wait: number): QueueEntry {
  return makeEntry({
    id, userId: `done-${id}`, status: 'served',
    joinedAt: new Date(Date.parse('2026-10-22T18:00:00Z') - wait * 60_000).toISOString(),
    serviceStartedAt: '2026-10-22T18:00:00.000Z', completedAt: '2026-10-22T18:05:00.000Z', endedAt: '2026-10-22T18:05:00.000Z',
  });
}

// CTAP Pickup takes 5 minutes per person, Bookstore Support takes 10.
function lineStore(position: number) {
  const entries: QueueEntry[] = [];
  for (let index = 0; index < position - 1; index += 1) entries.push(queued(`ahead-${index}`, `other-${index}`, index));
  entries.push({ ...queued('mine', student.userId, 30), userName: 'Denzel Maldonado' });
  return makeStore(entries);
}

test('facts describe the student position, wait, and every service line', () => {
  const facts = collectFacts(lineStore(4), student, new Map(), now);
  assert.deepEqual(facts.current, {
    serviceId: 'ctap', serviceName: 'CTAP Pickup', stage: 'waiting', position: 4, peopleAhead: 3, estimatedWaitMinutes: 15,
  });
  assert.equal(facts.name, 'Denzel Maldonado');
  assert.deepEqual(facts.services.map((service) => [service.name, service.waiting, service.estimatedWaitMinutes]), [
    ['Bookstore Support', 0, 0],
    ['CTAP Pickup', 4, 20],
  ]);
  assert.equal(facts.quickest?.id, 'support');
  assert.equal(facts.waitingTotal, 4);
});

test('closed services are never suggested as the quickest line', () => {
  const facts = collectFacts(lineStore(2), student, new Map([['support', 'closed' as const]]), now);
  assert.equal(facts.services.find((service) => service.id === 'support')?.open, false);
  assert.equal(facts.quickest?.id, 'ctap');
  assert.equal(collectFacts(lineStore(1), student, new Map([['support', 'closed' as const], ['ctap', 'closed' as const]]), now).quickest, null);
});

test('facts count past visits and today\'s served visits with their average wait', () => {
  const store = makeStore([
    servedToday('a', 10), servedToday('b', 20),
    makeEntry({ id: 'mine-old', status: 'left', endedAt: '2026-10-20T15:00:00Z' }),
    makeEntry({ id: 'mine-served', status: 'served', joinedAt: '2026-10-21T15:00:00Z', serviceStartedAt: '2026-10-21T15:05:00Z', completedAt: '2026-10-21T15:10:00Z', endedAt: '2026-10-21T15:10:00Z' }),
  ]);
  const facts = collectFacts(store, student, new Map(), now);
  assert.equal(facts.pastVisits, 2);
  assert.equal(facts.servedToday, 2);
  assert.equal(facts.averageWaitToday, 15);
  assert.equal(facts.current, null);
  assert.equal(collectFacts(makeStore(), student, new Map(), now).averageWaitToday, null);
});

test('a student being served has no wait', () => {
  const store = makeStore([makeEntry({ id: 'mine', status: 'serving', serviceStartedAt: '2026-10-22T19:50:00Z' })]);
  const facts = collectFacts(store, student, new Map(), now);
  assert.equal(facts.current?.stage, 'serving');
  assert.equal(answerWithRules('how many people are ahead of me?', facts), 'You\'re being served at CTAP Pickup right now.');
  assert.equal(answerWithRules('how long is my wait', facts), 'You\'re being served at CTAP Pickup right now, so there\'s no wait.');
  assert.match(answerWithRules('which line is shortest?', facts), /^Bookstore Support has the shortest wait/);
});

test('questions are matched to the right topic', () => {
  const cases: [string, ReturnType<typeof detectIntent>][] = [
    ['Hi there', 'help'],
    ['What can you do?', 'help'],
    ['Which line is the shortest?', 'alternative'],
    ['Is there a faster service?', 'alternative'],
    ['How many people are ahead of me?', 'position'],
    ['Where am I in line', 'position'],
    ['How long will I wait?', 'wait'],
    ['When is my turn', 'wait'],
    ['How do I leave the queue?', 'leave'],
    ['How do I join?', 'join'],
    ['Show my past visits', 'history'],
    ['Is it busy today?', 'busy'],
    ['Which services are open?', 'services'],
    ['What is the weather', 'unknown'],
  ];
  for (const [message, intent] of cases) assert.equal(detectIntent(message), intent, message);
});

test('position and wait answers use the live line', () => {
  const facts = collectFacts(lineStore(4), student, new Map(), now);
  assert.equal(answerWithRules('how many people are in front of me', facts), 'You\'re #4 in line for CTAP Pickup, with 3 people ahead of you.');
  assert.equal(answerWithRules('how long do I have to wait?', facts), 'Your estimated wait for CTAP Pickup is about 15 minutes (3 people ahead of you).');

  const close = collectFacts(lineStore(2), student, new Map(), now);
  assert.equal(answerWithRules('how long?', close), 'Your estimated wait for CTAP Pickup is about 5 minutes (1 person ahead of you). You\'re almost up, so stay close to the counter.');

  const first = collectFacts(lineStore(1), student, new Map(), now);
  assert.equal(answerWithRules('where am i in line', first), 'You\'re first in line for CTAP Pickup. You\'ll be called next.');
  assert.equal(answerWithRules('how long is my wait', first), 'Your estimated wait for CTAP Pickup is no wait (0 people ahead of you). You\'re almost up, so stay close to the counter.');
});

test('students who are not in line get a suggestion instead', () => {
  const store = makeStore([queued('a', 'x', 1), queued('b', 'y', 2, 'support')]);
  const facts = collectFacts(store, student, new Map(), now);
  const suggestion = 'CTAP Pickup has the shortest wait right now: about 5 minutes with 1 person waiting.';
  assert.equal(answerWithRules('how many people ahead of me', facts), `You're not in a queue right now. ${suggestion}`);
  assert.equal(answerWithRules('how long is the wait', facts), `You're not in a queue right now. ${suggestion}`);
  assert.equal(answerWithRules('recommend a line', facts), suggestion);
  assert.equal(answerWithRules('how do I join', facts), `Open Join Queue and pick a service. ${suggestion}`);
  assert.equal(answerWithRules('can I leave', facts), 'You\'re not in a queue right now, so there\'s nothing to leave.');
});

test('alternative suggestions compare against the student\'s current line', () => {
  const longLine = collectFacts(lineStore(4), student, new Map(), now);
  assert.equal(
    answerWithRules('is there a shorter line?', longLine),
    'Bookstore Support is shorter right now (no wait vs. about 15 minutes for CTAP Pickup). Only switch if it covers what you need, since leaving gives up your current spot.',
  );
  const quickestAlready = collectFacts(lineStore(1), student, new Map(), now);
  assert.equal(answerWithRules('is there a faster line', quickestAlready), 'You\'re already in the quickest option. Your wait for CTAP Pickup is no wait.');
  const allClosed = collectFacts(makeStore(), student, new Map([['ctap', 'closed' as const], ['support', 'closed' as const]]), now);
  assert.equal(answerWithRules('which line is fastest', allClosed), 'No queues are open right now.');
});

test('service, leave, join, history, busy, and help answers', () => {
  const statuses = new Map([['support', 'closed' as const]]);
  const facts = collectFacts(lineStore(2), student, statuses, now);
  assert.equal(answerWithRules('which services are open?', facts), 'Open now: CTAP Pickup (2 people waiting, about 10 minutes). Closed: Bookstore Support.');
  assert.equal(answerWithRules('how do I leave', facts), 'To leave CTAP Pickup, open Queue Status and select Leave Queue. You\'ll lose your spot if you rejoin later.');
  assert.equal(answerWithRules('can I join another line', facts), 'You\'re already in line for CTAP Pickup. You can only be in one queue at a time.');
  assert.equal(answerWithRules('show my history', facts), 'You don\'t have any finished visits yet. They\'ll show up on the History page after your first visit.');
  assert.equal(answerWithRules('hello', facts), 'Hi Denzel! I can tell you your place in line, your estimated wait, which line is shortest right now, which services are open, and how to join or leave a queue.');
  assert.match(answerWithRules('what is the weather', facts), /^I'm not sure about that one\. I can tell you/);

  const closedAll = collectFacts(makeStore(), student, new Map([['ctap', 'closed' as const], ['support', 'closed' as const]]), now);
  assert.equal(answerWithRules('which services are open', closedAll), 'No queues are open right now.');
  assert.equal(answerWithRules('help', closedAll), 'Hi! I can tell you your place in line, your estimated wait, which line is shortest right now, which services are open, and how to join or leave a queue.');

  const busy = collectFacts(makeStore([servedToday('a', 10), queued('w', 'x', 1)]), student, new Map(), now);
  assert.equal(answerWithRules('is it busy', busy), '1 student has been served today, with an average wait of about 10 minutes. Right now 1 person is waiting across all lines.');
  const quiet = collectFacts(makeStore(), student, new Map(), now);
  assert.equal(answerWithRules('is it busy', quiet), '0 students have been served today. Right now 0 people are waiting across all lines.');

  const veteran: AssistantFacts = { ...quiet, pastVisits: 1 };
  assert.equal(answerWithRules('my previous visits', veteran), 'You\'ve finished 1 visit so far. The History page lists each one.');
  assert.equal(answerWithRules('my previous visits', { ...quiet, pastVisits: 3 }), 'You\'ve finished 3 visits so far. The History page lists each one.');
});

function fakeOpenAi(reply: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ choices: [{ message: { content: reply } }] }), { status });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}

test('the AI request sends live facts and returns the model reply', async () => {
  const facts = collectFacts(lineStore(4), student, new Map(), now);
  const { calls, fetcher } = fakeOpenAi('  You are 4th in line, about 15 minutes.  ');
  const reply = await askModel({ apiKey: 'sk-test', model: 'test-model', fetch: fetcher }, 'where am i?', facts, 'system answer');
  assert.equal(reply, 'You are 4th in line, about 15 minutes.');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, 'Bearer sk-test');
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.model, 'test-model');
  assert.match(body.messages[0].content, /Use only the queue facts provided/);
  assert.match(body.messages[1].content, /"position":4/);
  assert.match(body.messages[1].content, /Answer from the queue system: system answer/);
  assert.match(body.messages[1].content, /Student question: where am i\?$/);
});

test('the AI request rejects errors and empty replies', async () => {
  const facts = collectFacts(lineStore(1), student, new Map(), now);
  await assert.rejects(askModel({ apiKey: 'k', model: 'm', fetch: fakeOpenAi('hi', 429).fetcher }, 'q', facts, 'a'), /status 429/);
  await assert.rejects(askModel({ apiKey: 'k', model: 'm', fetch: fakeOpenAi('   ').fetcher }, 'q', facts, 'a'), /empty reply/);
  await assert.rejects(askModel({ apiKey: 'k', model: 'm', fetch: fakeOpenAi(null).fetcher }, 'q', facts, 'a'), /empty reply/);
  const long = await askModel({ apiKey: 'k', model: 'm', fetch: fakeOpenAi('x'.repeat(900)).fetcher }, 'q', facts, 'a');
  assert.equal(long.length, 600);
});

test('answers fall back to queue data when AI is off or fails', async () => {
  const store = lineStore(2);
  const expected = 'You\'re #2 in line for CTAP Pickup, with 1 person ahead of you.';
  assert.deepEqual(await answerQuestion(store, student, 'how many people ahead of me', null, new Map(), now), { reply: expected, source: 'queue-data' });

  const working: AiConfig = { apiKey: 'k', model: 'm', fetch: fakeOpenAi('One person is ahead of you.').fetcher };
  assert.deepEqual(await answerQuestion(store, student, 'how many people ahead of me', working, new Map(), now), { reply: 'One person is ahead of you.', source: 'ai' });

  const failing: AiConfig = { apiKey: 'k', model: 'm', fetch: (async () => { throw new Error('network down'); }) as unknown as typeof fetch };
  assert.deepEqual(await answerQuestion(store, student, 'how many people ahead of me', failing, new Map(), now), { reply: expected, source: 'queue-data' });
});

test('questions are validated before anything else runs', () => {
  assert.equal(validateQuestion({ message: '  how long?  ' }), 'how long?');
  expectApiError(() => validateQuestion(null), 400, 'VALIDATION_ERROR');
  expectApiError(() => validateQuestion(['how long']), 400, 'VALIDATION_ERROR');
  expectApiError(() => validateQuestion({}), 400, 'VALIDATION_ERROR');
  expectApiError(() => validateQuestion({ message: 42 }), 400, 'VALIDATION_ERROR');
  expectApiError(() => validateQuestion({ message: '   ' }), 400, 'VALIDATION_ERROR');
  expectApiError(() => validateQuestion({ message: 'x'.repeat(301) }), 400, 'VALIDATION_ERROR');
  assert.equal(validateQuestion({ message: 'x'.repeat(300) }).length, 300);
});

test('the OpenAI key is optional', () => {
  assert.equal(readAiConfig({}), null);
  assert.equal(readAiConfig({ OPENAI_API_KEY: '   ' }), null);
  assert.deepEqual(readAiConfig({ OPENAI_API_KEY: ' sk-1 ' }), { apiKey: 'sk-1', model: 'gpt-4o-mini' });
  assert.deepEqual(readAiConfig({ OPENAI_API_KEY: 'sk-1', OPENAI_MODEL: 'gpt-test' }), { apiKey: 'sk-1', model: 'gpt-test' });
});

const testIdentity: IdentityResolver = (request) => {
  if (request.headers.authorization === 'Bearer test-admin') return admin;
  if (request.headers.authorization === 'Bearer test-student') return student;
  return null;
};

async function startApp(t: TestContext, store: Store, ai: AiConfig | null = null) {
  const server = createApp(store, { resolveIdentity: testIdentity, ai }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/assistant`;
}

async function ask(url: string, body: unknown, token = 'test-student') {
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() as { data: { reply: string; source: string } } };
}

test('assistant endpoint answers signed-in users from live data', async (t) => {
  const url = await startApp(t, lineStore(3));
  const answer = await ask(url, { message: 'How many people are ahead of me?' });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body.data, { reply: 'You\'re #3 in line for CTAP Pickup, with 2 people ahead of you.', source: 'queue-data' });

  const adminAnswer = await ask(url, { message: 'is it busy today' }, 'test-admin');
  assert.equal(adminAnswer.status, 200);
  assert.match(adminAnswer.body.data.reply, /3 people are waiting/);

  assert.equal((await ask(url, { message: '' })).status, 400);
  const anonymous = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"message":"hi"}' });
  assert.equal(anonymous.status, 401);
});

test('assistant endpoint uses the AI reply when a key is configured', async (t) => {
  const url = await startApp(t, lineStore(2), { apiKey: 'k', model: 'm', fetch: fakeOpenAi('You are next after one person.').fetcher });
  const answer = await ask(url, { message: 'where am I?' });
  assert.deepEqual(answer.body.data, { reply: 'You are next after one person.', source: 'ai' });
});
