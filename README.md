# QueueSmart

QueueSmart is a web application designed to improve the CTAP course-material pickup process at the UH Campus Store/Bookstore. The project replaces a traditional physical waiting line with a virtual, service-specific queue so students can see wait information and bookstore staff can better manage peak demand.

## Software Design Group #35 - FA 26

### Members

- Theo Mukoro - ID#: 2160830
- Diego Dominguez - ID#: 2234739
- Diego Carreon - ID#: 2281143
- Denzel Maldonado - ID#: 2407616

## Problem Statement

During the beginning of each semester, CTAP course-material pickups create significant lines at the UH Campus Store/Bookstore. Our QueueSmart application aims to replace and improve the traditional physical waiting process with a virtual, service-specific queue that gives students real-time wait information while giving bookstore staff better tools to manage peak demand.

## Development Methodology

We are following an Agile methodology because the project is being built in stages across multiple assignments. This allows the team to make changes frequently, review progress after each step, fix problems quickly, and improve features as the project grows.

Agile also fits our team workflow because different parts of the system can be developed separately, then brought together, tested, and refined as a group.

## Technologies Used

- TypeScript: Adds type safety to the frontend and backend, helping us catch errors earlier and keep the code easier to understand as the project grows.
- React: Lets us organize the interface into reusable components, which makes the application easier to build, maintain, and expand.
- Node.js: Runs the backend and lets the team use JavaScript and TypeScript across the application.
- Express: Organizes the backend API routes for queue management, visit history, and reporting.
- PostgreSQL: Stores accounts, profiles, sessions, services, queues, notifications, and visit records used for history and reports.
- CSS: Gives us direct control over page layout, styling, and responsive design without adding extra styling framework complexity.
- Vite: Provides a fast development environment for running and building the React application.
- React Router: Handles navigation between pages such as login, dashboard, queue status, and admin tools.

## Current Project Features

- Login, registration, and sign-out buttons
- User dashboard for viewing queue information
- Join Queue page for selecting a bookstore service
- Queue Status page with position, wait time, and status information
- User history page for completed and abandoned queue visits
- In-app notifications for joining a queue, approaching the front of the line, starting service, completing a visit, and being removed by staff
- Admin dashboard with service and queue metrics
- Service management tools for bookstore staff
- Queue management tools for starting the next or any selected waiting visit, removing a waiting student, and completing service
- Admin reports with completed visits, unique people served, and average queue wait time, using Houston local dates

Authentication, service management, queue joining/leaving, administrator queue management, history, notifications, and reporting use the shared backend in `server/`. Sign in before using protected features. Accounts, profiles, sessions, services, queues, and queue visits persist in PostgreSQL. Completed and canceled visits are retained across backend restarts and provide the source for user history and administrator reports. There is no automatic history expiration or restart-time reset.

Notifications also persist in PostgreSQL. Joining a queue saves a confirmation, and the first two waiting students receive readiness alerts. Students receive an in-app alert when staff start service another when staff complete their visit, and one if staff remove them from a queue. Queue actions save their notification events in the same transaction as the visit change. Opening Notifications records viewed status, and dismissing an alert hides it while keeping a record of the event. Alerts and dismissals survive backend restarts.

## Why These Technologies Fit the Project

TypeScript, React, and CSS keep the interface organized and easy to maintain. Node.js and Express provide the API that applies queue rules, records visit outcomes, and calculates bookstore reports. Using TypeScript across both sides helps the team keep data structures consistent as features are developed and integrated.

## Getting Started

The project keeps frontend pages and backend modules together by purpose:

```text
src/
  api/                Frontend requests and login session handling
  components/         Components shared by user and admin pages
  hooks/              Shared data-loading hooks
  pages/
    auth/             Login and registration
    user/             Dashboard, join/leave, history, and notifications
    admin/            Services, queues, and reports
server/
  src/modules/        Backend feature modules, including notifications
  tests/              Backend tests
```

Use Node.js 22.18 or later. Run the following commands from the repository root.

Install the project dependencies:

```bash
npm install
```

Before starting the backend, create a local PostgreSQL database in pgAdmin (PostgreSQL 14+; tested with 18). Copy `.env.example` to `.env` only if you do not already have one. Configure your own connection values:

```dotenv
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/queuesmart
PORT=3001
```

Replace the username, password, port, and database name with your pgAdmin connection values. URL-encode special characters in the password or database name: `@` becomes `%40`, `#` becomes `%23`, and a space becomes `%20`. Keep `.env` out of Git. Existing environment variables take precedence over `.env`.

Initialize the database and start the backend API:

```bash
npm run db:check
npm run db:setup
# Optional demo accounts and sample services: npm run db:seed
npm run dev:server
```

`db:setup` initializes an empty database or leaves a complete existing schema unchanged. It does not upgrade or reset existing tables; a partial schema fails for inspection. Startup checks database connectivity but does not automatically apply the schema or seed data. Repeating `db:seed` preserves existing service edits and queue status.

For an existing database, run `npm run db:migrate` before using the new service alerts. The migration expands the supported alert types and preserves existing visits, notifications, and dismissals.

The optional seed provides `student@cougarnet.uh.edu` / `Cougar123` and `admin@uh.edu` / `Admin123` for local checks.

In a second terminal, start the frontend:

```bash
npm run dev
```

Open the frontend at the URL Vite prints in the terminal. The API runs at `http://127.0.0.1:3001`; check its health at `http://127.0.0.1:3001/api/health`. Vite forwards frontend requests beginning with `/api` to the backend.

Run the shared backend tests:

```bash
npm test
```

View backend test coverage:

```bash
npm run test:coverage
```

For PostgreSQL integration tests, create a separate disposable database, such as `queuesmart_test`, in pgAdmin and add this connection to your existing `.env`:

```dotenv
TEST_DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/queuesmart_test
```

Run integration tests alone, or combine them with the unit/API tests and coverage:

```bash
npm run test:db
npm run test:coverage:db
```

Integration tests require the explicit test connection and create and remove isolated schemas. The test account needs permission to create schemas. Tables do not need to be installed in the test database beforehand. The tests do not default to the application database.

Submission references in `docs/` are the [schema and design](docs/database-schema.md), [coverage summary](docs/coverage.md), and [captured coverage report](docs/coverage-output.txt). The executable table-creation SQL is in [schema.sql](server/src/data/schema.sql).

Check the code with ESLint:

```bash
npm run lint
```

Check frontend and backend types and build the frontend:

```bash
npm run build
```

See the [backend guide](server/README.md) for the API structure, module integration, data contracts, and testing details.

## Team Workflow

The team should use feature branches and pull requests so work can be reviewed before it is merged into the main branch. More detailed setup and Git instructions are available in the [team guide](TEAM_GUIDE.md).
