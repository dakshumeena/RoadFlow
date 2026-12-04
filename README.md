# RoadFlow

RoadFlow implements **Assignment 4 - RFI workflow with layer-wise progress monitoring** from the Full Stack Developer Case Study Assignment. Contractors request inspections for road stretches, engineers record decisions, and managers track progress calculated from approved chainage.

The construction sequence is **Embankment -> Subgrade -> GSB -> WMM -> DBM -> BC**. Chainage identifies a position along the road. For example, `12+500` means 12,500 metres.

## Run with Docker

Install Docker Desktop with the Linux container engine and Docker Compose. Run these commands from the repository directory containing `compose.yaml`.

### First-time setup

Copy the environment template.

```powershell
Copy-Item .env.example .env
```

On macOS or Linux, use `cp .env.example .env`. Fill in the empty values in the root `.env`.

| Variable | Purpose |
|---|---|
| `DB_PASSWORD` | Password for the application database user |
| `MYSQL_ROOT_PASSWORD` | MySQL root password |
| `JWT_SECRET` | Secret used to sign authentication tokens |
| `ADMIN_PASSWORD` | Initial administrator password |
| `ADMIN_EMAIL`, `ADMIN_NAME` | Initial administrator identity |
| `JWT_EXPIRES_IN` | Token lifetime, default `1d` |
| `ROADFLOW_PORT` | Browser port, default `8080` |

Use your own credentials. Environment files are ignored by Git.

Start the services and seed the administrator.

```sh
docker compose up --build -d --wait
docker compose exec api node src/seeders/admin.seeder.js
```

Open **http://localhost:8080** and sign in using `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The seeder skips an existing account with the same email. Changing those environment values does not reset an existing password.

For subsequent starts, run `docker compose up -d --wait`.

### Create demonstration data

Sign in as Admin and use the application to:

1. Create a package, for example `PKG-1`, from `0` to `20000` metres, with start and end dates.
2. Create the six layers in construction order, with increasing sequence values.
3. Configure curing hours. Variant A examples are GSB at 24 hours and DBM at 72 hours.
4. Create Contractor, Engineer, and Manager users, then assign them to the package.
5. Sign in as the Contractor to create RFIs. Use the Engineer account to schedule, inspect, and decide them.
6. Use the Manager account to enter or upload monthly plans.

Creating project data through the application uses the API and records the corresponding audit events.

**Fresh-checkout limitation:** Compose currently starts the services and creates tables, while the admin seed is a separate command. A complete automatic sample-data seed is still required to meet the assignment's one-command start with sample data. Data previously imported into a local Docker volume is specific to that machine.

### Container operation

```sh
docker compose ps
docker compose logs -f api
docker compose down
```

The named `mysql-data` volume preserves records across ordinary container restarts. Docker MySQL has its own data store. Copying data from standalone MySQL requires an explicit import.

Nginx serves the frontend and proxies `/api/` to the API container. Only the web port is published to the host.

## Run without Docker

Use Node.js 22 and a running MySQL server. Create a database and an application user with permission to create and update its tables.

Create `backend/.env` with these settings, replacing the example values.

```dotenv
PORT=5000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=roadflow
DB_USER=your_database_user
DB_PASSWORD=your_database_password
JWT_SECRET=your_random_secret
JWT_EXPIRES_IN=1d
ADMIN_NAME=RoadFlow Admin
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=your_admin_password
```

In one terminal:

```sh
cd backend
npm ci
npm run dev
```

After the server creates the tables, run `node src/seeders/admin.seeder.js` from `backend` in another terminal.

Start the frontend in a separate terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open the Vite address printed in the terminal, normally http://localhost:5173. The API defaults to http://localhost:5000/api. Set `VITE_API_URL` in `frontend/.env` if using a different API address.

## Architecture

RoadFlow has three running containers. The React application runs in the user's browser. Nginx delivers its files and forwards API requests to Express. Express checks permissions and construction rules, then reads or writes MySQL.

### From a user action to stored data

Read the diagram from top to bottom. The boxes inside the API are modules within the same Node.js application.

