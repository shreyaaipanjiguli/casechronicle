# CaseChronicle — Architecture & Technical Decisions

This document records the key architectural choices, selected technologies, and deliberate trade-offs made for CaseChronicle (FOR02 — Digital Crime Timeline Reconstructor).

---

## 1. Backend Framework: FastAPI + Pydantic v2 + Uvicorn
- **Decision:** Use FastAPI on Python 3.13 with Uvicorn and Pydantic v2.
- **Rationale:** FastAPI provides automatic OpenAPI/Swagger documentation, strict request/response schema validation, clean dependency injection for database sessions, and fast development velocity for a 24-hour build.
- **Trade-off:** Requires careful Pydantic v2 compatibility with SQLAlchemy 2.x (`from_attributes = True`), which is well-supported in modern FastAPI releases.

## 2. Database & ORM: SQLAlchemy 2.x + Alembic (SQLite Dev, PostgreSQL Ready)
- **Decision:** Use SQLAlchemy 2.x ORM with Alembic migrations, defaulting to SQLite (`sqlite:///./casechronicle.db`) for zero-setup local development while keeping connection handling compatible with PostgreSQL (`postgresql+psycopg://...`).
- **Rationale:** SQLite eliminates external DB daemon friction during hackathon development and testing while allowing seamless migration to PostgreSQL for multi-user deployments.
- **Trade-off:** SQLite lacks native `UUID` column types and enforces single-writer locking. We use SQLAlchemy's dialect-agnostic `Uuid` type (which stores UUIDs cleanly on both SQLite and PostgreSQL) and configure `check_same_thread=False` only when the URL uses SQLite.

## 3. Deterministic Forensics vs. External AI APIs
- **Decision:** Explicitly avoid external LLM/AI APIs for parsing, normalization, correlation, or findings.
- **Rationale:** Forensic reconstruction requires deterministic, reproducible, auditable logic without data exfiltration to third-party APIs or non-deterministic hallucinations. `python-dateutil` and explicit mapping rules guarantee explainable outputs.
- **Trade-off:** Unusual or proprietary log formats require manual field mapping by the investigator rather than heuristic AI guessing—which is safer and more transparent for forensic work.

## 4. Separation of Original Evidence from Derived Timeline Events
- **Decision:** Store original uploaded bytes on disk (verified by SHA-256) and store each untouched row in `Event.raw_record_json` alongside `Event.raw_timestamp`, completely separate from normalized fields (`normalized_timestamp_utc`, `event_type`, `actor_identifier`).
- **Rationale:** Guarantees that normalization bugs, timezone changes, or re-mapping never destroy original evidence. Invalid rows remain queryable and reportable rather than silently dropped.
- **Trade-off:** Increases storage footprint per record due to storing raw JSON alongside indexed columns, which is acceptable and expected for forensic traceability.

## 5. Exact Identifier Correlation (No Probabilistic Entity Resolution)
- **Decision:** Link events into `Entity` records solely on exact normalized identifier matches (e.g., identical email, IP, device ID), rather than fuzzy matching or claiming identity proof.
- **Rationale:** Shared identifiers (such as an IP address behind NAT or a shared workstation account) are investigative leads, not proof of identity.
- **Trade-off:** Analysts must manually assess whether two matching identifiers represent the same actor; the UI will label clusters neutrally.

## 6. Frontend Stack: React + TypeScript + Vite + Tailwind CSS + Axios + Lucide React
- **Decision:** Build a single-page application using Vite, React, TypeScript (strict mode), Tailwind CSS, React Router, Axios, and Lucide icons.
- **Rationale:** Fast HMR, type-safe API contracts, clean utility-first styling suited for a restrained navy/slate forensic SaaS interface, and lightweight vector iconography.
- **Trade-off:** Requires running both Vite dev server (`127.0.0.1:5173`) and FastAPI (`127.0.0.1:8000`) locally during development, handled cleanly via CORS and `VITE_API_BASE_URL`.

## 7. PDF Generation: ReportLab
- **Decision:** Use ReportLab on the backend to generate PDF investigation reports.
- **Rationale:** Pure-Python, deterministic, works offline without headless browser dependencies (unlike Playwright/WeasyPrint/wkhtmltopdf), and avoids Windows GTK/Cairo binary issues.
- **Trade-off:** Layout requires programmatic styling in Python rather than HTML/CSS templates, so report sections will use clean structured tables and typography helpers.

## 8. No Fabricated Demo Data in Phase 1
- **Decision:** Dashboard and Cases views display genuine empty states and live `/api/v1/health` telemetry instead of hardcoded mock counts or fake timelines.
- **Rationale:** Prevents misleading evaluators or masking integration issues; establishes authentic end-to-end plumbing from day one.

## 9. Non-Destructive Case Archival Policy (`DELETE /api/v1/cases/{case_id}`)
- **Decision:** Executing `DELETE /api/v1/cases/{case_id}` archives the case (`status = "archived"`, sets `archived_at`) rather than hard-deleting `InvestigationCase`, `EvidenceFile`, `Event`, or `AuditLog` records or removing preserved files from disk.
- **Rationale:** Forensic investigation systems must never silently destroy preserved evidence bytes or operational audit trails. Archived cases are excluded from default active listings unless `include_archived=true` is requested.

