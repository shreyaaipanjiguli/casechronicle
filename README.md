# CaseChronicle

**Digital investigation timeline reconstruction from heterogeneous activity records.**

CaseChronicle is an investigation workspace that brings activity records from different digital sources into a unified, traceable timeline. It preserves uploaded evidence, makes timestamp normalization explicit, surfaces data-quality issues, correlates shared identifiers, and presents deterministic findings for human review.

**Hackday 2.0 · FOR02 — Digital Crime Timeline Reconstructor**

[**Open the live application**](https://casechronicle-frontend.onrender.com/)

---

## Overview

Digital activity relevant to an incident is often distributed across authentication logs, file activity exports, network records, transactions, and application events. These sources may use different schemas, timestamp formats, timezones, and identifier conventions. Some records may be incomplete, malformed, ambiguous, or duplicated.

CaseChronicle provides a single workflow for importing these records, preserving their source context, reconstructing a chronological view, exploring relationships, reviewing detected patterns, and exporting an investigation report.

The system is designed to support investigation—not to make conclusions on an investigator's behalf. A detected pattern is an observation that requires human interpretation.

## Product walkthrough

The deployed application includes a guided landing page and a sample investigation that can be opened without creating an account.

1. Open the [live application](https://casechronicle-frontend.onrender.com/).
2. Select **Try the Demo**.
3. Open the sample investigation and explore its evidence, timeline, insights, records needing attention, key events, and reports.

The sample investigation currently demonstrates four evidence files and 23 organized timeline events, with three records surfaced for additional review. All sample records are fictional.

## Judge quick-start: run the complete sample investigation

The fastest way to evaluate the full workflow is to import the **four-file story dataset** into a new investigation. This lets you see the product from evidence intake through analysis and reporting, rather than only viewing the preloaded case.

### Option A — Explore the preloaded investigation

1. Open the [live application](https://casechronicle-frontend.onrender.com/).
2. Select **Try the Demo**.
3. Use the workspace navigation to inspect **Overview**, **Uploaded Files**, **Timeline**, **Connections / Insights**, **Key Events**, **Records to Review**, and **Reports**.
4. Open individual events and findings to inspect their source context, supporting details, and review state.
5. Visit **Reports** to generate and download a PDF report.

The preloaded investigation is already populated. Its workflow indicator may therefore highlight a later stage; this is expected and does not mean earlier features are unavailable.

### Option B — Upload the sample files yourself (recommended for hands-on judging)

**Step 1 — Download the complete sample pack**

Download all four files below. They are designed to be used together in one new investigation.

| File | What it demonstrates |
|---|---|
| [story_auth_sessions.csv](https://raw.githubusercontent.com/shreyaaipanjiguli/casechronicle/main/demo-evidence/story_auth_sessions.csv) | Authentication activity, explicit timezone offsets, multiple IP addresses, shared device, logout, activity burst, and after-hours activity |
| [story_file_activity_naive.csv](https://raw.githubusercontent.com/shreyaaipanjiguli/casechronicle/main/demo-evidence/story_file_activity_naive.csv) | File access and download sequence, timezone-naive timestamps, a missing timestamp, and an invalid timestamp |
| [story_unix_transactions.csv](https://raw.githubusercontent.com/shreyaaipanjiguli/casechronicle/main/demo-evidence/story_unix_transactions.csv) | Unix epoch timestamps, transaction activity, and a cross-source duplicate candidate |
| [story_network_proxy.jsonl](https://raw.githubusercontent.com/shreyaaipanjiguli/casechronicle/main/demo-evidence/story_network_proxy.jsonl) | JSON Lines input, nested JSON fields, cross-source network corroboration, and a malformed line |

All records are fictional. The IP addresses use documentation-only ranges.

**Step 2 — Create a fresh investigation**

1. From the application, choose **Start New Investigation** / create a new case.
2. Enter any suitable investigation title and description. These are sample records, so no real incident details are needed.
3. Open the new investigation's **Uploaded Files** area.

**Step 3 — Upload the four files together**

1. In **Quick Import — Add Your Digital Records**, choose **Choose Files**.
2. Select all four downloaded story files at once, or drag them into the upload area.
3. Select **Quick Import**.
4. CaseChronicle preserves the original uploaded bytes and calculates a SHA-256 fingerprint before processing the records.

The importer accepts CSV, semicolon-delimited CSV, TSV, JSON, and JSONL files (up to 10 MB per file; up to 20 files per upload).

**Step 4 — Answer the import questions**

Quick Import detects columns and asks for confirmation only when an assumption is needed. For this sample pack, use these values when prompted:

- **Timezone for story_file_activity_naive.csv:** **Asia/Kolkata** (the timestamps in this sample are intended as IST).
- **Timestamp unit for story_unix_transactions.csv:** **Unix seconds**.
- **Timestamp columns:** choose **timestamp** if the importer asks you to select one.
- **Other files:** retain the detected ISO/text timestamp interpretation and explicit offsets.

Review each prompt before confirming. The original timestamp values remain available for inspection alongside normalized UTC values.

**Step 5 — Inspect the imported evidence and data-quality results**

After import, inspect the evidence inventory and open the records needing attention. The sample intentionally includes a missing timestamp, an invalid timestamp, and a malformed JSONL line. These are included to demonstrate that questionable input is surfaced for review instead of silently treated as a valid event.

**Step 6 — Build and explore the investigation**

Use the workspace navigation to inspect the following capabilities:

| Workspace area | What to try |
|---|---|
| **Overview** | Review case metrics, evidence status, and workflow progress. |
| **Uploaded Files** | Inspect uploaded evidence, file metadata, import status, and original-file integrity information. |
| **Timeline** | Search and filter normalized events, switch time display, inspect source records, and compare activity across sources. |
| **Connections / Insights** | Run the deterministic analysis, inspect shared users, IP addresses, devices, and other entity relationships; explore the connection graph, swimlanes, heatmap, and activity narrative where available. |
| **Records to Review** | Inspect invalid or incomplete records and potential duplicate candidates. Do not assume a flagged duplicate should be deleted. |
| **Key Events** | Bookmark important events and add investigator notes. |
| **Reports** | Generate the PDF report and inspect its evidence inventory, timeline, findings, data-quality observations, review notes, and audit information. |

**Step 7 — Review findings and verify evidence**

- Run the case analysis if it has not already been run.
- Open the findings and inspect the supporting event context.
- Change a finding's review state (for example, verified or needs follow-up) and add a note.
- Use the evidence integrity verification action to re-hash stored files and compare them with their recorded fingerprints.
- Generate a PDF report after review so the report reflects the investigation state.

### What the combined sample is designed to exercise

The four files work together to demonstrate multi-source import, timestamp normalization, timezone confirmation, Unix epoch handling, malformed and incomplete record review, cross-source correlation, duplicate candidates, quiet periods, activity bursts, after-hours activity, rule-based findings (R1–R8), evidence hashing, investigator review, audit history, and report generation.

The analysis is deterministic and rule-based. Findings and shared identifiers are prompts for human review—not conclusions about intent, identity, or guilt.

## Core capabilities

### 1. Multi-source evidence intake

Import structured activity exports in the following formats:

| Format | Supported input |
|---|---|
| CSV | Comma-delimited records |
| Semicolon-delimited CSV | Semicolon-delimited records |
| TSV | Tab-separated records |
| JSON | JSON objects and arrays, including nested objects |
| JSONL | One JSON object per line |

Quick Import helps map source columns to normalized event fields. Suggested mappings and timestamp assumptions can be reviewed and confirmed before records are imported.

### 2. Evidence preservation and integrity verification

- Retains the uploaded file bytes as the evidence source.
- Calculates a SHA-256 fingerprint for each uploaded file.
- Stores evidence metadata and its association with an investigation.
- Supports re-hashing stored evidence to compare the current bytes with the recorded fingerprint.
- Reports integrity outcomes as **OK**, **MISMATCH**, or **MISSING**.
- Records evidence verification activity in the investigation audit log.

A matching hash indicates that the stored bytes match the bytes originally hashed by the application. It does not independently establish the source, creation time, external authenticity, or legal chain of custody of a file.

### 3. Timestamp normalization

Different sources often represent time differently. CaseChronicle supports:

- ISO 8601 timestamps and explicit UTC offsets.
- Common date and time strings.
- Naive timestamps when the investigator confirms the source timezone.
- Unix epoch seconds and milliseconds, with the unit confirmed during import.
- Investigator-supplied clock offset corrections.
- Detection of ambiguous and nonexistent local times around daylight-saving transitions.

The original timestamp is retained alongside its normalized UTC value and timestamp status. Records that cannot be placed confidently in time are surfaced for review rather than silently assigned an assumed timestamp.

### 4. Unified event timeline

Imported events are presented in chronological order with source context. The timeline supports:

- UTC and case-local time display.
- Filtering and searching across event attributes.
- Source-file context and original record inspection.
- Cross-source activity indicators.
- Quiet-gap markers.
- Bookmark and rule-flag filters.
- Paginated event retrieval.

The visual timeline overview applies a server-side limit of 5,000 events and indicates when the overview is truncated. The paginated timeline endpoint remains available for querying event records.

### 5. Entity correlation and visual exploration

CaseChronicle extracts identifiers such as users, targets, IP addresses, devices, and transaction references, then links those entities to the events in which they appear.

The investigation workspace provides:

- **Swimlane views** for comparing activity grouped by user/account, IP address, device, or source file.
- **Connection graph** for exploring relationships between observed entities.
- **Activity heatmap** for viewing activity distribution by date and hour.
- **Deterministic activity narrative** that summarizes event sequences and gaps with references to underlying event IDs.

A shared identifier is a correlation signal, not proof that two records belong to the same person or that an action was malicious.

### 6. Deterministic pattern analysis

The analysis pipeline identifies configurable patterns in normalized event data. The default rule set includes:

| Rule | Pattern | Default condition |
|---|---|---|
| R1 | Many addresses | Three or more distinct IP addresses within 30 minutes |
| R2 | Shared device | Two or more accounts associated with one device within 30 minutes |
| R3 | Transaction without login | Transaction activity without a matching login in the preceding four hours |
| R4 | Activity after logout | Activity observed after a logout event |
| R5 | Activity burst | Eight or more events within five minutes |
| R6 | Quiet gap | A pause of two hours or more |
| R7 | Outside working hours | Activity outside the case's configured working hours |
| R8 | Access followed by download | Access followed by download within 15 minutes |

Findings include supporting context and can be reviewed as **open**, **verified**, **needs follow-up**, or **dismissed**. Investigators can add notes and revisit findings after another analysis run. Re-analysis is designed to preserve existing review state for matching findings.

These rules identify patterns for review. They do not determine intent, guilt, or malicious activity.

### 7. Data quality and duplicate review

- Missing, invalid, timezone-dependent, ambiguous, and malformed records are surfaced for attention.
- Potential duplicates are grouped using normalized timestamp, event type, and available core identifiers.
- Duplicate candidates are flagged rather than automatically deleted.
- Investigators can inspect the original source record associated with an event.
- Import assumptions, integrity checks, and relevant investigation actions are recorded in the audit log.

### 8. Key events and reporting

Investigators can bookmark events, add notes, and export filtered timeline data as CSV or JSON.

The PDF report is generated from investigation records and can include:

- Investigation details and executive summary.
- Overview metrics and activity-by-hour chart.
- Evidence inventory and SHA-256 fingerprints.
- Import methodology and confirmed assumptions.
- Timeline and correlation observations.
- Duplicate candidates and data-quality details.
- Findings, review statuses, and investigator notes.
- Evidence integrity verification summary.
- Audit log and glossary.

Reports are intended to document the application's analysis and review trail; they are not a certification of forensic authenticity.

## Investigation workflow

The application follows a traceable sequence from source files to reviewable outputs:

```text
Evidence files
(CSV / TSV / JSON / JSONL)
        |
        v
Upload and preserve original bytes
        |
        +----> Calculate SHA-256 fingerprint
        |
        v
Quick Import
  - inspect fields and suggest mappings
  - confirm timestamp field and format
  - confirm timezone or epoch unit when required
        |
        v
Parse and normalize records
  - retain raw source values
  - normalize valid timestamps
  - surface records needing attention
        |
        v
Investigation event store
        |
        +----> Chronological timeline
        +----> Entity correlation and graph
        +----> Heatmap and activity narrative
        +----> Duplicate candidates
        +----> Deterministic findings (R1-R8)
        |
        v
Investigator review, bookmarks, and audit trail
        |
        v
CSV / JSON exports and PDF report
```

## System architecture

```text
+----------------------------------------------------------------+
|                    React + TypeScript + Vite                   |
| Dashboard | Investigations | Import | Timeline | Insights       |
| Connections | Key Events | Records to Review | Reports          |
+-------------------------------+--------------------------------+
                                |
                         HTTP / JSON / Blob
                                |
+-------------------------------v--------------------------------+
|                         FastAPI REST API                       |
| Cases | Evidence | Quick Import | Timeline | Visuals            |
| Analysis | Findings | Bookmarks | Integrity | Reports           |
+----------------------+----------------------+------------------+
                       |                      |
                SQLAlchemy + Alembic    Evidence storage adapter
                       |                      |
+----------------------v------+     +---------v------------------+
| SQLite (local development)  |     | Original uploaded bytes    |
| PostgreSQL (deployment)     |     | Local or S3-compatible     |
| Cases, evidence, events,    |     | object storage             |
| entities, findings, audit   |     | SHA-256 verification       |
+-----------------------------+     +----------------------------+
```

### Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React 18, TypeScript, Vite | Application interface and interactive investigation views |
| UI styling | Tailwind CSS | Layout and visual styling |
| API | Python, FastAPI, Pydantic | REST endpoints, validation, and application workflows |
| Persistence | SQLAlchemy 2.x, Alembic | Database models and schema migrations |
| Database | SQLite, PostgreSQL | Investigation and analysis records |
| Evidence storage | Local filesystem, S3-compatible storage | Storage and retrieval of original uploaded bytes |
| PDF generation | ReportLab | Investigation report generation |
| Backend testing | Pytest, HTTPX | API and service-level tests |
| Frontend validation | TypeScript compiler, Vite | Type checking and production build |
| Deployment | Render | Hosting for the frontend and API |

## API documentation

The backend exposes a versioned REST API under `/api/v1`.

- [Interactive Swagger documentation](https://casechronicle.onrender.com/docs)
- [API health endpoint](https://casechronicle.onrender.com/api/v1/health)

| Area | Endpoint | Purpose |
|---|---|---|
| Health | `GET /api/v1/health` | Service and database health |
| Cases | `GET, POST /api/v1/cases` | List and create investigations |
| Case details | `GET, PATCH, DELETE /api/v1/cases/{case_id}` | Retrieve, update, and delete a case |
| Evidence | `POST /api/v1/cases/{case_id}/evidence` | Upload evidence |
| Quick Import | `POST /api/v1/cases/{case_id}/quick-import` | Map, validate, and import records |
| Timeline | `GET /api/v1/cases/{case_id}/timeline` | Query normalized events |
| Timeline overview | `GET /api/v1/cases/{case_id}/timeline/overview` | Retrieve visual timeline data |
| Connections | `GET /api/v1/cases/{case_id}/graph` | Retrieve entity relationship data |
| Activity story | `GET /api/v1/cases/{case_id}/story` | Retrieve heatmap and narrative data |
| Analysis | `POST /api/v1/cases/{case_id}/analyze` | Run deterministic analysis |
| Findings | `GET /api/v1/cases/{case_id}/findings` | Retrieve and review findings |
| Integrity | `POST /api/v1/cases/{case_id}/evidence/verify` | Verify stored evidence hashes |
| Bookmarks | `/api/v1/cases/{case_id}/bookmarks` | Manage bookmarked events |
| Reports | `GET /api/v1/cases/{case_id}/report` | Generate a PDF report |

The Swagger UI contains the exact request and response schemas.

## Demo dataset

The committed sample investigation uses fictional records and documentation-only IP address ranges, including `192.0.2.x`, `198.51.100.x`, and `203.0.113.x`.

| Sample file | Demonstrates |
|---|---|
| `story_auth_sessions.csv` | Authentication events with explicit timezone offsets |
| `story_file_activity_naive.csv` | Naive timestamps and timezone confirmation |
| `story_unix_transactions.csv` | Unix epoch timestamps and duplicate candidates |
| `story_network_proxy.jsonl` | JSONL network records and malformed-line handling |

The combined sample is designed to demonstrate four uploaded evidence files, 23 usable timeline events, three records needing attention, cross-source entity relationships, duplicate candidates, and the R1–R8 rule set.

Additional fixtures are available in the repository, including `casechronicle_full_demo.json`, `login_activity.csv`, `network_activity.json`, and `quality_test.csv`.

## Local development

### Prerequisites

- Python 3.11 or newer
- Node.js and npm
- Git

### Windows PowerShell: one-command launch

From the repository root:

```powershell
.\run.ps1
```

The launcher checks the local environment, creates missing environment files from their examples without overwriting existing files, applies database migrations, and starts the backend and frontend.

| Service | Local address |
|---|---|
| Frontend | http://127.0.0.1:5173 |
| Backend | http://127.0.0.1:8000 |
| Swagger UI | http://127.0.0.1:8000/docs |

Run checks without starting the servers:

```powershell
.\run.ps1 -CheckOnly
```

### Manual setup

**Backend**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Frontend** — open a second terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

Configure database, CORS, and evidence-storage settings in the backend environment as required. Configure the frontend API base URL in its environment file. Do not commit real credentials or secret keys.

## Testing and engineering checks

**Backend test suite**

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

**Frontend type check and production build**

```powershell
cd frontend
npx tsc -b
npm run build
```

**Continuous integration**

The GitHub Actions workflow at `.github/workflows/ci.yml` runs the backend Pytest suite and frontend TypeScript/build checks on pushes and pull requests targeting `main`.

**Additional engineering utilities**

- `scripts/tamper_demo.py` provides a controlled evidence-integrity demonstration using a backup/restore workflow.
- `scripts/generate_large_dataset.py --benchmark` generates synthetic data and exercises parsing, import, timeline queries, and the visual overview limit. This is a local engineering check, not a formal production performance benchmark.

## Security, scope, and limitations

CaseChronicle is a hackathon prototype. Authentication, multi-user access control, and role-based permissions are not implemented. The public demo is accessible to anyone with the application URL; use only fictional or non-sensitive data when evaluating the hosted application.

The application does not replace a certified forensic acquisition process, independent evidence custody controls, or professional legal/forensic review. Hash verification, entity correlation, duplicate detection, and pattern rules should be interpreted within the limits described above.

## Repository structure

```text
casechronicle/
├── backend/
│   ├── app/
│   │   ├── api/v1/routes/       # FastAPI route handlers
│   │   ├── core/                # Configuration and database setup
│   │   ├── models/              # SQLAlchemy models
│   │   ├── schemas/             # Pydantic schemas
│   │   └── services/            # Import, timeline, analysis, storage, reports
│   ├── alembic/                 # Database migrations
│   └── tests/                   # Backend tests
├── frontend/
│   └── src/
│       ├── components/          # Reusable interface components
│       ├── layouts/             # Application layouts
│       ├── pages/               # Landing, dashboard, cases, workspace
│       ├── services/            # API clients
│       └── types/               # TypeScript types
├── demo-evidence/               # Fictional sample datasets
├── scripts/                     # Demo and engineering utilities
├── .github/workflows/           # CI configuration
├── DECISIONS.md                 # Architecture and implementation decisions
├── PLAN.md                      # Project plan
├── run.ps1                      # Local setup and launch
└── README.md
```

---

CaseChronicle is built around a clear principle: **make digital activity easier to investigate while keeping source records, assumptions, uncertainty, and human decisions visible.**
