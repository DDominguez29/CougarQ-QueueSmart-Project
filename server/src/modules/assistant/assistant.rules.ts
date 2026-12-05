import type { AssistantFacts, ServiceWait } from './assistant.facts.ts';

export type Intent =
  | 'help' | 'alternative' | 'position' | 'wait' | 'leave' | 'join' | 'history' | 'busy' | 'services' | 'unknown';

const INTENTS: [Intent, RegExp][] = [
  ['help', /^(hi|hello|hey|help)\b|what can you|how do you work/],
  ['join', /join|get in line|line up|sign up/],
  ['alternative', /short|quick|fast|least|less busy|alternative|other (line|service|queue)|recommend|best line|switch/],
  ['position', /ahead|in front|position|place in line|where am i|my spot|how many people|before me|what number/],
  ['wait', /how long|wait|when will|minutes|my turn/],
  ['leave', /leave|cancel|quit|get out of/],
  ['history', /history|past visit|previous|last time|visits/],
  ['busy', /busy|crowded|served today|average/],
  ['services', /open|closed|services|available|which lines|what lines|queues/],
];

export function detectIntent(message: string): Intent {
  const text = message.toLowerCase();
  return INTENTS.find(([, pattern]) => pattern.test(text))?.[0] ?? 'unknown';
}

function minutes(value: number) {
  if (value <= 0) return 'no wait';
  return value === 1 ? 'about 1 minute' : `about ${value} minutes`;
}

function waitFor(serviceName: string, value: number) {
  return value <= 0 ? `There's no wait for ${serviceName}` : `Your estimated wait for ${serviceName} is ${minutes(value)}`;
}

function people(count: number) {
  return count === 1 ? '1 person' : `${count} people`;
}

function quickestLine(quickest: ServiceWait | null) {
  if (!quickest) return 'No queues are open right now.';
  if (quickest.estimatedWaitMinutes <= 0) return `${quickest.name} has no wait right now.`;
  return `${quickest.name} has the shortest wait right now: ${minutes(quickest.estimatedWaitMinutes)} with ${people(quickest.waiting)} waiting.`;
}

const HELP = 'I can tell you your place in line, your estimated wait, which line is shortest right now, which services are open, and how to join or leave a queue.';

export function answerWithRules(message: string, facts: AssistantFacts): string {
  const { current, quickest } = facts;
  switch (detectIntent(message)) {
    case 'position':
      if (!current) return `You're not in a queue right now. ${quickestLine(quickest)}`;
      if (current.stage === 'serving') return `You're being served at ${current.serviceName} right now.`;
      return current.peopleAhead === 0
        ? `You're first in line for ${current.serviceName}. You'll be called next.`
        : `You're #${current.position} in line for ${current.serviceName}, with ${people(current.peopleAhead)} ahead of you.`;

    case 'wait':
      if (!current) return `You're not in a queue right now. ${quickestLine(quickest)}`;
      if (current.stage === 'serving') return `You're being served at ${current.serviceName} right now, so there's no wait.`;
      return `${waitFor(current.serviceName, current.estimatedWaitMinutes)} (${people(current.peopleAhead)} ahead of you).`
        + (current.stage === 'almost-ready' ? ' You\'re almost up, so stay close to the counter.' : '');

    case 'alternative': {
      if (!current || current.stage === 'serving') return quickestLine(quickest);
      if (!quickest || quickest.id === current.serviceId || quickest.estimatedWaitMinutes >= current.estimatedWaitMinutes) {
        return `You're already in the quickest option. ${waitFor(current.serviceName, current.estimatedWaitMinutes)}.`;
      }
      return `${quickest.name} is shorter right now (${minutes(quickest.estimatedWaitMinutes)} vs. ${minutes(current.estimatedWaitMinutes)} for ${current.serviceName}). `
        + `Only switch if it covers what you need, since leaving gives up your current spot.`;
    }

    case 'services': {
      const open = facts.services.filter((service) => service.open);
      const closed = facts.services.filter((service) => !service.open);
      if (open.length === 0) return 'No queues are open right now.';
      const list = open.map((service) => `${service.name} (${people(service.waiting)} waiting, ${minutes(service.estimatedWaitMinutes)})`).join('; ');
      return `Open now: ${list}.` + (closed.length ? ` Closed: ${closed.map((service) => service.name).join(', ')}.` : '');
    }

    case 'leave':
      if (!current) return 'You\'re not in a queue right now, so there\'s nothing to leave.';
      return `To leave ${current.serviceName}, open Queue Status and select Leave Queue. You'll lose your spot if you rejoin later.`;

    case 'join':
      if (current) return `You're already in line for ${current.serviceName}. You can only be in one queue at a time.`;
      return `Open Join Queue and pick a service. ${quickestLine(quickest)}`;

    case 'history':
      return facts.pastVisits === 0
        ? 'You don\'t have any finished visits yet. They\'ll show up on the History page after your first visit.'
        : `You've finished ${facts.pastVisits === 1 ? '1 visit' : `${facts.pastVisits} visits`} so far. The History page lists each one.`;

    case 'busy':
      return `${facts.servedToday === 1 ? '1 student has' : `${facts.servedToday} students have`} been served today`
        + (facts.averageWaitToday === null ? '' : `, with an average wait of ${minutes(facts.averageWaitToday)}`)
        + `. Right now ${people(facts.waitingTotal)} ${facts.waitingTotal === 1 ? 'is' : 'are'} waiting across all lines.`;

    case 'help':
      return `Hi${facts.name ? ` ${facts.name.split(' ')[0]}` : ''}! ${HELP}`;

    default:
      return `I'm not sure about that one. ${HELP}`;
  }
}
