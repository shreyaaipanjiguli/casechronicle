# CaseChronicle
### From scattered digital records to one clear, traceable investigation timeline.

<p align="center">
  <a href="https://casechronicle-frontend.onrender.com/"><strong>🚀 Open the Live Application</strong></a>
  &nbsp;·&nbsp;
  <a href="https://casechronicle.onrender.com/docs">API Documentation</a>
  &nbsp;·&nbsp;
  <a href="https://casechronicle.onrender.com/api/v1/health">API Health</a>
</p>

> **CaseChronicle is a digital investigation workspace that turns disconnected activity exports into a unified, explainable timeline — while preserving the original records and clearly separating evidence from investigative leads.**

Built for **Hackday 2.0 · FOR02 — Digital Crime Timeline Reconstructor**.

---

## 1. The problem

A digital incident rarely leaves its story in one place. Relevant activity may be scattered across:

- Authentication and sign-in logs
- File access and download records
- Network, proxy, and gateway exports
- Transaction or application activity
- Device and account activity from different systems

These records rarely agree out of the box. They may use different column names, file formats, timezones, timestamp conventions, or clock settings. Some rows may be malformed, incomplete, duplicated, or impossible to place confidently in time.

Manually combining them is slow and error-prone. Worse, silently discarding questionable rows or changing source files can make an investigation difficult to audit.

## 2. Our approach

CaseChronicle gives investigators one guided workspace to:

1. **Collect** multiple evidence exports in common structured formats.
2. **Preserve** each uploaded file in its original byte form and calculate a SHA-256 fingerprint.
3. **Normalize** timestamps into a common chronological reference without overwriting the original timestamp.
4. **Review** uncertain or malformed records instead of silently dropping them.
5. **Reconstruct** a unified timeline across sources.
6. **Explore** relationships and deterministic patterns as leads for human review.
7. **Document** decisions, integrity checks, and findings in an exportable PDF report.

The guiding principle is simple: **make the records easier to understand without making stronger claims than the records support.**

---

## 3. Try the live demo

**No account or sign-in is required.** Open the application and select **Try the Demo**. The demo uses fictional, committed sample evidence and the same upload, Quick Import, and analysis pipeline used by a normal investigation.

- **Live app:** https://casechronicle-frontend.onrender.com/
- **API health:** https://casechronicle.onrender.com/api/v1/health
- **Interactive API docs:** https://casechronicle.onrender.com/docs

### A suggested 3–5 minute judge walkthrough

| Step | Where to go | What to look for |
|---|---|---|
| 1 | Landing page → **Try the Demo** | A sample investigation is prepared and opened automatically. |
| 2 | Investigation overview | See the imported evidence, event counts, findings, and investigation context. |
| 3 | **Timeline** | Explore chronological activity across multiple sources; switch time display and use filters. |
| 4 | **Records Needing Attention** | Inspect missing, invalid, ambiguous, or malformed records that were retained for review. |
| 5 | **Connections / Graph** | Follow shared identifiers such as accounts, IP addresses, and devices across records. |
| 6 | **Insights / Findings** | Review the deterministic R1–R8 rule observations and their supporting events. |
| 7 | **Key Events / Bookmarks** | Save important events with investigator notes. |
| 8 | **Reports** | Generate a PDF that documents the evidence, assumptions, findings, and review trail. |

**What the sample demonstrates:** four evidence files, multiple input formats, timezone and Unix timestamp handling, cross-source relationships, duplicate candidates, records needing attention, and all eight configurable pattern rules.

The demo loader reuses an existing processed fictional sample investigation when available. It does not need to recreate the sample on every visit.

---

## 4. Core capabilities

### 4.1 Guided investigation for both new and experienced users

