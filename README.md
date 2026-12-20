# CaseChronicle

**Digital investigation timeline reconstruction from heterogeneous activity records.**

CaseChronicle is an investigation workspace that brings activity records from different digital sources into a unified, traceable timeline. It preserves uploaded evidence, makes timestamp normalization explicit, surfaces data-quality issues, correlates shared identifiers, and presents deterministic findings for human review.

**Hackday 2.0 · FOR02 — Digital Crime Timeline Reconstructor**

## Try CaseChronicle

[**▶ TRY THE LIVE DEMO**](https://casechronicle-frontend.onrender.com/)

The live application opens on the CaseChronicle landing page. Select **Try the Demo** to enter the preloaded sample investigation and explore the complete investigation workspace. No account is required.

---

## Overview

Digital activity relevant to an incident is often distributed across authentication logs, file activity exports, network records, transactions, and application events. These sources may use different schemas, timestamp formats, timezones, and identifier conventions. Some records may be incomplete, malformed, ambiguous, or duplicated.

CaseChronicle provides a single workflow for importing these records, preserving their source context, reconstructing a chronological view, exploring relationships, reviewing detected patterns, and exporting an investigation report.

The system is designed to support investigation—not to make conclusions on an investigator's behalf. A detected pattern is an observation that requires human interpretation.

## Try CaseChronicle

The live application supports **two distinct demo experiences**. They serve different purposes:

### 1. Preloaded Demo — explore the completed investigation

[**Open the live application**](https://casechronicle-frontend.onrender.com/) and select **Try the Demo** on the landing page.

This opens an existing, preloaded fictional investigation. Its evidence has already been imported and processed, so the workspace opens with investigation data ready to explore. It demonstrates the resulting experience: evidence inventory, reconstructed timeline, entity connections, analytical findings, records needing review, key events, and reports.

**No file downloads or uploads are needed for this experience.** It is the quickest way to explore the product.

### 2. New Investigation — experience the complete workflow

The repository includes a separate, coordinated set of four fictional evidence files in the `demo-evidence/` directory. These files are intended to be imported together into a **new investigation**, not into the preloaded demo.

This experience starts with an empty investigation and demonstrates the workflow from the beginning: create an investigation, upload the four sample files, complete Quick Import by confirming field mappings and timestamp details, then explore the resulting timeline, correlations, findings, review workflow, and report.

For the sample files, the timezone-naive timestamps in `story_file_activity_naive.csv` use `Asia/Kolkata`; timestamps in `story_unix_transactions.csv` are Unix seconds. The import flow may ask for these details.

**The distinction:** the preloaded demo shows the finished investigation immediately; the four-file dataset lets the application process evidence from the start. Both use fictional sample data and demonstrate different parts of CaseChronicle.

## Demonstration Environment

The hosted application and the reproducible evidence dataset complement one another: the hosted preloaded case supports immediate product exploration, while the downloadable dataset demonstrates evidence ingestion and reconstruction from a fresh case.

### Sample Evidence Dataset

The files below are designed to be imported together into a separate investigation. They represent different digital evidence sources and intentionally include both valid and problematic records.

| Evidence file | Format | Coverage |
|---|---|---|
| [story_auth_sessions.csv](https://raw.githubusercontent.com/shreyaaipanjiguli/casechronicle/main/demo-evidence/story_auth_sessions.csv) | CSV | Authentication events, multiple IP addresses, shared-device activity, login/logout sequences, activity bursts, and after-hours access |
| [story_file_activity_naive.csv](https://raw.githubusercontent.com/shreyaaipanjiguli/casechronicle/main/demo-evidence/story_file_activity_naive.csv) | CSV | File access and download activity, timezone-naive timestamps, missing timestamps, and invalid timestamp values |
| [story_unix_transactions.csv](https://raw.githubusercontent.com/shreyaaipanjiguli/casechronicle/main/demo-evidence/story_unix_transactions.csv) | CSV | Unix epoch timestamps, transaction events, and cross-source duplicate candidates |
| [story_network_proxy.jsonl](https://raw.githubusercontent.com/shreyaaipanjiguli/casechronicle/main/demo-evidence/story_network_proxy.jsonl) | JSONL | Nested network records, cross-source corroboration, and malformed-line handling |

**Dataset characteristics**

- Multiple evidence formats and independently structured source records.
- Explicit-offset and timezone-naive timestamps, alongside Unix epoch values.
- Cross-source activity that can be normalized into a unified chronological timeline.
- Shared users, IP addresses, and devices that support entity correlation.
- Event patterns intended to exercise deterministic analytical rules R1–R8.
- Missing, invalid, and malformed records to demonstrate data-quality handling.
- Potential duplicate records that remain reviewable rather than being silently discarded.

For timezone-naive timestamps in `story_file_activity_naive.csv`, the intended source timezone is `Asia/Kolkata`. The epoch values in `story_unix_transactions.csv` are Unix seconds.

### Feature Coverage

The hosted application and sample dataset together demonstrate the following product capabilities:

| Capability | Demonstrated functionality |
|---|---|
| Evidence preservation | Original-file retention, SHA-256 fingerprints, and integrity verification |
| Evidence ingestion | CSV, TSV, JSON, and JSONL parsing with column and timestamp interpretation |
| Data quality | Validation, invalid-record visibility, malformed input handling, and duplicate candidates |
| Timeline reconstruction | Timestamp normalization, chronological event ordering, filtering, and source-level inspection |
| Cross-source analysis | Entity relationships, shared identifiers, deterministic correlation rules, and findings |
| Investigation workspace | Swimlanes, activity heatmap, event inspection, bookmarks, and investigator notes |
| Review and traceability | Finding review states, audit history, and evidence-linked context |
| Reporting | PDF investigation reports and structured exports |

The dataset is entirely fictional and uses documentation-only IP address ranges. It contains no real personal, organizational, or investigative information. The public demonstration is intended for sample data only; confidential or sensitive records should not be uploaded.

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
