import { completionTime } from '../../shared/participation.ts';
import type { FullReport } from './reports.service.ts';

type Cell = string | number | null | undefined;

// Spreadsheet apps run cells that start with these characters as formulas.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'number' ? String(value) : value;
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function row(cells: Cell[]) {
  return cells.map(csvCell).join(',');
}

function minutes(value: number | null) {
  return value === null ? null : Math.round(value * 10) / 10;
}

function localTime(value: string | null | undefined, timeZone: string) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit',
  }).format(date);
}

export function reportFileName(report: Pick<FullReport, 'startDate' | 'endDate'>) {
  return `queuesmart-report-${report.startDate}-to-${report.endDate}.csv`;
}

export function reportToCsv(report: FullReport, generatedAt = new Date()): string {
  const serviceLabel = report.serviceId === null
    ? 'All services'
    : report.services.find((service) => service.id === report.serviceId)?.name ?? report.serviceId;
  const lines = [
    row(['QueueSmart Report']),
    row(['Date range', `${report.startDate} to ${report.endDate}`]),
    row(['Service', serviceLabel]),
    row(['Time zone', report.timeZone]),
    row(['Generated', localTime(generatedAt.toISOString(), report.timeZone)]),
    '',
    row(['Summary']),
    row(['Served visits', 'Unique people served', 'Average queue wait (min)', 'Left queue']),
    row([report.summary.servedVisits, report.summary.uniquePeopleServed, minutes(report.summary.averageWaitMinutes), report.summary.leftVisits]),
    '',
    row(['Service activity']),
    row(['Service', 'Description', 'Expected minutes per person', 'Priority', 'Queue status', 'Waiting now', 'Being served now', 'Served visits', 'Left queue', 'Average queue wait (min)']),
    ...report.serviceActivity.map((service) => row([
      service.name, service.description, service.expectedDurationMinutes, service.priority, service.queueStatus,
      service.waitingNow, service.servingNow, service.servedVisits, service.leftVisits, minutes(service.averageWaitMinutes),
    ])),
    '',
    row(['Daily usage']),
    row(['Date', 'Served visits', 'Average queue wait (min)', 'Left queue']),
    ...report.days.map((day) => row([day.date, day.servedVisits, minutes(day.averageWaitMinutes), day.leftVisits])),
    '',
    row(['Student participation']),
    row(['Student', 'Email', 'Visits', 'Served', 'Left queue', 'Average queue wait (min)', 'Last visit']),
    ...report.people.map((person) => row([
      person.userName ?? person.userId, person.userEmail, person.visits, person.servedVisits, person.leftVisits,
      minutes(person.averageWaitMinutes), localTime(person.lastVisitAt, report.timeZone),
    ])),
    '',
    row(['Visit history']),
    row(['Student', 'Email', 'Service', 'Joined', 'Service started', 'Finished', 'Queue wait (min)', 'Outcome']),
    ...report.visits.map((visit) => row([
      visit.userName ?? visit.userId, visit.userEmail, visit.serviceName,
      localTime(visit.joinedAt, report.timeZone), localTime(visit.serviceStartedAt, report.timeZone),
      localTime(completionTime(visit), report.timeZone), minutes(visit.waitMinutes),
      visit.status === 'served' ? 'Served' : 'Left queue',
    ])),
  ];
  return `${lines.join('\r\n')}\r\n`;
}
