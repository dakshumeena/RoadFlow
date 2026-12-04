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

Contractors, engineers, managers, and admins use the React application in their browser. Docker runs three services: **web** (Nginx), **api** (Express), and **db** (MySQL).

```mermaid
flowchart LR
    UI["React<br/>Browser"]
    WEB["Nginx<br/>web"]
    API["Express API<br/>api"]
    DB[("MySQL<br/>db")]

    UI <-->|"HTTP :8080"| WEB
    WEB <-->|"/api :5000"| API
    API <-->|"SQL :3306"| DB

    classDef client fill:#fef3c7,stroke:#a16207,color:#292524
    classDef server fill:#eff6ff,stroke:#2563eb,color:#172554
    classDef store fill:#ecfdf5,stroke:#15803d,color:#14532d
    class UI client
    class WEB,API server
    class DB store
```

Read left to right for a request; the response returns along the same path. Nginx also serves the frontend files. MySQL data persists in the `mysql-data` Docker volume.

| Component | What it does |
|---|---|
| **React** | Displays forms, RFIs, the stretch map, reports, and audit history. Sends authenticated API requests. |
| **Nginx** | Serves the website at `localhost:8080` and forwards `/api` requests to Express. |
| **Express** | Checks identity, role, package access, and workflow rules. Calculates progress and saves changes with audit history. |
| **MySQL** | Stores users, packages, layers, RFIs, approval decisions, revocations, monthly plans, and audit records. |

### Application modules

The frontend organizes work by role. All screens use the same Axios client, which attaches the login token to API requests. React Router handles navigation and Redux stores the current session; the token and user are also persisted in browser local storage.

| User | Main screens | Work performed |
|---|---|---|
| Contractor | Overview, Packages, RFIs, RFI Details | Prepare and submit RFIs, view decisions, and create rework revisions |
| Engineer | Overview, Packages, RFIs, RFI Details | Schedule inspections, inspect work, record decisions, and revoke approvals |
| Manager | Overview, Packages, RFIs, Plans | Set monthly targets and review progress, delays, and reports |
| Admin | Overview, Packages, RFIs, Plans, Users, Layers, Audit | Set up project access and configuration, manage accounts, and review history |

The following map groups the API by responsibility. Each box represents code inside the single Express API container.

```mermaid
flowchart LR
    ENTRY["Routes and access checks"]
    SETUP["Project setup"]
    WORK["RFI workflow"]
    REPORT["Plans and reporting"]
    STORE["Models and transactions"]

    ENTRY --> SETUP
    ENTRY --> WORK
    ENTRY --> REPORT
    SETUP --> STORE
    WORK --> STORE
    REPORT --> STORE

    classDef entry fill:#fef3c7,stroke:#a16207,color:#292524
    classDef module fill:#eff6ff,stroke:#2563eb,color:#172554
    classDef storage fill:#ecfdf5,stroke:#15803d,color:#14532d
    class ENTRY entry
    class SETUP,WORK,REPORT module
    class STORE storage
```

| API area | Responsibilities and collaborating modules | Data used |
|---|---|---|
| Authentication and access | Login verifies the bcrypt password hash and issues a JWT. Middleware verifies the token, loads the active user, and checks allowed roles. Controllers enforce package membership and ownership. | Users and package memberships |
| Project setup | User, package, and layer controllers manage accounts, project boundaries, memberships, layer order, and curing hours. | Users, packages, memberships, layers, curing rules |
| RFI workflow | The RFI controller coordinates submission, scheduling, inspection, decisions, and revocation. Chainage services enforce coverage, overlap, curing, and minimum length. Revision services create rework drafts. | RFIs, approvals, revocations, layers, packages |
| Risk assessment | The approval-risk service identifies affected upper-layer ranges and derives revoked display statuses. | Approvals, revocations, RFIs, layer sequence |
| Plans | Monthly-plan controllers and services validate targets entered through forms or uploaded as CSV. | Packages, layers, monthly plans |
| Progress and reporting | Dashboard controllers call the progress service for interval totals, the stretch map, planned versus actual results, delays, stuck work, and historical progress. PDFKit renders weekly reports. | Approvals, revocations, RFIs, plans, packages, layers |
| Audit | Mutation handlers call the audit service within their transaction. The audit controller supplies the admin history screen. | Actor, entity, action, old/new values, timestamp |
| Persistence | Sequelize models define relationships and issue MySQL queries. Workflow transactions coordinate row locks and atomic writes. | All application tables |