- **Simple / Expert modes:** choose a beginner-friendly explanation level or a more information-dense workflow.
- **Quick Import:** upload multiple files together and map likely fields with confidence-aware suggestions.
- **Focused clarification:** ask for investigator input only when important information cannot be safely inferred, such as a timestamp column, source timezone, or Unix epoch unit.
- **Visible assumptions:** automatic mappings and confirmed import assumptions are shown to the investigator and recorded for later review.
- **Onboarding:** walkthrough tour, step progress, glossary definitions, contextual tooltips, and “What am I looking at?” guidance.

### 4.2 Evidence intake and preservation

Supported formats:

| Format | Handling |
|---|---|
| CSV | Comma-delimited tabular records |
| Semicolon CSV | Semicolon-delimited tabular records |
| TSV | Tab-separated records |
| JSON | Arrays/objects, including nested objects flattened into dotted field names |
| JSONL | One JSON record per line |

Evidence safeguards:

- Original uploaded bytes are stored without rewriting the source file.
- A SHA-256 hash is calculated from the uploaded bytes before parsing.
- Each evidence item is associated with its investigation and source metadata.
- Investigators can re-hash stored evidence to check whether the stored copy still matches the recorded fingerprint.
- Integrity outcomes are explicit: **OK**, **MISMATCH**, or **MISSING**.
- Verification activity is written to the audit log.

> A matching SHA-256 hash supports the claim that the stored copy matches the bytes originally hashed by this application. It does not independently prove who created the file, when it existed outside the application, or that it is legally authentic.

### 4.3 Timestamp normalization without erasing source context

CaseChronicle handles:

- ISO 8601 timestamps and explicit UTC offsets
- Common date/time representations
- Naive timestamps when the investigator confirms the source timezone
- Unix epoch timestamps when seconds versus milliseconds are established
- Explicit investigator-supplied clock offset corrections
- Daylight-saving-time ambiguous or nonexistent local times

The application keeps the **raw timestamp** alongside the normalized timestamp. Uncertain values are not silently guessed into the timeline. They are surfaced for attention or confirmation.

### 4.4 One chronological timeline across evidence sources

The timeline brings valid events into chronological order and supports:

- Filtering and inspecting events
- UTC and case-local time display
- Source-aware event context
- Cross-source indicators
- Long quiet-gap markers
- Direct access to the original source record
- A disclosed server-side 5,000-event cap in the visual overview, with truncation indicated rather than hidden

Selecting an event can open its raw-record inspection view, allowing the investigator to compare the normalized interpretation with the original fields.

### 4.5 Visual exploration of relationships

**Swimlane timeline**
- Groups activity by User/Account, IP Address, Device, or Source File.
- Helps compare activity across entities and sources.
- Shows quiet periods and cross-source activity.

**Connection graph**
- Builds a deterministic relationship view from recorded Entity and EventEntity links.
- Organizes relationships into a readable Users → IPs → Devices/Transactions layout.
- Starts with a bounded set of nodes and supports expanding the view.
- Includes a clear reminder that a shared identifier is not proof of a shared human identity.

**Activity heatmap and story**
- Displays activity intensity by date and UTC hour.
- Creates rule-based narrative summaries using event sequences and session gaps.
- Links narrative statements back to the underlying event IDs.
- Does not use generative AI to invent explanations.

### 4.6 Deterministic pattern detection — rules R1 to R8

CaseChronicle runs transparent, configurable rules over the normalized records. These rules surface patterns for investigator review; they do not make accusations or determine intent.

| Rule | Observation | Default trigger described by the implementation |
|---|---|---|
| **R1** | Many addresses | 3 or more distinct IP addresses within 30 minutes |
| **R2** | Shared device | 2 or more accounts associated with one device within 30 minutes |
| **R3** | Transaction without login | Transaction activity with no matching login in the preceding 4 hours |
| **R4** | Activity after logout | Activity observed after a logout event |
| **R5** | Activity burst | 8 or more events within 5 minutes |
| **R6** | Quiet gap | A pause of 2 hours or more |
| **R7** | Outside working hours | Activity outside investigator-configured working hours in the case timezone |
| **R8** | Access then download | Access followed by download within 15 minutes |

