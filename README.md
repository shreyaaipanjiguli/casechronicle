# CaseChronicle        

https://casechronicle-frontend.onrender.com/

> **"From scattered digital records to one clear investigation timeline."**
>
> *Understand your digital evidence. See what happened, when it happened, and which records are connected — without losing sight of the original evidence.*

CaseChronicle is a ForensicTech investigation workspace built for **Hackday 2.0** (**FOR02 — Digital Crime Timeline Reconstructor**). It helps both first-time investigators and technical analysts turn scattered log exports (`CSV`, semicolon-CSV, `TSV`, `JSON`, `JSONL`) into a traceable, timezone-normalized chronological timeline, explore connections visually, detect deterministic patterns, bookmark key events, verify stored file integrity, and export PDF investigation reports.

---

## Problem & Solution

During an incident or digital inquiry, activity is spread across separate exports—authentication logs, file access logs, gateway/transaction exports, and proxy logs—often with inconsistent column names, mixed timezones, naive clocks, Unix epoch numbers, malformed rows, and repeated records.

CaseChronicle brings these files into one deterministic workspace where every normalized event stays linked back to its preserved raw file bytes and exact source record number.

---

## Key Implemented Capabilities

### 1. Beginner-Friendly Guided Workflow & Simple / Expert Mode
- **Quick Import (`POST /api/v1/cases/{case_id}/quick-import`):** Drag-and-drop multi-file intake that auto-accepts high-confidence field matches and asks only genuinely needed questions (unknown timestamp column, naive-timestamp source timezone, or Unix epoch unit). Every automatic assumption is shown on screen, written to `AuditLog`, and included in PDF exports.
- **One-Click Fictional Demo (`POST /api/v1/demo/load`):** Loads committed fictional demo files (`demo-evidence/story_*`) through the real upload, Quick Import, and analysis pipelines (reusing an active demo case unless `force_new=true`).
- **Simple / Expert Toggle & Onboarding:** Persistent `Simple` vs `Expert` interface mode, plain-language `glossary.ts` definitions + `InfoTip` tooltips, collapsible *"What am I looking at?"* tab guides, persistent 5-step progress tracker, and a 4-step walkthrough tour.

### 2. Evidence Intake, Preservation & Multi-Format Parsing
- **Supported Input Formats:** Standard comma-separated `.csv`, semicolon-delimited `.csv`, tab-separated `.tsv`, JSON arrays/objects (including nested objects flattened with dotted keys), and `.jsonl` (newline-delimited JSON).
- **Byte-Level Preservation & SHA-256:** Uploaded bytes are saved untouched under UUID-scoped private storage (`backend/uploads/`) with exact pre-parse SHA-256 hashing.
- **Bulk Integrity Verification (`POST /api/v1/cases/{case_id}/evidence/verify`):** Re-hashes stored files on demand (`OK`, `MISMATCH`, `MISSING`) and logs results to `AuditLog`.
- **Non-Destructive Timezone Normalization:** Supports ISO 8601, common date/time formats, explicit offsets, selected naive timezones (`zoneinfo`), explicit DST ambiguity/nonexistence detection, confirmed Unix epoch seconds/milliseconds, and explicit investigator clock-offset correction (`clock_offset_seconds`) while preserving `raw_timestamp`.

### 3. Visual Investigation Overview
- **Chronological Swimlane Timeline (`GET /api/v1/cases/{case_id}/timeline/overview`):** Interactive SVG swimlanes grouped by User/Account, IP Address, Device, or Source File with UTC / Case-Local display toggle, long quiet-gap markers, cross-source indicators, and server-side 5,000-event cap with explicit truncation disclosure.
- **Activity Heatmap & Deterministic Story View (`GET /api/v1/cases/{case_id}/story`):** Date × Hour UTC activity intensity matrix plus rule-based session narrative paragraphs (split at 30-minute gaps) linking each sentence directly to underlying event IDs without AI inference.
- **Connection Graph (`GET /api/v1/cases/{case_id}/graph`):** Deterministic 3-column SVG relationship map (Users -> IPs -> Devices/Transactions) built from exact `Entity`/`EventEntity` links, initially showing top 60 nodes with a *Show More* toggle and explicit non-identity disclaimer.

