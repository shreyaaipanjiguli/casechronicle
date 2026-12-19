# CaseChronicle — Engineering & Product Plan

**Tagline:** *"Turn scattered digital records into one clear, traceable investigation timeline."*  
**Problem Statement:** FOR02 — Digital Crime Timeline Reconstructor (ForensicTech)  
**Hackathon:** Hackday 2.0

---

## 1. Product Requirements

CaseChronicle enables investigators and analysts to ingest heterogeneous digital record exports (CSV and JSON), preserve original evidence bytes and raw records without silent mutation, normalize timestamps across timezones, correlate events by exact shared identifiers, surface data-quality findings and deterministic duplicates, review investigation findings, and export traceable PDF investigation reports.

### Core Capabilities (Full Target Scope)
1. **Case Management:** Create, list, inspect, and manage `InvestigationCase` workspaces with timezone preferences and metadata.
2. **Multi-File Evidence Ingestion & Preservation:** Upload multiple CSV and JSON files per case; validate extensions/sizes/structure; compute SHA-256 over exact uploaded bytes; store original files immutably under case-scoped storage.
3. **Automatic Field Detection & Manual Field Mapping:** Inspect headers/keys and sample values; propose field mappings (timestamp, event type, actor/identifier, target, source, description, timezone); allow analyst override and persistence via `FieldMapping`.
4. **Timezone-Aware Timestamp Normalization & Invalid-Record Reporting:** Parse timestamps using `python-dateutil` and explicit source timezone rules; convert to canonical UTC while preserving the original raw timestamp string; quarantine and report unparseable/invalid records rather than dropping them.
5. **Unified Chronological Timeline & Source Inspection:** Render events in UTC (or case display timezone) with filters (source file, event type, entity/identifier, time window, review status) and one-click drill-down to the exact raw source record.
6. **Exact Identifier-Based Correlation & Entity Linking:** Group and link events sharing exact normalized identifiers (e.g., IP address, email, account ID, device ID, phone number) into `Entity` records without making probabilistic identity claims.
7. **Deterministic Duplicate Detection:** Identify exact or rule-defined duplicate events (same canonical timestamp, source type, and normalized payload/identifier signature) and flag them for review—never auto-deleting records.
8. **Data-Quality Findings & Review Workflow:** Automatically generate `Finding` entries for timestamp anomalies, missing fields, timezone ambiguities, duplicates, and correlation clusters; support investigator review status (`open`, `verified`, `dismissed`, `needs_follow_up`) and notes.
9. **PDF Investigation Reports:** Generate structured, traceable ReportLab PDF reports containing case summary, evidence manifest (filenames + SHA-256 hashes), timeline summary, findings, and prototype caveats.
10. **Audit History:** Append-only `AuditLog` tracking case creation, file uploads, mapping changes, normalization runs, finding reviews, and report exports.

### Non-Negotiable Evidence Integrity Rules
- Never silently discard invalid evidence records.
- Always preserve original raw timestamp values alongside normalized UTC timestamps.
- Keep original raw evidence files and raw record snapshots separate from derived `Event` data.
- Never claim shared identifiers prove real-world identity or attribution.
- Never automatically delete duplicate events.
- Calculate SHA-256 directly from original uploaded bytes before parsing.
- Never claim file hashing proves legal authenticity or chain-of-custody outside CaseChronicle.
- Clearly document prototype limitations in UI and exported PDF reports.

---

## 2. System Architecture

CaseChronicle uses a modular client-server architecture:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    React + TypeScript + Vite Frontend                   │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐  ┌───────────────────┐ │
│  │  Landing   │  │ Dashboard  │  │   Cases    │  │ Case Workspace    │ │
│  │   Page     │  │ (Live API) │  │ Directory  │  │ (Future Phases)   │ │
│  └─────┬──────┘  └─────┬──────┘  └─────┬──────┘  └─────────┬─────────┘ │
│        └───────────────┴───────────────┴───────────────────┘           │
│                                  │ Axios (/api/v1)                      │
└──────────────────────────────────┼──────────────────────────────────────┘
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                      FastAPI Backend (/api/v1)                          │
│  ┌──────────────┐   ┌────────────────────┐   ┌───────────────────────┐ │
│  │ API Routes   │──▶│  Service Layer     │──▶│  SQLAlchemy ORM       │ │
│  │ (v1 router)  │   │  (Ingestion, Hash, │   │  (SQLite dev /        │ │
│  │              │   │   Parse, Correlate,│   │   PostgreSQL ready)   │ │
│  │              │   │   Findings, PDF)   │   └───────────┬───────────┘ │
│  └──────────────┘   └─────────┬──────────┘               │             │
│                               ▼                          ▼             │
│                    ┌────────────────────┐     ┌─────────────────────┐  │
│                    │ Immutable Uploads  │     │  Alembic Migrations │  │
│                    │ (SHA-256 verified) │     │  & AuditLog Store   │  │
│                    └────────────────────┘     └─────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