Investigators can:

- Adjust supported rule settings per case.
- Review findings and supporting events.
- Mark a finding as **open**, **verified**, **needs follow-up**, or **dismissed**.
- Add review notes.
- Re-run analysis without losing investigator review status and notes.

### 4.7 Data quality, duplicates, and source inspection

- **Records Needing Attention:** missing, invalid, ambiguous timestamps and malformed rows remain visible for review.
- **Duplicate candidates:** potential duplicates are identified using normalized UTC timestamp, event type, and core identifiers.
- **No automatic deletion:** duplicate candidates are flagged, not removed.
- **Raw record inspection:** inspect the original source fields for a timeline event.
- **Auditability:** important import assumptions, review actions, and integrity checks are recorded.

### 4.8 Investigator tools and reporting

- Bookmark important events and attach investigator notes.
- Filter for cross-source activity, rule-flagged events, bookmarks, and duplicate candidates.
- Export filtered timeline data as CSV or JSON.
- Generate full or short PDF reports.

PDF reports can include:

- Investigation cover details and table of contents
- Executive summary and overview metrics
- Activity-by-hour chart
- Evidence inventory and SHA-256 fingerprints
- Import methodology and confirmed assumptions
- Timeline and correlation observations
- Duplicate candidates
- Findings, review statuses, and investigator notes
- Data-quality and quarantined-record breakdown
- Evidence integrity verification summary
- Audit log and plain-language glossary

---

## 5. How the system works

### End-to-end workflow

```text
Evidence files
(CSV / TSV / JSON / JSONL)
        |
        v
Upload + preserve original bytes
        |
        +----> SHA-256 fingerprint
        |
        v
Quick Import
  - detect format and fields
  - map columns
  - confirm timezone / epoch unit when needed
        |
        v
Parse and normalize
  - retain raw values
  - normalize valid timestamps
  - retain problematic rows for review
        |
        v
Unified event store
        |
        +----> Chronological timeline
        +----> Entity relationships and graph
        +----> Activity heatmap and story
        +----> Duplicate candidates
        +----> R1-R8 deterministic findings
        |
        v
Human review, bookmarks, audit trail
        |
        v
CSV / JSON exports + PDF report
```

### Architecture

```text
+---------------------------------------------------------------+
|                  React + TypeScript + Vite                    |
| Landing | Dashboard | Cases | Investigation Workspace         |
| Quick Import | Timeline | Graph | Findings | Reports          |
+-------------------------------+-------------------------------+
                                |
                         Axios / JSON / Blob
                                |
+-------------------------------v-------------------------------+
|                       FastAPI REST API                        |
| Cases | Evidence | Quick Import | Timeline | Visuals           |
| Analysis | Rules | Bookmarks | Integrity | Exports | Reports   |
+----------------------+----------------------+-----------------+
                       |                      |
              SQLAlchemy 2.x + Alembic       Evidence storage
                       |                      |
+----------------------v------+     +---------v-----------------+
| SQLite (local development)  |     | Original uploaded bytes   |
| PostgreSQL (deployment)     |     | Per-evidence storage      |
| Cases, evidence, events,    |     | SHA-256 verification      |
| entities, findings, audit   |     +---------------------------+
+-----------------------------+
```

### Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React, TypeScript, Vite | Investigation interface and interactive views |
| Styling / UI | Tailwind CSS and reusable React components | Responsive layout and consistent UI |
| Backend | Python, FastAPI, Pydantic | REST API, validation, and application workflows |
| Persistence | SQLAlchemy 2.x, Alembic | ORM models and schema migrations |
| Database | SQLite / PostgreSQL | Investigation and analysis records |
| Timeline / parsing | Python parsing and timestamp utilities | Multi-format ingestion and normalization |
| PDF reporting | ReportLab | Downloadable investigation reports |
| Testing | Pytest, HTTPX, TypeScript compiler, Vite build | Backend and frontend verification |
| Deployment | Render; PostgreSQL-compatible hosted database | Public app and API hosting |