### 4. Deterministic Pattern Detection, Deduplication & Investigator Tools
- **8 Configurable Pattern Rules (`R1`–`R8`):**
  - `R1` Many addresses (3+ distinct IPs within 30m)
  - `R2` Shared device (2+ accounts on one device within 30m)
  - `R3` Transaction without login (4h lookback)
  - `R4` Activity after logout
  - `R5` Activity burst (8+ events in 5m)
  - `R6` Quiet gap (2h+ pause)
  - `R7` Outside working hours (configurable start/end hours in case timezone)
  - `R8` Access then download (within 15m)
  Thresholds are configurable per case via `GET`/`PUT /api/v1/cases/{case_id}/rule-settings`, and investigator review statuses (`open`, `verified`, `needs_follow_up`, `dismissed`) plus notes persist across re-runs.
- **Non-Destructive Duplicate Detection:** Flags duplicate candidates matching normalized UTC timestamp, event type, and core identifiers without deleting source records.
- **Quarantine & Source Inspection:** Invalid/missing/ambiguous timestamps and malformed CSV/JSONL rows are quarantined in **Records Needing Attention** (`/invalid-records`), never silently dropped. Any timeline event opens **Inspect Raw Record** (`/events/{event_id}/raw`) showing original fields directly from preserved bytes.
- **Key Events, Quick Filters & Exports:** Event bookmarking with investigator notes (`/bookmarks`), quick chips (*Cross-Source*, *Flagged by Rule*, *Bookmarked*, *Duplicates*), filtered CSV/JSON timeline downloads (`/timeline/export`), and dual-mode ReportLab PDF reports (`report_mode=full|short`) featuring cover metadata, TOC, executive/overview metrics, activity-by-hour chart, evidence hashes, methodology & import assumptions, timeline, correlations, duplicates, findings + notes, quarantined quality breakdown, integrity check summary, audit log, and plain-language glossary.

---

## Architecture Overview

```text
+-------------------------------------------------------------------------+
|                    React + TypeScript + Vite Frontend                   |
|  Landing | Dashboard | Cases | Workspace (Overview, Quick Import, Map,  |
|  Timeline + SVG Swimlane/Graph/Heatmap, Key Events, Insights, Reports)  |
+------------------------------------+------------------------------------+
                                     | Axios (/api/v1 JSON + Blob)
+------------------------------------v------------------------------------+
|                         FastAPI Backend (/api/v1)                       |
|  Routes: cases, evidence, quick_import, timeline, visuals, analysis,    |
|          tools (bookmarks/verify/export), reports, health               |
|  Services: parsing | mapping | timestamp | quick_import | demo |        |
|            timeline | visuals | analysis + rules(R1-R8) | tools | pdf   |
+------------------+-----------------------------------+------------------+
                   | SQLAlchemy 2.x + Alembic          | Private FS
+------------------v------------------+      +---------v------------------+
|   SQLite (dev) / PostgreSQL-ready   |      |  backend/uploads/<case>/   |
| Cases, Evidence, Mappings, Events,  |      |  Immutable Raw File Bytes  |
| Entities, Findings, Bookmarks, Audit|      |  (SHA-256 Verified)        |
+-------------------------------------+      +----------------------------+
```

---

## Quick Start (Windows PowerShell)

### One-Command Launch

From the repository root:

```powershell
.\run.ps1
```

This checks Python `.venv` and Node/npm dependencies, creates missing `.env` files from `.env.example` (without overwriting existing `.env` files), applies Alembic migrations (`alembic upgrade head`), and launches both servers:
- **App URL:** `http://127.0.0.1:5173`
- **Swagger API Docs:** `http://127.0.0.1:8000/docs`
- **Health Endpoint:** `http://127.0.0.1:8000/api/v1/health`