- **No external AI APIs:** All parsing, field detection, timestamp normalization, duplicate detection, and correlation are deterministic and reproducible.
- **Separation of Concerns:** Routes handle HTTP validation and serialization; services hold domain logic; models define persistence; schemas enforce API contracts.

---

## 3. Database Design

SQLAlchemy 2.x declarative models with UUID primary keys (stored portably across SQLite and PostgreSQL via dialect-agnostic `Uuid` / `CHAR(36)`-compatible UUID type) and UTC `DateTime(timezone=True)` timestamps.

### Entities
1. **`investigation_cases` (`InvestigationCase`)**
   - `id` (UUID, PK), `case_number` (String, unique, indexed), `title` (String), `description` (Text, nullable), `status` (String: `open` | `in_review` | `closed`), `default_timezone` (String, default `UTC`), `created_at`, `updated_at`.
2. **`evidence_files` (`EvidenceFile`)**
   - `id` (UUID, PK), `case_id` (UUID, FK -> `investigation_cases.id`), `original_filename` (String), `stored_path` (String), `file_format` (String: `csv` | `json`), `file_size_bytes` (BigInteger), `sha256_hash` (String(64), indexed), `upload_status` (String), `total_records` (Integer), `valid_records` (Integer), `invalid_records` (Integer), `uploaded_at`.
3. **`field_mappings` (`FieldMapping`)**
   - `id` (UUID, PK), `evidence_file_id` (UUID, FK -> `evidence_files.id`), `mapping_json` (JSON), `detected_headers_json` (JSON), `source_timezone` (String), `is_confirmed` (Boolean), `created_at`, `updated_at`.
4. **`events` (`Event`)**
   - `id` (UUID, PK), `case_id` (UUID, FK), `evidence_file_id` (UUID, FK), `record_index` (Integer), `raw_timestamp` (String), `normalized_timestamp_utc` (DateTime(timezone=True), indexed, nullable if invalid), `parse_status` (String: `valid` | `invalid_timestamp` | `invalid_record`), `parse_error` (Text, nullable), `event_type` (String, nullable), `actor_identifier` (String, nullable), `target_identifier` (String, nullable), `summary` (Text, nullable), `raw_record_json` (JSON), `duplicate_group_id` (String, nullable, indexed), `created_at`.
5. **`entities` (`Entity`) & `event_entities` (`EventEntity`)**
   - `Entity`: `id` (UUID, PK), `case_id` (UUID, FK), `entity_type` (String: `user` | `target` | `ip` | `device` | `transaction`), `identifier_value` (String, indexed), `display_label` (String, nullable), `event_count` (Integer), `first_seen_utc` (DateTime(timezone=True), nullable), `last_seen_utc` (DateTime(timezone=True), nullable), `created_at`.
   - `EventEntity`: `id` (UUID, PK), `case_id` (UUID, FK), `entity_id` (UUID, FK), `event_id` (UUID, FK), `role` (String), `created_at`.
6. **`findings` (`Finding`)**
   - `id` (UUID, PK), `case_id` (UUID, FK), `evidence_file_id` (UUID, FK, nullable), `event_id` (UUID, FK, nullable), `finding_type` (String: `invalid_timestamp` | `duplicate_event` | `missing_field` | `shared_identifier_cluster` | `timezone_assumption`), `severity` (String: `info` | `low` | `medium` | `high`), `title` (String), `description` (Text), `review_status` (String: `open` | `verified` | `dismissed` | `needs_follow_up`), `reviewer_notes` (Text, nullable), `created_at`, `updated_at`.
7. **`audit_logs` (`AuditLog`)**
   - `id` (UUID, PK), `case_id` (UUID, FK, nullable), `action` (String, indexed), `actor` (String, default `system`), `entity_type` (String, nullable), `entity_id` (String, nullable), `details_json` (JSON, nullable), `created_at` (indexed).

