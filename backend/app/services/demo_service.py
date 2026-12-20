"""One-click genuine demo loader service using normal upload, Quick Import, and analysis pipelines."""

import io
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.datastructures import Headers

from app.core.config import Settings
from app.models.case import InvestigationCase
from app.models.entity import Entity
from app.models.event import Event
from app.models.finding import Finding
from app.schemas.case import CaseCreate
from app.schemas.quick_import import (
    DemoLoadResponse,
    QuickImportAnswers,
    QuickImportRequest,
)
from app.services.analysis_service import run_case_analysis
from app.services.case_service import create_case
from app.services.evidence_service import list_case_evidence, upload_evidence_files
from app.services.quick_import_service import run_quick_import

DEMO_CASE_TITLE = "Sample Investigation — Office Login & Network Activity (Fictional)"
DEMO_CASE_DESC = (
    "Fictional sample dataset demonstrating multi-source timelines, shared IP/device "
    "connections, duplicate candidates, and quarantined records needing attention."
)
DEMO_EVIDENCE_DIR = Path(__file__).resolve().parents[3] / "demo-evidence"
PRIMARY_DEMO_FILES: tuple[tuple[str, str], ...] = (
    ("story_auth_sessions.csv", "text/csv"),
    ("story_file_activity_naive.csv", "text/csv"),
    ("story_unix_transactions.csv", "text/csv"),
    ("story_network_proxy.jsonl", "application/x-ndjson"),
)


def _load_existing_demo_case(db: Session) -> DemoLoadResponse | None:
    existing = db.scalar(
        select(InvestigationCase)
        .where(
            InvestigationCase.title == DEMO_CASE_TITLE,
            InvestigationCase.status != "archived",
        )
        .order_by(InvestigationCase.created_at.desc())
        .limit(1)
    )
    if existing is None:
        return None

    evidence_list = list_case_evidence(db, existing.id)
    events = db.scalars(select(Event).where(Event.case_id == existing.id)).all()
    usable = sum(
        1 for e in events if e.parse_status == "valid" and e.timestamp_status == "valid"
    )
    if not evidence_list or usable == 0:
        return None

    attention = len(events) - usable
    entities_count = len(db.scalars(select(Entity).where(Entity.case_id == existing.id)).all())
    findings_count = len(db.scalars(select(Finding).where(Finding.case_id == existing.id)).all())

    return DemoLoadResponse(
        case_id=existing.id,
        case_number=existing.case_number,
        title=existing.title,
        reused_existing=True,
        is_fictional_sample=True,
        evidence_count=len(evidence_list),
        imported_events_count=usable,
        attention_records_count=attention,
        entities_count=entities_count,
        findings_count=findings_count,
        message="Opened your existing fictional sample investigation.",
    )


async def load_demo_investigation(
    db: Session,
    *,
    settings: Settings,
    force_new: bool = False,
) -> DemoLoadResponse:
    """Create and fully process a genuine sample investigation from committed demo-evidence files."""
    if not force_new:
        reused = _load_existing_demo_case(db)
        if reused is not None:
            return reused

    created_case = create_case(
        db,
        CaseCreate(
            title=DEMO_CASE_TITLE,
            description=DEMO_CASE_DESC,
            default_timezone="Asia/Kolkata",
        ),
    )

    uploads: list[UploadFile] = []
    for filename, content_type in PRIMARY_DEMO_FILES:
        file_path = DEMO_EVIDENCE_DIR / filename
        if not file_path.exists():
            continue
        raw = file_path.read_bytes()
        uploads.append(
            UploadFile(
                file=io.BytesIO(raw),
                filename=filename,
                headers=Headers({"content-type": content_type}),
            )
        )

    if not uploads:
        raise FileNotFoundError(
            f"Demo evidence files not found in '{DEMO_EVIDENCE_DIR}'."
        )

    upload_res = await upload_evidence_files(
        db,
        settings=settings,
        case_id=created_case.id,
        files=uploads,
    )
    uploaded_files = upload_res.files

    answers: dict = {}
    for ev in uploaded_files:
        # Provide explicit investigator confirmation for timezone/unit so Quick Import completes deterministically
        fmt = "unix_seconds" if "unix" in ev.original_filename.lower() else None
        answers[ev.id] = QuickImportAnswers(
            source_timezone="Asia/Kolkata",
            timestamp_format=fmt,
        )

    quick_res = run_quick_import(
        db,
        case_id=created_case.id,
        payload=QuickImportRequest(
            evidence_ids=[ev.id for ev in uploaded_files],
            answers=answers,
            default_timezone="Asia/Kolkata",
            auto_accept_high_confidence=True,
        ),
    )

    usable = sum(f.usable_records for f in quick_res.files)
    attention = sum(f.attention_records for f in quick_res.files)

    analysis_res = run_case_analysis(db, created_case.id)

    return DemoLoadResponse(
        case_id=created_case.id,
        case_number=created_case.case_number,
        title=created_case.title,
        reused_existing=False,
        is_fictional_sample=True,
        evidence_count=len(uploaded_files),
        imported_events_count=usable,
        attention_records_count=attention,
        entities_count=analysis_res.entities_count,
        findings_count=analysis_res.findings_total,
        message=(
            f"Fictional sample investigation ready: {len(uploaded_files)} file(s), "
            f"{usable} timeline event(s), {attention} record(s) needing attention."
        ),
    )