### How the data connects

All ten tables live in the same MySQL database. Foreign keys connect the workflow to the project and its users.

| Data group | Relationships |
|---|---|
| People and access | `users` and `packages` are linked through `package_members`. |
| Construction rules | `layers` defines build order; `layer_curing_times` stores a layer's waiting period. |
| Inspection requests | Each `rfis` row identifies a package, layer, contractor, and optionally an engineer. `parentRfiId` links a revision to its parent RFI. |
| Decisions and recovery | An RFI has multiple `approvals` for its subranges. An approval can have one `approval_revocations` record identifying the engineer and reason. |
| Planning | `monthly_plans` links a package, layer, and month to its target length and creator. |
| History | `audit_logs` records the acting user and the entity's old/new values. Entity type and ID identify the changed record. |

**Transaction boundary.** Workflow operations lock the package and RFI rows before checking their latest state. The decision, related revisions, and audit entries are written within the operation's transaction. A failure rolls back its writes. This coordinates competing engineer actions and preserves consistent history.

### Reporting and file flows

```mermaid
flowchart LR
    RECORDS["Approvals and revocations"]
    PLANS["Monthly plans"]
    SERVICE["Progress service"]
    OUTPUT["Dashboard and PDF"]

    RECORDS -->|"Actual work"| SERVICE
    PLANS -->|"Targets"| SERVICE
    SERVICE -->|"Calculated results"| OUTPUT
```

Actual progress comes from valid approval intervals, with overlaps merged and revoked coverage excluded. Historical reports use approval and revocation timestamps for the selected date.

| Input or output | Where processing happens |
|---|---|
| Monthly-plan CSV | The browser uploads through Nginx to Express. Multer accepts the upload, csv-parser reads the rows, and plan validation runs before transactional database updates. |
| Dashboard JSON | Express calculates results from MySQL data. React renders metrics, Recharts charts, and the interactive stretch map. |
| Weekly PDF | The API uses PDFKit to generate the report and returns it as a file download. |
| Stretch-map PNG | html-to-image captures the rendered map in the browser and downloads the image. |

### Deployment and startup

1. Compose starts MySQL with the persistent `mysql-data` volume and waits for its health check.
2. The API connects to MySQL, runs `sequelize.sync()`, and starts Express on port 5000.
3. After the API health check succeeds, Nginx serves the Vite production build on the configured host port, normally 8080.
4. Initial admin creation is a separate seeder command. Admins then configure users, packages, memberships, and layers.

Only Nginx publishes a host port. Express and MySQL communicate over the Compose network. Local development replaces Nginx with Vite and points Axios at the standalone Express address.

<details>
<summary><strong>Follow an RFI submission through the application</strong></summary>

1. React sends `POST /api/rfis/:id/submit` with the login token.
2. The API authenticates the contractor and checks package membership, ownership, and Draft status.
3. Inside a transaction, services validate the range, minimum length, overlaps, pending revisions, lower-layer coverage, and curing time.
4. A successful request saves the Submitted state and audit entry. A failed request rolls back and returns an explanation.
5. React refreshes the RFI and displays the result.

For example, WMM on 10+000 to 11+000 is refused when GSB approval is missing on 10+500 to 10+700.

</details>

<details>
<summary><strong>Technology choices</strong></summary>

React supports the interactive map and forms. Express keeps frontend and backend development in JavaScript. MySQL provides relational constraints and transactions, and Sequelize centralizes database access. Docker Compose provides a consistent runtime for reviewers.

The frontend uses React Router, Redux Toolkit, Axios, Tailwind CSS, Recharts, Lucide, and html-to-image. The backend uses bcrypt for password hashing, JWT for authentication, csv-parser for plan uploads, and PDFKit for PDF exports.

</details>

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