To run prerequisite & database migration checks only without starting servers:

```powershell
.\run.ps1 -CheckOnly
```

### Manual Setup (Backend + Frontend)

**Backend (`127.0.0.1:8000`):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Frontend (`127.0.0.1:5173`):**
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

---

## Fictional Demo Datasets (`demo-evidence/`)

All committed demo datasets contain strictly fictional accounts and documentation-only IP addresses (`192.0.2.x`, `198.51.100.x`, `203.0.113.x`):

- **One-Click Demo (`story_*` 4-file multi-format scenario):**
  - `demo-evidence/story_auth_sessions.csv` — ISO+offset authentication logs triggering `R1`, `R2`, `R4`, `R5`, `R6`, `R7`.
  - `demo-evidence/story_file_activity_naive.csv` — Naive local IST timestamps triggering Quick Import timezone confirmation, `R8`, plus 1 missing and 1 invalid timestamp quarantined for review.
  - `demo-evidence/story_unix_transactions.csv` — Unix epoch seconds triggering unit confirmation, `R3`, and a cross-file duplicate candidate.
  - `demo-evidence/story_network_proxy.jsonl` — Nested JSONL proxy records plus 1 malformed line quarantined for review.
  - Combined outcome via `POST /api/v1/demo/load`: **4 files**, **23 usable timeline events**, **3 quarantined records needing attention**, cross-source entities, duplicate candidate grouping, and all **8 rules (`R1`–`R8`)** triggered.
- **Additional Reference Fixtures:**
  - `demo-evidence/casechronicle_full_demo.json` — 18 records (`16` usable, `2` needing attention: `FULL016` missing timestamp, `FULL017` invalid timestamp).
  - `demo-evidence/login_activity.csv`, `demo-evidence/network_activity.json`, `demo-evidence/quality_test.csv` — 20 records total (`18` usable, `2` needing attention).

---

## Verification, CI & Synthetic Scale Utilities

- **Automated Backend Suite (`45` tests):**
  ```powershell
  cd backend
  .\.venv\Scripts\pytest.exe -v
  ```
- **Frontend TypeScript Check & Production Build:**
  ```powershell
  cd frontend
  npx tsc -b
  npm run build
  ```
- **GitHub Actions CI:** Configured in `.github/workflows/ci.yml` to run backend `pytest -v` and frontend `npx tsc -b` + `npm run build`.
- **Controlled Demo Tamper Drill (`scripts/tamper_demo.py`):** Safely simulates file modification on the fictional demo case with `.demo_bak` backup/restore so investigators can verify `POST /api/v1/cases/{case_id}/evidence/verify` mismatch detection and PDF disclosure without touching user cases.
- **50,000-Record Isolated Scale Check (`scripts/generate_large_dataset.py`):**
  ```powershell
  backend\.venv\Scripts\python.exe scripts\generate_large_dataset.py --benchmark
  ```
  Generates a 50,000-row CSV (`4.08 MB`, under the 10 MB upload limit) in an isolated temp directory and verifies upload parsing, Quick Import, paginated `/timeline` queries, and the `/timeline/overview` 5,000-event cap (`is_truncated=True`) without modifying `backend/casechronicle.db`.

---

## Evidence Integrity Principles & Prototype Limitations

- **No silent drops:** Unparseable lines and missing/invalid/ambiguous timestamps remain preserved in **Records Needing Attention**.
- **Byte preservation & hashes:** Original bytes are never altered; SHA-256 verifies stored file integrity inside CaseChronicle and does **not** prove external legal authenticity or chain of custody.
- **Epistemic honesty:** Exact identifier matches are correlation leads, **not** proof of shared human identity or intent; pattern rules (`R1`–`R8`) surface observations to review, **not** proof of wrongdoing.
- **Prototype scope:** Uses local SQLite by default and does not include multi-user authentication, RBAC, or external RFC 3161 trusted timestamping authorities.