---

## 4. API Design (`/api/v1`)

### Phase 1–6 (Implemented)
- `GET /api/v1/health` — Returns backend status, version, environment, database connectivity check, and UTC timestamp.
- **Cases:** `POST /api/v1/cases`, `GET /api/v1/cases`, `GET /api/v1/cases/{case_id}`, `PATCH /api/v1/cases/{case_id}`, `DELETE /api/v1/cases/{case_id}` (safe non-destructive archival), `GET /api/v1/cases/{case_id}/audit-logs`.
- **Evidence:** `POST /api/v1/cases/{case_id}/evidence`, `GET /api/v1/cases/{case_id}/evidence`, `GET /api/v1/evidence/{evidence_id}`, `GET /api/v1/evidence/{evidence_id}/preview`.
- **Field Mapping, Validation & Import:** `GET /api/v1/evidence/{evidence_id}/mappings`, `PUT /api/v1/evidence/{evidence_id}/mappings`, `POST /api/v1/evidence/{evidence_id}/validate`, `POST /api/v1/evidence/{evidence_id}/import`.
- **Timeline & Source Inspection:** `GET /api/v1/cases/{case_id}/timeline`, `GET /api/v1/cases/{case_id}/invalid-records`, `GET /api/v1/events/{event_id}`, `GET /api/v1/events/{event_id}/raw`.
- **Correlation & Findings:** `POST /api/v1/cases/{case_id}/analyze`, `POST /api/v1/cases/{case_id}/correlate`, `GET /api/v1/cases/{case_id}/entities`, `GET /api/v1/entities/{entity_id}`, `GET /api/v1/cases/{case_id}/findings`, `PATCH /api/v1/findings/{finding_id}`.
- **Reports:** `POST /api/v1/cases/{case_id}/reports/pdf` (ReportLab PDF investigation report export covering sections A–K with explicit truncation disclosure and prototype disclaimer).
- OpenAPI / Swagger UI at `/docs` and ReDoc at `/redoc`.

---

## 5. Frontend Page & Component Plan

### Phase 1 (Implemented)
- **Layout:** `AppLayout` with `Sidebar`, `TopBar` (displaying live backend connection indicator), and responsive mobile navigation drawer.
- **Pages:**
  - `LandingPage` (`/`) — Product introduction, evidence integrity principles, and quick entry into the workspace.
  - `DashboardPage` (`/dashboard`) — Live backend status panel and genuine empty states (zero fabricated metrics).
  - `CasesPage` (`/cases`) — Case directory shell with genuine empty state and readiness indicators for upcoming Phase 2 case creation.
  - `NotFoundPage` (`*`) — Clean 404 navigation recovery.
- **Shared Components:** `StatusBadge`, `ConnectionStatusBanner`, `EmptyState`, `Card`.

### Phase 2+ (Planned)
- `CaseWorkspacePage` (`/cases/:caseId`) with sub-views: Evidence Intake, Field Mapper, Unified Timeline, Invalid Records Drawer, Entities & Correlations, Findings Review, Audit Trail, and PDF Export modal.
- `RawRecordInspector` drawer displaying untouched JSON + raw timestamp + SHA-256 source reference.

---

## 6. Backend Module Plan

```
backend/
  app/
    main.py              # FastAPI app factory, CORS, lifespan, exception handlers
    core/
      config.py          # Pydantic settings (.env support)
      database.py        # SQLAlchemy engine, SessionLocal, Base, get_db, init_db
      exceptions.py      # Centralized API error schemas and handlers
    api/
      v1/
        router.py        # /api/v1 router aggregator
        routes/
          health.py      # GET /api/v1/health
    models/
      base.py            # TimestampMixin, UUID primary key helpers
      case.py            # InvestigationCase
      evidence.py        # EvidenceFile
      mapping.py         # FieldMapping
      event.py           # Event
      entity.py          # Entity
      finding.py         # Finding
      audit.py           # AuditLog
    schemas/
      health.py          # HealthResponse
    services/            # Domain services (health check now; ingestion/normalization/etc. in P2+)
    utils/               # Hashing, timestamp helpers (Phase 2+)
  alembic/               # Alembic migration environment
  tests/                 # Pytest unit & integration tests
```

---

## 7. Testing Strategy

