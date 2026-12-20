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
   - `id` (UUID, PK), `case_number` (String, unique, indexed), `title` (String), `description` (Text, nullable), `status` (String: `open` | `in_review` | `closed` | `archived`), `default_timezone` (String, default `UTC`), `created_at`, `updated_at`, `archived_at`.
2. **`evidence_files` (`EvidenceFile`)**
   - `id` (UUID, PK), `case_id` (UUID, FK -> `investigation_cases.id`), `original_filename` (String), `stored_path` (String), `file_format` (String: `csv` | `json`), `file_size_bytes` (BigInteger), `sha256_hash` (String(64), indexed), `upload_status` (String), `total_records` (Integer), `valid_records` (Integer), `invalid_records` (Integer), `uploaded_at`.
3. **`field_mappings` (`FieldMapping`)**
   - `id` (UUID, PK), `evidence_file_id` (UUID, FK -> `evidence_files.id`), `mapping_json` (JSON), `detected_headers_json` (JSON), `suggestions_json` (JSON), `source_timezone` (String, nullable), `timestamp_format` (String: `iso_or_text` | `unix_seconds` | `unix_milliseconds`, nullable), `is_confirmed` (Boolean), `confirmed_at` (DateTime, nullable), `created_at`, `updated_at`.
4. **`events` (`Event`)**
   - `id` (UUID, PK), `case_id` (UUID, FK), `evidence_file_id` (UUID, FK), `record_index` (Integer), `raw_timestamp` (String), `normalized_timestamp_utc` (UTCDateTime, indexed, nullable if invalid), `source_timezone_used` (String, nullable), `timestamp_status` (String: `valid` | `missing` | `invalid` | `timezone_required` | `ambiguous_dst` | `nonexistent_dst`), `parse_status` (String: `valid` | `missing_timestamp` | `invalid_timestamp` | `timezone_required` | `ambiguous_dst` | `nonexistent_dst` | `invalid_record`), `parse_error` (Text, nullable), `event_type` (String, nullable), `actor_identifier` (String, nullable), `target_identifier` (String, nullable), `source_ip` (String, nullable), `device_identifier` (String, nullable), `transaction_id` (String, nullable), `external_event_id` (String, nullable), `summary` (Text, nullable), `raw_record_json` (JSON), `duplicate_group_id` (String, nullable, indexed), `created_at`.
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
- [x] Plain-English product identity across a light SaaS palette, redesigned landing/dashboard/cases/workspace tabs, `demoService.ts`, sample values, and plain-English PDF headers.

### Winning Upgrade Plan — Phased Execution Status
- [x] **Phase A — Audit & Fixes:** Committed `demo-evidence/casechronicle_full_demo.json`, fixed duplicate signature (excluded `external_event_id` so identical cross-row exports like `Q004`/`Q005` group cleanly while `FULL014`/`FULL015` stay distinct), fixed SQLite/browser UTC serialization (`UTCDateTime` TypeDecorator + `parseUtcDate`), added confirmed Unix epoch seconds/ms timestamp normalization (`FieldMapping.timestamp_format` via Alembic `a1b2c3d4e5f6`), and aligned docs/statuses (`30` tests baseline, now `32` tests passing).
- [x] **Phase B — Quick Import & One-Click Demo Loader:** Created `quick_import_service.py`, `POST /api/v1/cases/{case_id}/quick-import`, `QuickImportPanel.tsx`, `TimezonePicker.tsx` ("Where did this happen?" + browser timezone suggestion), `demo_service.py`, and `POST /api/v1/demo/load`, with recorded assumptions surfaced in UI, `AuditLog`, and PDF exports.
- [x] **Phase C — Plain-Language UX & Simple/Expert Mode:** Created `glossary.ts`, `InfoTip.tsx`, `useExpertMode.tsx` (`Simple / Expert` toggle persisted in `localStorage`), `friendlyErrors.ts`, `WhatAmILookingAt.tsx` collapsible guides across every tab, persistent `Upload -> Build timeline -> Explore -> Review -> Export` progress bar, and 4-step `FirstVisitTour.tsx`.
- [x] **Phase D — Visual Investigation Experience:** Created `/cases/{id}/timeline/overview` (capped at 5,000 events with `group_by=user|ip|device|source`, quiet gaps, and date x hour heatmap), `/cases/{id}/graph` (deterministic 3-column identifier graph capped at 60 nodes + Show More + non-identity disclaimer), `/cases/{id}/story` (deterministic session paragraphs grouped by account on 30-min gaps), and integrated `SwimlaneTimeline.tsx`, `ActivityHeatmap.tsx`, `StoryView.tsx`, and `ConnectionGraph.tsx` (`34` tests passing).
- [x] **Phase E — Explainable Pattern Detection:** Created `rules_service.py` with all 8 deterministic rules (`R1` Many addresses, `R2` Shared device, `R3` Transaction without login, `R4` Activity after logout, `R5` Activity burst, `R6` Quiet gap, `R7` Outside working hours, `R8` Access then download), integrated with `_upsert_finding` to preserve review state, added `InvestigationCase.analysis_settings_json` (Alembic `b2c3d4e5f6a7`), `GET`/`PUT /cases/{id}/rule-settings`, `RulesSettingsPanel.tsx`, and 8 focused per-rule backend tests.
- [x] **Phase F — Investigator Tools & PDF Upgrades:** Added clock-offset correction (`FieldMapping.clock_offset_seconds` applied post-UTC conversion while preserving `raw_timestamp`), Key Events / `EventBookmark` (`GET/POST/DELETE /cases/{id}/bookmarks`, `KeyEventsPanel.tsx`, timeline/swimlane star buttons), quick timeline filter chips (`cross_source_only`, `flagged_by_rule_only`, `bookmarked_only`), CSV/JSON filtered exports (`GET /cases/{id}/timeline/export`), bulk integrity verify (`POST /cases/{id}/evidence/verify` + `scripts/tamper_demo.py`), additional formats (`;` CSV delimiter detection, `.tsv`, `.jsonl`, nested JSON dotted flattening), and dual-mode (`full` / `short`) ReportLab PDFs with activity-by-hour `VerticalBarChart`, TOC, bookmarks, integrity summary, and glossary.
- [x] **Phase G — Extended Demo Data, README, Startup, CI & Scale:** Added 4-file multi-format fictional story dataset (`demo-evidence/story_*` triggering `R1`–`R8`, naive & Unix epochs, nested JSONL, cross-source duplicate, and 3 quarantined rows) wired into `/demo/load` + `test_demo_e2e.py`, added `run.ps1`, `.github/workflows/ci.yml`, `scripts/generate_large_dataset.py` (isolated 50k CSV `4.08 MB` benchmark verifying 5,000-event overview cap), accessibility enhancements (`AppLayout.tsx`, `CaseWorkspacePage.tsx`), and upgraded `README.md` (`45` backend pytest tests passing prior to latest modal Escape edits).

