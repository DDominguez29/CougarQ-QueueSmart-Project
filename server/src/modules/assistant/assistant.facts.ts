import type { Store } from '../../data/store.ts';
import type { Identity } from '../../shared/models.ts';
import { completionTime, queueWaitMinutes } from '../../shared/participation.ts';
import { storeDate } from '../reports/reports.validation.ts';
import { estimateForEntry, estimateForNewEntry } from '../wait-time/wait-time.service.ts';

export interface ServiceWait {
  id: string;
  name: string;
  open: boolean;
  waiting: number;
  estimatedWaitMinutes: number;
  minutesPerPerson: number;
}

export interface AssistantFacts {
  name: string | null;
  current: {
    serviceId: string;
    serviceName: string;
    stage: 'waiting' | 'almost-ready' | 'serving';
    position: number | null;
    peopleAhead: number;
    estimatedWaitMinutes: number;
  } | null;
  services: ServiceWait[];
  quickest: ServiceWait | null;
  pastVisits: number;
  servedToday: number;
  averageWaitToday: number | null;
  waitingTotal: number;
}

export function collectFacts(
  store: Store,
  actor: Identity,
  queueStatuses: Map<string, 'open' | 'closed'> = new Map(),
  now = new Date(),
): AssistantFacts {
  const entries = [...store.queueEntries.values()];
  const mine = entries.filter((entry) => entry.userId === actor.userId);
  const active = mine.find((entry) => entry.status === 'queued' || entry.status === 'serving');

  const services = [...store.services.values()]
    .map((service) => {
      const estimate = estimateForNewEntry(store, service.id);
      return {
        id: service.id,
        name: service.name,
        open: (queueStatuses.get(service.id) ?? 'open') === 'open',
        waiting: estimate.peopleAhead,
        estimatedWaitMinutes: estimate.estimatedWaitMinutes,
        minutesPerPerson: service.expectedDurationMinutes,
      };
    })
    .sort((first, second) => first.name.localeCompare(second.name));

  const quickest = services
    .filter((service) => service.open)
    .reduce<ServiceWait | null>((best, service) => (
      !best || service.estimatedWaitMinutes < best.estimatedWaitMinutes ? service : best
    ), null);

  let current: AssistantFacts['current'] = null;
  if (active) {
    const estimate = estimateForEntry(store, active.id);
    current = {
      serviceId: active.serviceId,
      serviceName: active.serviceName ?? store.services.get(active.serviceId)?.name ?? 'your service',
      stage: estimate.stage as 'waiting' | 'almost-ready' | 'serving',
      position: estimate.position,
      peopleAhead: estimate.peopleAhead,
      estimatedWaitMinutes: estimate.estimatedWaitMinutes,
    };
  }

  const today = storeDate(now);
  const servedToday = entries.filter((entry) => {
    const ended = entry.status === 'served' ? completionTime(entry) : null;
    return ended !== null && Number.isFinite(Date.parse(ended)) && storeDate(new Date(ended)) === today;
  });
  const waits = servedToday.flatMap((entry) => {
    const wait = queueWaitMinutes(entry);
    return wait === null ? [] : [wait];
  });

  return {
    name: active?.userName ?? mine.find((entry) => entry.userName)?.userName ?? null,
    current,
    services,
    quickest,
    pastVisits: mine.filter((entry) => entry.status === 'served' || entry.status === 'left').length,
    servedToday: servedToday.length,
    averageWaitToday: waits.length ? Math.round(waits.reduce((total, wait) => total + wait, 0) / waits.length) : null,
    waitingTotal: services.reduce((total, service) => total + service.waiting, 0),
  };
}
