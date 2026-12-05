# Administrator reports

`GET /api/admin/reports` requires a verified administrator identity. The normal app remains protected with `401` until the team's authentication resolver is connected.

## Filters and response

- `startDate`, `endDate`: YYYY-MM-DD calendar dates, inclusive, at most 31 days. Omitted dates default to the current America/Chicago day. Supported years: 2000-2100.
- `serviceId`: optional service filter, including services retained in historical records.
- `page`: optional positive integer, default 1. Visit details use 25 rows per page; out-of-range pages clamp to the final page. All summaries always cover the full filtered period, irrespective of pagination.
- Duplicate query values, unknown filters, invalid dates/IDs, and excessive ranges return `400`. Unknown services return `404`. Missing authentication returns `401`; non-admin identities return `403`.

Example: `/api/admin/reports?startDate=2026-10-21&endDate=2026-10-22&serviceId=ctap&page=1`.

The `{ data }` envelope contains `timeZone`, resolved dates/service filter, `summary`, `days`, available `services`, `serviceActivity`, `people`, paginated `visits`, `page`, `pageSize`, `totalVisits`, and `totalPages`. Empty days are included with zero counts and null average wait.

- `serviceActivity`: one row per service (or only the filtered service) with its description, minutes per person, priority, open/closed queue status, how many people are waiting or being served right now, and served/left counts and average wait for the selected dates.
- `people`: one row per student who finished or left a queue in the range, with name, email, visit counts, average wait, and last visit. Sorted by most visits.

## Export

`GET /api/admin/reports/export.csv` takes the same filters (page is ignored) and downloads every section as one CSV file: summary, service activity, daily usage, student participation, and the full visit history (not paged). The file is UTF-8 with a byte-order mark so Excel shows names correctly, and any cell starting with `=`, `+`, `-`, or `@` is prefixed with `'` so spreadsheets do not run it as a formula. Administrators only.

The Reports page has **Export CSV** and **Print / Save as PDF** buttons. Printing uses a print stylesheet that hides navigation and filters, so the browser's Save as PDF option produces a clean report.

## Metric definitions

- **Served visits:** completed participation records (`status: 'served'`) whose `completedAt` falls within the selected store dates. Legacy records can use `endedAt` as their completion timestamp. Repeat visits count separately.
- **Unique people served:** distinct user IDs among those completed visits. This is deduplicated over the whole selected period, not summed from daily unique counts.
- **Average queue wait:** average of `(serviceStartedAt - joinedAt) / 60000` for those completed visits with valid chronological timestamps. This excludes time receiving service. Zero-minute waits are valid. Round only for display; period averages are computed from individual visits, not averages of daily averages.
- **Timing coverage:** `measuredWaitVisits` and `missingWaitVisits` explain the average's denominator. Legacy visits lacking start times still count as served but are excluded from wait averages. If no valid waits exist, the average is null, displayed as an em dash.
- **Left visits:** finished `left` records, grouped by `endedAt`. They appear in visit history and their own count, but are excluded from served counts, unique served people, and average wait. Queued/in-service visits are excluded from finished reports.

Days use America/Chicago, including daylight-saving changes. A visit belongs to its completion day even if it joined on the previous day. Store timestamps in UTC; never use the browser timezone to decide report dates. Records with no valid completion/end timestamp cannot be assigned to a report day.

America/Chicago is Houston's IANA timezone identifier. The frontend labels it **Houston time (Central)** and uses it for queue, personal history, dashboard, and report timestamps, even if the viewer's browser is set to another timezone. UTC storage is unchanged.

## Frontend

Admin navigation includes **Reports**. The page has date/service filters, the two main metrics plus unique people, service activity, a daily summary, student participation, timing-coverage text, and paginated visit details. The dashboard uses the same backend report for today's figures. Student history remains at `/history` and includes only that user's finished visits.

## Tests and integration

`server/tests/reports.test.ts` covers metric definitions, missing/invalid timing, empty days, weighted averages, service filters, pagination, Chicago midnight, daylight-saving transitions, and validation. API permission/filter tests are in `routes.test.ts`. The new sections and CSV export are covered by `reports.export.test.ts`, and `final-features.integration.ts` checks them against PostgreSQL.

The queue module uses `queued -> serving -> served`. Start service records `serviceStartedAt`; completion records `completedAt` and `endedAt`. Production stores and retains visits in PostgreSQL, including canceled (`left`) visits, and reports load a fresh snapshot on each request. Backend restarts do not erase historical report data. The default report shows today; select an earlier date range to include older visits. Database-free tests use the memory-backed adapter.