```mermaid
flowchart TB
    People["Contractor / Engineer / Manager / Admin"]
    Browser["React application in the browser<br/>Forms, stretch map, reports and audit history"]

    subgraph Docker["Docker Compose"]
        Web["web container - Nginx<br/>Serves the frontend and proxies /api requests"]

        subgraph API["api container - Express / Node.js"]
            Access["Authentication and route permissions<br/>Verify JWT, active account and allowed role"]
            Controller["Controllers<br/>Validate input, package access, ownership and RFI state"]
            Rules["Business services<br/>Chainage, curing, revisions and progress calculations"]
            Storage["Sequelize models and transactions<br/>Read records, lock workflow rows and save audit events"]
            Access --> Controller
            Controller --> Rules
            Rules --> Storage
        end

        DB[("db container - MySQL 8.4<br/>Users, packages, RFIs, decisions, plans and audit")]
        Volume[("mysql-data volume<br/>Keeps database files across container restarts")]

        Web -->|"API requests to api:5000"| Access
        Storage -->|"SQL queries and transactions"| DB
        DB --- Volume
    end

    People -->|"Use the application"| Browser
    Browser -->|"HTTP to localhost:8080"| Web

    classDef interface fill:#fef3c7,stroke:#a16207,color:#292524
    classDef service fill:#eff6ff,stroke:#2563eb,color:#172554
    classDef database fill:#ecfdf5,stroke:#15803d,color:#14532d
    class Browser,Web interface
    class Access,Controller,Rules,Storage service
    class DB,Volume database
```

Responses travel back through Express and Nginx to the browser. The UI then displays the result or the server's validation message. In Docker, the frontend uses the same-origin `/api` path. MySQL and Express are reached through the Compose network.

### What each part owns

| Part | Responsibility | Main source |
|---|---|---|
| React frontend | Collect user input, show role-specific actions, render progress and export the stretch map as PNG | [Pages](frontend/src/pages), [API client](frontend/src/api/axios.js) |
| Nginx | Serve the production frontend, support direct page URLs, and forward API traffic | [Nginx configuration](frontend/nginx.conf) |
| Express routes and middleware | Match endpoints, authenticate JWTs, load the current active user, and restrict roles | [App entry](backend/src/app.js), [middleware](backend/src/middleware) |
| Controllers | Coordinate requests and enforce input, membership, ownership, and state checks | [RFI controller](backend/src/controllers/rfi.controller.js) |
| Business services | Calculate interval coverage, enforce curing, create revisions, and derive progress from approvals | [Services](backend/src/services) |
| Sequelize and MySQL | Persist relationships and execute transactional updates with row locks | [Models](backend/src/models/index.js), [workflow transactions](backend/src/services/rfi.service.js) |

### Example - submitting an RFI

1. A contractor opens a draft and selects **Submit RFI**.
2. The frontend sends `POST /api/rfis/:id/submit` with the login token.
3. Authentication checks the token and active account. The route requires the Contractor role.
4. The controller opens a transaction, locks the package and RFI, and checks package membership, ownership, and Draft status.
5. Services check chainage boundaries, minimum length, overlaps, pending revisions, lower-layer approval coverage, and curing time.
6. On success, the server saves the Submitted state and audit entry in the transaction. On failure, the transaction rolls back and the response explains the problem.
7. The frontend refreshes the RFI and shows its current state.

For example, a request covering 10+000 to 11+000 fails if the lower layer has an approval gap from 10+500 to 10+700. That missing range comes from the server's interval calculations.

### How progress reaches the dashboard

```mermaid
flowchart LR
    Decisions["Approval decisions<br/>Approved / rejected ranges"]
    Revocations["Revocation records"]
    Calculate["Progress service<br/>Select valid approvals<br/>Merge overlaps and sum length"]
    Plans["Monthly plans"]
    Report["Report calculations<br/>Actual vs planned progress"]
    UI["React dashboard<br/>Metrics, map and charts"]
    PDF["PDFKit<br/>Weekly PDF download"]

    Decisions --> Calculate
    Revocations -->|"Exclude revoked coverage"| Calculate
    Calculate --> Report
    Plans --> Report
    Report -->|"JSON through the API"| UI
    Report --> PDF
```