---

## PAUSED — RESUME FROM THIS EXACT POINT

> **Checkpoint timestamp:** `2026-12-19 21:44 IST`
> **Git branch:** `main` (uncommitted working-tree changes preserved; no commits or pushes made)
> **Database & uploads:** `backend/casechronicle.db` (`alembic_version = b2c3d4e5f6a7`, `5` cases, `14` evidence files including pre-existing user cases + demo/QA cases) and `backend/uploads/` preserved intact.

### 1. Browser QA Status (`http://127.0.0.1:5180` -> backend `http://127.0.0.1:8010`)
- **All 15 browser QA steps executed & passed (prior to final `Escape`-key edits):**
  1. **Landing page (`/`):** Passed desktop (`1280x800`) and mobile (`390x844`: `375.2px <= 390px`), `0` overflow.
  2. **Try the Demo & Quick Tour:** Passed loading real fictional sample case (`4` files, `23` events, `3` needing attention, `23` findings). Found one modal UX gap: `Escape` key did not dismiss `FirstVisitTour`.
  3. **Dashboard (`/dashboard`) & My Investigations (`/cases`):** Passed desktop and mobile after fix (`375.2px <= 390px`, Recent Investigations cards `309.6px` inside `390px` viewport).
  4. **Investigation Overview tab:** Passed 5-step progress bar, collapsible guide, Story View record links, and `Original Record Details` modal (`role="dialog"`, `aria-modal="true"`).
  5. **Uploaded Files & Quick Import:** Passed `"Verify all files"` (`All 4 file(s) verified OK`), `Preview`, and Quick Import (`casechronicle_full_demo.json` -> `18` checked, `16` ready, `2` needing attention).
  6. **Timeline & Event Details:** Passed search, filters, quick chips, sort toggle, Simple/Expert mode toggle, and Raw Record modal.
  7. **Swimlane Timeline:** Passed all 4 groupings, UTC/IST clock toggle, and desktop/mobile checks. Fixed earlier tick collision and dot occlusion: all 4 X-axis ticks (`MM-DD HH:mm`) had `0` overlap and `>= +8px` right margin in both UTC and `Asia/Kolkata`, and clustered `maya_r` dots staggered vertically (`50%`, `28%`, `72%`) and were individually clickable.
  8. **Activity Heatmap:** Passed 24-hour grid rendering, hover count updates, and mobile containment.
  9. **Connections & Insights:** Passed A/B/C/D rule sections, review note persistence across reload, and mobile containment.
  10. **Connection Graph:** Passed SVG columns, non-identity disclaimer, node click drilldown, and mobile inner `.overflow-x-auto` containment (`309.6px` container).
  11. **Records Needing Attention:** Passed `3` quarantined demo records with plain-English explanations and raw record toggle.
  12. **Key Events & Bookmarks:** Passed starring, note save/persistence across reload, and removal.
  13. **Rules Settings:** Passed R1–R8 threshold update, Save Thresholds, Reset Defaults (`R1=3`), and re-analysis.
  14. **Activity History:** Passed chronological audit log entries and expandable JSON details.
  15. **PDF Reports (`short` & `full`), CSV/JSON Exports, & `CaseFormModal`:** Passed both PDF downloads, CSV/JSON timeline downloads, and `CaseFormModal` `role="dialog"` / Tab focus check (`0` console HUD errors, `0` failed buffered HTTP requests).