- **Backend (`pytest`):**
  - Phase 1: Health endpoint contract & DB connectivity check, application configuration loading, database schema initialization across all 7 entities, foreign key and constraint sanity.
  - Phase 2+: SHA-256 byte-exact hashing tests, CSV/JSON ingestion with malformed rows, timezone normalization edge cases (DST, offset-naive vs offset-aware), invalid record preservation, deterministic duplicate grouping, exact identifier correlation (asserting non-identity-proof labeling), PDF generation smoke tests, and audit log immutability.
- **Frontend (`tsc`, `vite build`, component tests in later phases):**
  - Phase 1: Strict TypeScript compilation (`tsc -b`), production bundle build (`vite build`), real backend health check handling (loading, connected, failed/offline).

---

## 8. Security & Evidence-Integrity Requirements

1. **Byte-Exact Preservation:** Uploaded files are streamed/read once, hashed (`hashlib.sha256`), and saved with UUID-prefixed filenames outside the public web root (`backend/uploads/`), preventing path traversal and overwriting.
2. **Input Validation & Limits:** Enforce allowed extensions (`.csv`, `.json`), maximum upload size limits, and safe CSV/JSON parsing without `eval` or arbitrary code execution.
3. **CORS & Environment Isolation:** Restrict CORS origins to configured local frontend URLs (`127.0.0.1:5173`, `localhost:5173`); keep `.env` secrets and local DBs out of Git.
4. **Traceability & Epistemic Honesty:** Every `Event` stores `evidence_file_id`, `record_index`, `raw_timestamp`, and `raw_record_json`. Correlations explicitly state "shared exact identifier" rather than "same person".
5. **Prototype Caveats:** Documented in README, UI, and reports: SQLite local storage without hardware HSM signing or court-certified chain-of-custody custody logs; authentication/RBAC deferred unless prioritized.

---

## 9. 24-Hour Implementation Roadmap & Priorities

| Priority | Phase | Scope | Window |
| :--- | :--- | :--- | :--- |
| **P0** | Phase 0 & 1 | Audit, Docs, Modular FastAPI + SQLAlchemy + Alembic + React/TS/Tailwind foundation, Health check integration | Hours 0–3 |
| **P0** | Phase 2 | Case CRUD, Multi-file CSV/JSON upload, SHA-256 hashing, raw file preservation, AuditLog entries | Hours 3–7 |
| **P0** | Phase 3 | Auto field detection, manual mapping UI/API, timezone-aware normalization, invalid-record reporting | Hours 7–12 |
| **P0** | Phase 4 | Unified chronological timeline UI, filtering, raw source-record inspector | Hours 12–16 |
| **P1** | Phase 5 | Exact identifier correlation (`Entity`), deterministic duplicate detection, data-quality `Finding` generator | Hours 16–20 |
| **P1** | Phase 6 | Investigator review workflow for findings, ReportLab PDF report export, audit history UI | Hours 20–22.5 |
| **P2** | Phase 7 | End-to-end QA with realistic forensic sample datasets, polish, demo script & final verification | Hours 22.5–24 |

---

## 10. Acceptance Criteria

### Phase 0 & Phase 1 (Completed)
- [x] Repository audited with zero destructive modifications.
- [x] `PLAN.md`, `DECISIONS.md`, `README.md`, `.gitignore`, and `.env.example` files created and accurate.
- [x] FastAPI backend runs on `127.0.0.1:8000`, exposes `/api/v1/health` and Swagger `/docs`.
- [x] SQLAlchemy initializes all 7 core tables in SQLite and is configurable for PostgreSQL.
- [x] Alembic is configured and ready for migrations.
- [x] React + Vite + Tailwind frontend runs on `127.0.0.1:5173` with Landing, Dashboard, Cases, and Not Found pages.
- [x] Dashboard queries real `GET /api/v1/health` via Axios and shows genuine empty states without fake data.
- [x] `pytest`, `tsc`, and `vite build` pass after final edits.

### Phase 2 & Phase 3 (Completed)
- [x] Case management CRUD + safe non-destructive archival (`DELETE /api/v1/cases/{case_id}`) + AuditLog recording.
- [x] Multi-file CSV/JSON evidence upload (10 MB/file max, 20 files/case max) with SHA-256 over exact uploaded bytes and immutable storage.
- [x] Modular CSV/JSON parsing (UTF-8/BOM, arrays, single objects, structural error preservation) + live preview endpoint.
- [x] Deterministic synonym-based field detection with reasons/unverified flags, manual mapping & validation, and cross-file reusable hints.
- [x] `zoneinfo` (`tzdata`) + `python-dateutil` timestamp normalization with explicit naive-timezone enforcement, ambiguous/nonexistent DST detection, dry-run validation summary, and idempotent transactional import.
- [x] Interactive frontend Case Workspace covering Upload -> Preview -> Map -> Timezone -> Validate -> Import -> Audit Log.