Approvals are the source of actual progress. Monthly plans provide the target lengths. Historical reports also consider approval and revocation timestamps for the selected date.

### Why this stack

React supports the interactive stretch map and forms. Express keeps API logic and the frontend in JavaScript. MySQL provides relational constraints and transactions for competing engineer actions, while Sequelize centralizes relationships and database access. Docker Compose supplies a consistent runtime for reviewers.

Supporting libraries include React Router and Redux Toolkit for navigation and session state, Axios for requests, Tailwind CSS for styling, Recharts for charts, bcrypt for password hashing, and JWT for authentication.

### Source layout

| Directory | Contents |
|---|---|
| `frontend/src/pages` | Overview, RFIs, packages, plans, users, layers, and audit screens |
| `frontend/src/components` | Shared forms, status badges, tables, and dialogs |
| `frontend/src/api` | Axios client and endpoint definitions |
| `backend/src/routes` | HTTP routes and role restrictions |
| `backend/src/controllers` | Request validation and workflow operations |
| `backend/src/services` | Chainage rules, revisions, progress, and audit logic |
| `backend/src/models` | Sequelize schema and associations |
| `backend/tests` | Rule tests and fixture-dependent integration scripts |

## Data model

Lengths and chainage are stored as integer metres. Reports convert lengths to kilometres where appropriate.

| Table | Main fields and relationships |
|---|---|
| `users` | Name, unique email, password hash, role, and active flag |
| `packages` | Package name/code, chainage boundaries, and project dates |
| `package_members` | Links users to the packages they can work on |
| `layers` | Layer name and construction sequence |
| `layer_curing_times` | Curing hours for a layer |
| `rfis` | Package, layer, contractor, assigned engineer, range, status, revision number, parent RFI, and workflow timestamps |
| `approvals` | Approved or rejected subranges belonging to an RFI, engineer, and remarks |
| `approval_revocations` | One revocation per approval, with engineer, reason, and timestamp |
| `monthly_plans` | Package, layer, month, planned length, and creator; unique per package/layer/month |
| `audit_logs` | Actor, action, entity, old/new JSON values, and timestamp |

A package contains many RFIs and plans. An RFI contains multiple approval decisions and can have child revisions. A revocation attaches to the original approval. This preserves the history needed to calculate progress for past dates.

## Roles and workflow

| Role | Responsibilities |
|---|---|
| Admin | Create users, packages, layers, curing rules, and package memberships; inspect audit history |
| Contractor | Create and update owned drafts, submit RFIs, and create rework revisions |
| Engineer | Schedule inspections, complete inspections, approve/reject ranges, and revoke approvals |
| Manager | Maintain monthly plans and monitor progress and delays |

Accounts are created through Admin user management.

```text
DRAFT -> SUBMITTED -> SCHEDULED -> INSPECTED
                                      -> APPROVED
                                      -> REJECTED
                                      -> PARTIALLY_APPROVED
```

Rejected ranges produce revision drafts. Revisions retain the base RFI number and increment the revision suffix, such as `PKG-1/GSB/0042/R1`. Contractors submit each revision when ready.

The backend checks lower-layer coverage over the entire range at submission, detects overlapping active/approved work, and reports missing intervals. Adjacent ranges can touch at their endpoints.

Partial decisions must cover the RFI range. Approved subranges contribute to progress, and rejected subranges become rework revisions. Progress merges overlapping approved intervals before summing lengths.

## Variants and assumptions

### A - Curing time

Curing hours are configured per layer. Submission of the next-layer RFI requires both full lower-layer approval and completion of its curing period. The first layer has no lower-layer dependency.

### B - Revoked approval

Revoking an approval removes its range from current approved progress. Overlapping upper-layer RFIs are flagged **At risk**, including drafts. The risk clears when the required approval coverage is restored.

The original workflow decision remains in the database. A derived display status shows **Revoked** or **Partially revoked** in the interface. Revocation history supports reports for dates before and after the revocation.