### 2. Defects Fixed During QA & Exact Files Modified
1. **Mobile (`390x844`) Horizontal Overflow:** Fixed in `frontend/src/layouts/AppLayout.tsx`, `frontend/src/components/Card.tsx`, `frontend/src/pages/DashboardPage.tsx`, `frontend/src/components/CorrelationFindingsPanel.tsx`, and `frontend/src/pages/CaseWorkspacePage.tsx` (re-verified in browser: `0` overflow at `390x844`).
2. **Swimlane X-Axis Tick Collision & Dot Stacking:** Fixed in `frontend/src/components/SwimlaneTimeline.tsx` (re-verified in browser at `1280x800` and `390x844`).
3. **Modal ARIA Roles & `Escape` Dismissal:** Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby` in `frontend/src/components/RawEventInspectorModal.tsx` and `frontend/src/components/CaseFormModal.tsx` (verified in browser), AND subsequently added `Escape` keydown listeners to `frontend/src/components/FirstVisitTour.tsx`, `frontend/src/components/RawEventInspectorModal.tsx`, and `frontend/src/components/CaseFormModal.tsx`.

### 3. Untested / Remaining Work After Checkpoint
- **Modal `Escape` key re-verification (browser):** Interrupted cleanly on pause before completion — test pressing `Escape` on `FirstVisitTour`, `CaseFormModal`, and `RawEventInspectorModal` in a live browser.
- **Post-final-edit checks (MUST run tomorrow before claiming green):** Re-run `npx tsc -b`, `npm run build` in `frontend/`, and `.\.venv\Scripts\pytest.exe -v` in `backend/` because `FirstVisitTour.tsx`, `RawEventInspectorModal.tsx`, and `CaseFormModal.tsx` were edited after the previous build/test runs.
- **Update `PLAN.md`:** Replace this pause section with final verified results once tomorrow's checks pass.

### 4. Exact Port & Startup State Tomorrow
- **QA temporary servers stopped:** Ports `8010` and `5180` were stopped cleanly.
- **Pre-existing listener noted:** Port `8000` had an older user-started `python` process listening (PID `20064`, left untouched). Port `5173` was free at pause time.
- **How to resume tomorrow (PowerShell from repo root):**
  - If port `8000` is free (stop older PID `20064` if desired): run `.\run.ps1` (starts backend on `127.0.0.1:8000` and frontend on `127.0.0.1:5173`).
  - Or run isolated QA ports without touching `8000`:
    - Terminal 1 (Backend on `8010`): `$env:CORS_ORIGINS="http://127.0.0.1:5180,http://localhost:5180"; cd backend; .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8010`
    - Terminal 2 (Frontend on `5180`): `$env:VITE_API_BASE_URL="http://127.0.0.1:8010/api/v1"; cd frontend; npm run dev -- --host 127.0.0.1 --port 5180`
- **Exact first task tomorrow:** Run `cd frontend; npx tsc -b; npm run build`, verify `Escape` key dismissal on all 3 modals in the browser at `http://127.0.0.1:5180` (or `:5173`), run `cd backend; .\.venv\Scripts\pytest.exe -v`, and record final results in `PLAN.md`.

---

## 11. Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Ambiguous timestamps without timezone offsets in evidence CSVs | Misordered timeline events | Require explicit source timezone selection in `FieldMapping`; record `timezone_assumption` findings; preserve `raw_timestamp`. |
| Large CSV/JSON files causing slow browser rendering | UI freeze on timeline | Server-side pagination/filtering on `/timeline`; stream/chunk parsing in backend. |
| SQLite file locking under concurrent requests | `database is locked` errors | Enable SQLite WAL/check_same_thread config cleanly in `database.py`; keep DB engine swap-ready for PostgreSQL. |
| Python 3.13 wheel compatibility for newly released libraries | Install failure | Pin stable, tested package versions compatible with Python 3.13 and verify inside `.venv`. |
| Overstating correlation confidence in UI | Misleading forensic conclusions | Enforce neutral terminology ("Shared Identifier Cluster") and epistemic disclaimers across UI and PDF reports. |