---

## 6. Main data concepts

| Concept | Meaning |
|---|---|
| **Investigation Case** | A workspace that groups evidence and all derived investigation records. |
| **Evidence File** | An uploaded source file with metadata, storage reference, and integrity hash. |
| **Field Mapping** | The investigator-confirmed relationship between source columns and normalized event fields. |
| **Event** | A parsed activity record linked to its source evidence and original record position. |
| **Entity** | An observed identifier such as an account, IP address, device, or transaction reference. |
| **EventEntity** | The link between an event and an entity observed in that event. |
| **Finding** | A deterministic rule observation with supporting context and investigator review state. |
| **Event Bookmark** | An investigator-selected event with optional notes. |
| **Audit Log** | A record of relevant actions and assumptions made during the investigation. |

---

## 7. API surface

The backend exposes a versioned REST API under `/api/v1`. The interactive Swagger UI is available at [/docs](https://casechronicle.onrender.com/docs).

| Area | Representative endpoint | Purpose |
|---|---|---|
| Health | `GET /api/v1/health` | Service and database health |
| Cases | `GET/POST /api/v1/cases` | Create and list investigations |
| Case details | `GET/PATCH/DELETE /api/v1/cases/{case_id}` | Read, update, and archive a case |
| Evidence | `POST /api/v1/cases/{case_id}/evidence` | Upload source evidence |
| Quick Import | `POST /api/v1/cases/{case_id}/quick-import` | Map, validate, and import evidence |
| Timeline | `GET /api/v1/cases/{case_id}/timeline` | Query normalized events |
| Visuals | `GET /api/v1/cases/{case_id}/timeline/overview` | Timeline overview data |
| Connections | `GET /api/v1/cases/{case_id}/graph` | Entity relationship graph data |
| Story | `GET /api/v1/cases/{case_id}/story` | Heatmap and deterministic narrative |
| Analysis | `POST /api/v1/cases/{case_id}/analyze` | Run deterministic analysis |
| Findings | `GET /api/v1/cases/{case_id}/findings` | Review detected patterns |
| Integrity | `POST /api/v1/cases/{case_id}/evidence/verify` | Re-hash stored evidence |
| Bookmarks | `/api/v1/cases/{case_id}/bookmarks` | Save and manage key events |
| Reports | `GET /api/v1/cases/{case_id}/report` | Generate a PDF report |

The exact request and response schemas are documented in Swagger.

---

## 8. Run locally (Windows PowerShell)

### Prerequisites

- Python 3.11 or newer
- Node.js and npm
- Git

### Recommended: one-command launch

From the repository root:

```powershell
.\run.ps1
```

The launcher checks the local environment, creates missing environment files from examples without overwriting existing ones, applies database migrations, and starts the backend and frontend.

- Frontend: http://127.0.0.1:5173
- Backend: http://127.0.0.1:8000
- Swagger: http://127.0.0.1:8000/docs

To run prerequisite and migration checks without starting the servers:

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

If you use a hosted database or external storage, configure the corresponding environment variables in your local environment. Never commit real credentials or secret keys.

---

## 9. Demo evidence

All committed sample records are fictional. The sample uses documentation-only IP ranges such as `192.0.2.x`, `198.51.100.x`, and `203.0.113.x`.

### Main one-click scenario

| File | What it demonstrates |
|---|---|
| `story_auth_sessions.csv` | Authentication activity with explicit timezone offsets |
| `story_file_activity_naive.csv` | Naive local timestamps, timezone confirmation, and records needing attention |
| `story_unix_transactions.csv` | Unix epoch seconds and cross-file duplicate candidates |
| `story_network_proxy.jsonl` | Nested JSONL proxy records and malformed-line handling |

The combined scenario is designed to demonstrate:

- 4 evidence files in multiple formats
- 23 usable timeline events
- 3 records needing attention
- Cross-source entities and relationships
- Duplicate candidate grouping
- All 8 pattern rules (R1–R8)

Additional fixtures:

- `casechronicle_full_demo.json`
- `login_activity.csv`
- `network_activity.json`
- `quality_test.csv`

---

## 10. Testing and engineering checks

### Backend tests

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

### Frontend type check and production build

```powershell
cd frontend
npx tsc -b
npm run build
```

### Continuous integration

GitHub Actions is configured in `.github/workflows/ci.yml` to run the backend test suite and frontend type/build checks.

### Controlled integrity demonstration

`scripts/tamper_demo.py` provides a controlled tamper-verification drill for the fictional demo case. It uses a backup/restore workflow so the demonstration does not intentionally modify a user's investigation.

### Synthetic scale check

`scripts/generate_large_dataset.py` can generate a 50,000-row synthetic CSV in an isolated temporary workspace and exercise parsing, Quick Import, timeline queries, and the disclosed visual overview cap.

```powershell
python scripts\generate_large_dataset.py --benchmark
```

The scale utility is a local engineering check, not a claim of production throughput or a formal performance benchmark.

---

## 11. Design principles and limitations

### What CaseChronicle is designed to do

- Preserve the source bytes used for an investigation.
- Make timestamp transformations and import assumptions visible.
- Keep problematic records available for human review.
- Make findings traceable to underlying events.
- Distinguish observed patterns from conclusions.
- Provide an audit-oriented report of the investigation workflow.

### What CaseChronicle does not claim

- A shared IP address or device does **not** prove a shared human identity.
- A rule trigger is **not** proof of malicious activity, guilt, or intent.
- A duplicate candidate is **not** automatically deleted or treated as confirmed duplication.
- A SHA-256 match is **not** an external trusted timestamp or proof of legal chain of custody.
- The generated story is deterministic and rule-based, not an AI-generated factual conclusion.

### Prototype and security scope

This is a hackathon prototype intended for demonstration with fictional or non-sensitive data. **Authentication, multi-user access control, and role-based permissions are not implemented.** The public demo is therefore open to anyone who can access the application. Do not upload confidential, personal, or operationally sensitive records to the hosted demo.

The prototype does not replace a certified forensic acquisition process, independent evidence custody controls, or professional legal/forensic review.

---

## 12. Repository structure

```text
casechronicle/
├── backend/
│   ├── app/
│   │   ├── api/v1/routes/       # FastAPI route handlers
│   │   ├── core/                # Configuration and database setup
│   │   ├── models/              # SQLAlchemy data models
│   │   ├── schemas/             # Pydantic request/response schemas
│   │   └── services/            # Import, timeline, analysis, storage, reports
│   ├── alembic/                 # Database migrations
│   └── tests/                   # Backend regression tests
├── frontend/
│   └── src/
│       ├── components/          # Reusable UI components
│       ├── layouts/             # Application layout
│       ├── pages/               # Landing, dashboard, cases, workspace
│       ├── services/             # API clients
│       └── types/               # TypeScript domain types
├── demo-evidence/               # Fictional sample datasets
├── scripts/                     # Demo and scale utilities
├── .github/workflows/           # CI configuration
├── DECISIONS.md                 # Architecture and implementation decisions
├── PLAN.md                      # Project plan
├── run.ps1                      # Local setup and launch
└── README.md
```

---

## 13. Why this approach matters

Digital investigations need more than a visually appealing timeline. They need a way to understand where each event came from, what transformations were applied, which records could not be interpreted safely, and why a pattern was flagged.

CaseChronicle brings those pieces into one workflow: **preserved inputs, transparent normalization, traceable events, explainable rules, human review, and documented outputs.**

**The goal is not to decide what happened on behalf of an investigator. The goal is to help an investigator see the available evidence clearly enough to ask better questions.**