**Recovery assumption:** The assignment specifies revocation effects but leaves the recovery workflow open. The original contractor can create rework revision drafts for revoked ranges. Repeated requests skip ranges with existing revisions. Those drafts use the normal submission and inspection flow.

### D - Minimum length

RFIs normally cover at least 100 metres. A shorter range is accepted when it exactly fills a gap between two approved stretches of the same layer.

### Other decisions

- Variant C realignment is outside the current implementation. Chainage uses a continuous metre coordinate.
- The assignment's demonstration package is 20 km. Package boundaries are configurable in the application; use 0-20,000 metres to reproduce the scenario.
- Drafts may be prepared before lower-layer approval. Submission enforces the dependency and curing checks. The UI distinguishes waiting for initial approval from risk caused by a revoked approval.
- Approval revocation does not automatically revoke upper-layer decisions. It flags their risk and removes the revoked approval from progress.
- Datetimes are stored using UTC. The interface formats inspection dates and times for India.
- Schema initialization uses Sequelize sync. Versioned schema migrations are outside the current setup.

## Dashboard and plans

Overview shows RFI totals, approved length, and progress. The stretch map displays layer ranges and their statuses. Click a stretch or use **Find a stretch** to open its RFIs.

Reports provide planned versus actual monthly/cumulative progress, historical progress by date, and weekly PDF download. The map supports PNG export. Alerts identify inspection waits exceeding 48 hours and stretches whose next layer has not started more than 30 days after approval.

Monthly plans can be entered through the UI or uploaded as CSV:

```csv
package_code,layer,month,planned_km
PKG-1,GSB,2026-12,2
PKG-1,WMM,2026-12,1.5
```

Use existing package codes and layer names, and months within the package dates. CSV lengths are kilometres; the backend stores metres. Months are normalized to the first day of the month.

## API overview

Authenticated requests use `Authorization: Bearer <token>`.

| Endpoint group | Purpose |
|---|---|
| `POST /api/auth/login` | Sign in |
| `GET /api/auth/me` | Current account |
| `/api/users`, `/api/packages`, `/api/layers` | Admin setup and authorized reads |
| `/api/packages/:id/members` | Package membership |
| `/api/rfis` | RFI creation and listing |
| `POST /api/rfis/:id/submit` | Submit a draft |
| `POST /api/rfis/:id/schedule` | Schedule inspection |
| `POST /api/rfis/:id/inspect` | Record completed inspection |
| `POST /api/rfis/:id/approve` | Record approved/rejected decision ranges |
| `POST /api/rfis/:id/approvals/:approvalId/revoke` | Revoke an approval |
| `POST /api/rfis/:id/revisions` | Create missing rework revisions |
| `/api/monthly-plans` | Monthly plans and CSV upload |
| `/api/dashboard` | Progress, chainage, delays, historical reports, and PDF |
| `GET /api/audit-logs` | Admin audit history |

## Tests and review scenario

From the repository root, run the isolated rule tests:

```sh
node --test backend/tests/chainage.test.js backend/tests/assignment-variants.test.js
```

Install backend dependencies with `npm ci` from `backend` first. Run these tests on the host; the production API image excludes the test directory.

The 19 tests cover chainage gaps/overlaps, interval merging, curing, revocation effects and history, risk propagation, minimum-length exceptions, and idempotent rework revisions.

The two concurrency scripts in `backend/tests` are integration scripts tied to a standalone API at port 5000 and fixed fixture RFIs/accounts. They need fixture preparation before use. The package's `npm test` currently invokes Jest, while these rule suites use Node's built-in test runner; use the explicit commands above.

To reproduce the assignment demonstration:

1. Approve GSB on 10+000-10+500 and 10+700-11+000.
2. Submit WMM on 10+000-11+000 and verify the error identifies 10+500-10+700.
3. Once curing permits submission, inspect WMM on 10+000-10+500. Approve 10+000-10+300 and reject the remainder.
4. Confirm WMM progress is 0.3 km and a revision exists for the rejected part.
5. Attempt the same decision from two engineer sessions and verify that only one succeeds.
6. Revoke an approval, inspect the audit history and upper-layer risk, then create a contractor rework revision.

The production frontend can be checked with `npm run build` from `frontend`.