### Phase 4 & Phase 5 (Completed)
- [x] Unified UTC chronological timeline (`GET /api/v1/cases/{case_id}/timeline`) with ASC/DESC sorting, pagination, search, evidence/event-type/identifier/date-range/duplicate filters.
- [x] Scoped event detail (`GET /api/v1/events/{event_id}`) and untouched raw source inspection (`GET /api/v1/events/{event_id}/raw`) verified directly against preserved file SHA-256 on disk.
- [x] Quarantined invalid records view (`GET /api/v1/cases/{case_id}/invalid-records`) with failure breakdown and raw JSON drilldown.
- [x] Exact identifier correlation (`Entity` + `EventEntity`) and deterministic duplicate detection (`DUP-*` group IDs without deleting records).
- [x] Explainable findings generation and investigator review workflow (`PATCH /api/v1/findings/{finding_id}`) preserving review statuses and notes idempotently across re-runs.
- [x] Integrated Case Workspace tabs for Evidence, Timeline, Invalid Records, Correlations & Findings, and Audit Log.

### Phase 6 (Completed)
- [x] ReportLab PDF investigation report generation (`POST /api/v1/cases/{case_id}/reports/pdf`) grounded strictly in real database queries across Sections A–K (Cover, Overview, Evidence Inventory, Methodology, Unified Timeline with truncation disclosure, Correlations, Duplicate Events, Findings & Review, Data Quality & Limitations, Sanitized Audit History, and Disclaimer).
- [x] `report_pdf_generated` audit trail recording without leaking secrets or internal storage paths.
- [x] Frontend `Export PDF Report` action in `CaseWorkspacePage` with browser file download and status feedback.

### Phase 7 — Beginner-Friendly UI/UX Transformation (Completed)
- [x] Plain-English product identity ("Understand your digital evidence. One clear story at a time.") across a light SaaS palette (white/slate surfaces with blue, violet, teal, and coral accents).
- [x] Redesigned `LandingPage`, `DashboardPage`, `CasesPage`, `HowItWorksPage`, `AppLayout`, and `CaseFormModal` with beginner onboarding, SVG workflow illustration, and functional `Explore Demo` workflow (`demoService.ts`) backed by real case creation & evidence upload APIs.
- [x] Redesigned `CaseWorkspacePage` with 7 clear tabs (`Overview` with 5-step live progress tracker + Next Recommended Action, `Uploaded Files` with drag-and-drop intake + expandable SHA-256 fingerprint, `Timeline`, `Connections & Insights`, `Records Needing Attention`, `Activity History`, and `Reports`).
- [x] Redesigned `EvidencePipelinePanel`, `TimelinePanel` (visual chronological event cards + friendly activity filters + `activity_category` backend filter), `InvalidRecordsPanel`, `CorrelationFindingsPanel` (3 plain-English categories + review/notes workflow), and `RawEventInspectorModal`, plus optional backend sample value previews (`FieldMappingResponse.sample_values`), case summary metrics (`CaseResponse`), and plain-English ReportLab PDF headers.

---

## 11. Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Ambiguous timestamps without timezone offsets in evidence CSVs | Misordered timeline events | Require explicit source timezone selection in `FieldMapping`; record `timezone_assumption` findings; preserve `raw_timestamp`. |
| Large CSV/JSON files causing slow browser rendering | UI freeze on timeline | Server-side pagination/filtering on `/timeline`; stream/chunk parsing in backend. |
| SQLite file locking under concurrent requests | `database is locked` errors | Enable SQLite WAL/check_same_thread config cleanly in `database.py`; keep DB engine swap-ready for PostgreSQL. |
| Python 3.13 wheel compatibility for newly released libraries | Install failure | Pin stable, tested package versions compatible with Python 3.13 and verify inside `.venv`. |
| Overstating correlation confidence in UI | Misleading forensic conclusions | Enforce neutral terminology ("Shared Identifier Cluster") and epistemic disclaimers across UI and PDF reports. |