## 10. Explicit Timezone Policy & Windows `tzdata` Dependency
- **Decision:** `FieldMapping.source_timezone` defaults to `None` (nullable), naive timestamps never silently assume `UTC`, and `tzdata` is included in `backend/requirements.txt`.
- **Rationale:** On Windows, Python's `zoneinfo.ZoneInfo` requires the `tzdata` package to resolve IANA timezone keys such as `America/New_York` or `Asia/Kolkata`. Requiring explicit investigator timezone selection prevents silent misordering across timezones and surfaces DST ambiguities/gaps explicitly.

## 11. Dry-Run Validation Prior to Idempotent Event Import
- **Decision:** Separate `POST /api/v1/evidence/{evidence_id}/validate` (dry-run summary) from `POST /api/v1/evidence/{evidence_id}/import` (atomic DB persistence that replaces prior `Event` rows for that `evidence_file_id` inside one transaction).
- **Rationale:** Allows investigators to inspect missing/invalid/ambiguous DST counts and adjust mappings or timezones before committing events, while ensuring re-imports after mapping corrections remain deterministic and idempotent without duplicating events.

## 12. Preserved-File SHA-256 Verification on Raw Event Inspection (`GET /api/v1/events/{event_id}/raw`)
- **Decision:** Read and re-parse the preserved evidence file on disk (verifying its SHA-256 against `EvidenceFile.sha256_hash`) when inspecting an event's raw record, falling back to `Event.raw_record_json` only if the file path is unavailable, and raising HTTP 500 on a hash mismatch.
- **Rationale:** Guarantees raw inspection reflects untouched source bytes rather than reconstructing from normalized columns, and surfaces on-disk tampering immediately instead of hiding integrity errors.

## 13. Fingerprint-Based Finding Upserts & Non-Destructive Duplicate Flagging
- **Decision:** Duplicate detection computes a deterministic `DUP-<hash>` signature over `(normalized_timestamp_utc, event_type, identifiers)` and flags `Event.duplicate_group_id` without deleting any `Event` rows. Findings use deterministic `fingerprint` keys (`dup:*`, `corr:*`, `dq:*`) so re-running `analyze` / `correlate` preserves investigator `review_status` and `reviewer_notes`.
- **Rationale:** Analysts can re-import files or re-run correlation without losing review decisions or silently discarding duplicate records.

## 14. Many-to-Many `EventEntity` Join Table for Exact Identifier Correlation
- **Decision:** Introduce `event_entities` (`EventEntity`) linking `Entity` and `Event` with a semantic `role` (`actor`, `target`, `source_ip`, `device`, `transaction`) and unique constraint `(entity_id, event_id, role)`.
- **Rationale:** Cleanly supports an event participating in multiple correlated identifiers (e.g., both a `user` and an `ip`) and enables exact chronological drilldown per entity without probabilistic identity claims.

## 15. On-Demand Streamed PDF Reports with Explicit Timeline Truncation & Sanitized Audit Details
- **Decision:** Generate PDF reports in memory via ReportLab (`POST /api/v1/cases/{case_id}/reports/pdf`) rather than storing unencrypted PDF copies on disk, cap timeline tables at `timeline_limit` (default 200) with a mandatory truncation disclosure banner when exceeded, XML-escape all database values before ReportLab `Paragraph` rendering, and strip `stored_path`/secret keys from Audit History details.
- **Rationale:** Prevents disk accumulation of sensitive private reports, avoids memory blowups on large timelines without silently dropping records, prevents XML injection/crashes from raw record text, and avoids leaking internal filesystem paths or configuration.

## 16. Beginner-Friendly UI/UX Layer Without Breaking API Contracts or Evidence Integrity
- **Decision:** Translate technical forensic terminology across the frontend and ReportLab headings into plain English (e.g., *Records Needing Attention*, *Connections & Insights*, *Digital Fingerprint*) while keeping SHA-256 verification, untouched raw file preservation, explicit naive-timezone requirements, exact identifier epistemic caveats, and existing API routes/schemas intact. Optional additive fields (`CaseResponse` summary counts, `FieldMappingResponse.sample_values`, `activity_category` timeline filter) extend existing endpoints without requiring Alembic schema migrations.
- **Rationale:** First-time users can immediately understand every step and result without prior forensic knowledge, while all backend forensic guarantees and existing data remain 100% intact.

