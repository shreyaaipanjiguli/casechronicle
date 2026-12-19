# CaseChronicle

> **"Turn scattered digital records into one clear, traceable investigation timeline."**

CaseChronicle is a ForensicTech web application built for **Hackday 2.0** (**FOR02 — Digital Crime Timeline Reconstructor**). It helps investigators ingest multi-source CSV and JSON digital records, preserve raw evidence integrity, normalize timestamps across timezones, surface invalid records and deterministic duplicates, inspect correlations, review findings, and generate traceable PDF investigation reports.

---

## Current Status: Phase 0–6 Complete (Full End-to-End Prototype Including PDF Reports)

### Implemented Functionality (Verified in Phases 1–6)

- **Documentation & Architecture:** [PLAN.md](PLAN.md), [DECISIONS.md](DECISIONS.md), environment templates, and `.gitignore`.
- **Modular FastAPI Backend (`backend/`):**
  - Application configuration (`pydantic-settings`) and environment-driven database setup.
  - SQLAlchemy 2.x database foundation (SQLite dev, PostgreSQL-ready via `DATABASE_URL`) and Alembic migrations (`a0d198a0a337` -> `d5ee08e56cca` -> `c747661eb0b7`).
  - Core ORM models defined across `InvestigationCase`, `EvidenceFile`, `FieldMapping`, `Event`, `Entity`, `EventEntity`, `Finding`, and `AuditLog`.
  - Versioned API router under `/api/v1` with centralized error handling, CORS configuration, and Swagger UI at `/docs`.
  - **Health Check (`GET /api/v1/health`):** Reports live database connectivity, version, and UTC timestamp.
  - **Case Management (`/api/v1/cases`):** Create, list (with real database-derived `evidence_count` and archive filtering), retrieve, edit, non-destructive archive (`DELETE /api/v1/cases/{case_id}`), and per-case `AuditLog` listing (`GET /api/v1/cases/{case_id}/audit-logs`).
  - **Evidence Intake & Preservation (`/api/v1/cases/{case_id}/evidence`, `/api/v1/evidence/{evidence_id}`):** Multi-file CSV/JSON upload (max 10 MB/file, max 20 files/case), extension & content validation, path traversal prevention, UUID-scoped private storage in `backend/uploads/`, exact byte SHA-256 hashing, and `AuditLog` recording.
  - **Parsing, Mapping & Normalization (`/preview`, `/mappings`, `/validate`, `/import`):** Modular CSV/JSON parsing preserving invalid rows, deterministic synonym-based suggestions, manual mapping UI/API, `zoneinfo` + `python-dateutil` normalization, explicit DST/naive-timezone handling, and idempotent event import.
  - **Unified Timeline & Source Traceability (`/timeline`, `/invalid-records`, `/events/{event_id}`, `/events/{event_id}/raw`):** UTC chronological sorting (ASC/DESC), pagination, rich filtering (source file, event type, user, IP, device, transaction, UTC date range, search, duplicate flag), quarantined records breakdown, and SHA-256-verified raw record inspection directly from preserved source files.
  - **Exact Correlation, Duplicates & Findings (`/analyze`, `/correlate`, `/entities`, `/entities/{entity_id}`, `/findings`, `/findings/{finding_id}`):** Deterministic `DUP-*` duplicate flagging without deleting records, exact identifier linking (`Entity`/`EventEntity`) with explicit non-identity-proof disclaimers, explainable data-quality & correlation findings, and persistent investigator review workflow (`open`, `verified`, `needs_follow_up`, `dismissed`).
  - **PDF Investigation Reports (`POST /api/v1/cases/{case_id}/reports/pdf`):** ReportLab PDF generation grounded in live database records across Cover, Overview, Evidence Inventory, Methodology, Unified Timeline (with truncation disclosure), Correlations, Duplicate Events, Findings & Review, Data Quality & Limitations, Sanitized Audit History, and Prototype Disclaimer.
- **React + TypeScript + Vite Frontend (`frontend/`):**
  - Professional light-theme investigation workspace UI (navy/slate/blue palette, Tailwind CSS, Lucide icons) with live backend connection indicator.
  - Pages: Landing (`/`), Dashboard (`/dashboard`), Cases (`/cases`), Case Workspace (`/cases/:caseId`), and Not Found (`*`).
  - Integrated Case Workspace tabs: **Evidence** (Upload -> Preview -> Map -> Timezone -> Validate -> Import), **Timeline** (filters, UTC sorting, Raw Source Inspector modal), **Invalid Records** (breakdown + raw JSON), **Correlations & Findings** (run analysis, entity drilldown, finding review), **Audit Log**, and **Export PDF Report**.
- **Automated Checks:** Backend `pytest` suite (27 tests covering Phases 1–6 including PDF content verification, case isolation, and integrity checks) and frontend TypeScript/Vite build verification.

### Planned / Future Enhancements (Beyond Prototype Scope)

- Multi-user authentication & role-based access control (RBAC).
- PostgreSQL production deployment configuration & external RFC 3161 trusted timestamping.

---

## Evidence Integrity Principles & Prototype Limitations

CaseChronicle is designed around strict forensic-hygiene principles:

- **No silent drops:** Invalid or unparseable records are preserved and surfaced explicitly.
- **Raw preservation:** Original raw timestamp strings and raw JSON source records are stored separately from derived timeline events.
- **SHA-256 on raw bytes:** Hashes are computed over original uploaded bytes prior to parsing.
- **Epistemic honesty:** Shared identifiers (e.g., matching IP or email) indicate correlation, never proof of identity. File hashes verify byte integrity inside CaseChronicle, not legal authenticity or external chain-of-custody.
- **No auto-deletion:** Deterministic duplicates are flagged for analyst review and never deleted automatically.
- **Prototype notice:** This hackathon prototype uses local SQLite storage and lacks multi-user authentication, role-based access control, or cryptographic timestamping authorities.

---

## Project Structure

```text
casechronicle/
├── PLAN.md
├── DECISIONS.md
├── README.md
├── .gitignore
├── backend/
│   ├── alembic/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── utils/
│   │   └── main.py
│   ├── tests/
│   ├── uploads/
│   ├── .env.example
│   ├── alembic.ini
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── components/
    │   ├── hooks/
    │   ├── layouts/
    │   ├── pages/
    │   ├── services/
    │   ├── types/
    │   ├── utils/
    │   ├── App.tsx
    │   └── main.tsx
    ├── .env.example
    ├── index.html
    ├── package.json
    └── vite.config.ts
```

---

## Local Development Setup (Windows PowerShell)

### Prerequisites

- Python 3.13+
- Node.js 24+ and npm 11+

### 1. Backend Setup & Startup (`127.0.0.1:8000`)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- Health endpoint: `http://127.0.0.1:8000/api/v1/health`
- Swagger UI: `http://127.0.0.1:8000/docs`

### 2. Frontend Setup & Startup (`127.0.0.1:5173`)

Open a second PowerShell terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev -- --host 127.0.0.1 --port 5173
```

- Frontend URL: `http://127.0.0.1:5173`

### 3. Running Automated Checks

**Backend tests:**

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pytest
```

**Frontend typecheck & build:**

```powershell
cd frontend
npm run build
```