## 17. Timezone-Aware UTC Serialization (`UTCDateTime`), Non-ID Duplicate Matching, & Explicit Unix Epochs
- **Decision:** Wrap SQLAlchemy `DateTime(timezone=True)` in a custom `UTCDateTime` `TypeDecorator` so SQLite-loaded timestamps always retain `timezone.utc`, and protect frontend `parseUtcDate` against timezone-naive ISO strings. Exclude `external_event_id` from `_compute_duplicate_signature` so identical cross-row/cross-system exports are flagged without deletion while distinct timestamps stay separate. Require explicit `FieldMapping.timestamp_format` confirmation (`unix_seconds` or `unix_milliseconds`) before converting bare numeric timestamps.
- **Rationale:** Prevents browser-local timezone drift (`+05:30` / `-05:00` shift on naive UTC ISO strings), ensures deterministic duplicate detection matches identical events regardless of sequential export IDs, and prevents silent misclassification of 10-digit vs 13-digit Unix epoch numbers.

## 18. Guided Quick Import Composition, Real Demo Loader, & Simple/Expert Mode
- **Decision:** Implement `POST /api/v1/cases/{case_id}/quick-import` and `POST /api/v1/demo/load` by composing the existing upload, mapping suggestion, dry-run validation, idempotent import, and analysis services rather than creating parallel ingestion pipelines, while logging every auto-accepted suggestion and timezone choice to `AuditLog` (`quick_import_completed`) and rendering those assumptions in PDF reports. Pair with a React `ExpertModeProvider` (`localStorage`-persisted `Simple` vs `Expert` toggle) and `glossary.ts` / `InfoTip` tooltips.
- **Rationale:** Guarantees beginner users only answer genuinely ambiguous questions (unknown timestamp column, naive-timestamp timezone, or Unix epoch unit) without sacrificing traceability, custom manual mapping, or expert inspection.

## 19. Deterministic Visual Overview (`5,000`-Cap Swimlane, 3-Column Graph, Session Story) & Configurable R1–R8 Rules
- **Decision:** Build visual summaries (`/timeline/overview`, `/graph`, `/story`) using custom lightweight SVG components rather than adding heavy third-party chart bundles, capping overview payloads at `5,000` events with explicit truncation flags and limiting initial graph display to `60` nodes with a *Show More* expansion. Implement all eight pattern rules (`R1`–`R8`) deterministically in `rules_service.py`, keyed by stable fingerprints so `_upsert_finding` preserves investigator review statuses and notes across threshold adjustments (`InvestigationCase.analysis_settings_json`).
- **Rationale:** Keeps browser rendering responsive on large investigations, ensures deterministic reproducibility without AI hallucinations, and preserves investigator work when rule thresholds are tuned.

## 20. Post-UTC Clock Offset, Evidence Integrity Verification, Multi-Format Parsing & Dual-Mode PDF
- **Decision:** Support `.csv` (comma/semicolon delimiter detection), `.tsv`, `.json` (nested dotted flattening), and `.jsonl` inside `parsing_service.py` while keeping raw bytes immutable on disk; apply confirmed `FieldMapping.clock_offset_seconds` strictly after UTC conversion while preserving `raw_timestamp`; expose `/bookmarks`, `/evidence/verify`, and `/timeline/export`; and support `report_mode=full|short` in `report_service.py` with an embedded ReportLab `VerticalBarChart`.
- **Rationale:** Handles real-world messy log formats and drifted device clocks transparently without altering original records, and allows investigators to produce either concise executive briefings or comprehensive forensic appendices.

## 21. Multi-Format Story Demo Dataset, One-Command Launcher (`run.ps1`) & Isolated Scale Verification
- **Decision:** Add four cohesive fictional multi-format story demo files (`demo-evidence/story_*`) wired into `POST /api/v1/demo/load`, alongside a non-destructive `run.ps1` startup script (never overwriting existing `.env` files), GitHub Actions CI (`.github/workflows/ci.yml`), and an isolated `scripts/generate_large_dataset.py` benchmark runner targeting temporary SQLite/upload paths.
- **Rationale:** Enables immediate hackathon demonstration of all rules (`R1`–`R8`), timezones, Unix epochs, JSONL quarantine, and cross-source duplicates out of the box while keeping `backend/casechronicle.db` and `backend/uploads/` completely untouched during tests and benchmarks.

## 22. Interactive QA Defenses: Mobile Containment, Swimlane Label Spacing & Modal Accessibility
- **Decision:** Enforce `min-w-0` + `overflow-x-hidden` grid/card containment (`AppLayout.tsx`, `Card.tsx`, `DashboardPage.tsx`, `CorrelationFindingsPanel.tsx`, `CaseWorkspacePage.tsx`) so mobile viewports (`390px`) rely on inner horizontal scroll wrappers for wide charts rather than expanding page width. In `SwimlaneTimeline.tsx`, render compact `MM-DD HH:mm` endpoint/interior ticks (`4` ticks below `2x` zoom) and stagger clustered dots across three vertical offsets (`50%`, `28%`, `72%`). Add `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, and `Escape` key listeners to `RawEventInspectorModal.tsx`, `CaseFormModal.tsx`, and `FirstVisitTour.tsx`.
- **Rationale:** Eliminates mobile viewport overflow and desktop Swimlane label/dot collisions without altering backend data or omitting any clustered events, and ensures keyboard accessibility on every modal dialog.
