"""Service layer for evidence preservation, SHA-256 hashing, preview, mapping, validation, and import."""

import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.base import utc_now
from app.models.event import Event
from app.models.evidence import EvidenceFile
from app.models.mapping import FieldMapping
from app.schemas.evidence import (
    EvidenceFileResponse,
    EvidencePreviewResponse,
    EvidenceUploadResponse,
    FieldMappingResponse,
    FieldMappingUpdateRequest,
    FieldSuggestionItem,
    ImportSummaryResponse,
    PreviewRecordItem,
    ReusableMappingHint,
    UnixTimestampHint,
    ValidationRecordDiagnostic,
    ValidationSummaryResponse,
)
from app.services.audit_service import record_audit_log
from app.services.evidence_storage import (
    delete_evidence_object,
    make_r2_location,
    read_evidence_bytes,
    write_evidence_bytes,
)
from app.core.config import get_settings
from app.services.case_service import get_case_or_404
from app.services.mapping_service import (
    detect_field_suggestions,
    validate_mapping_payload,
)
from app.services.parsing_service import ParsedEvidenceResult, parse_evidence_bytes
from app.services.timestamp_service import (
    COMMON_INVESTIGATION_TIMEZONES,
    detect_unix_timestamp_hint,
    normalize_timestamp,
)
from app.utils.hashing import compute_sha256_bytes


@dataclass(slots=True)
class _PreparedUpload:
    evidence_id: uuid.UUID
    original_filename: str
    file_format: str
    mime_type: str | None
    raw_bytes: bytes
    sha256_hash: str
    stored_path: str
    parsed: ParsedEvidenceResult
    suggestions: dict[str, dict[str, Any]]


def get_evidence_or_404(db: Session, evidence_id: uuid.UUID) -> EvidenceFile:
    """Fetch an EvidenceFile by UUID or raise HTTP 404."""
    evidence = db.get(EvidenceFile, evidence_id)
    if evidence is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Evidence file '{evidence_id}' was not found.",
        )
    return evidence


def _safe_resolve_storage_path(
    upload_dir: Path,
    case_id: uuid.UUID,
    evidence_id: uuid.UUID,
    ext: str,
) -> Path:
    """Generate an internal server-controlled storage path preventing traversal."""
    root = upload_dir.resolve()
    case_dir = (root / str(case_id)).resolve()
    if root != case_dir and root not in case_dir.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid evidence storage directory path.",
        )
    target = (case_dir / f"{evidence_id}{ext}").resolve()
    if case_dir not in target.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid evidence file path.",
        )
    return target


async def _read_bounded_bytes(upload: UploadFile, max_bytes: int, filename: str) -> bytes:
    """Read uploaded bytes while enforcing the configured maximum file size."""
    chunks: list[bytes] = []
    total = 0
    while chunk := await upload.read(1024 * 1024):
        total += len(chunk)
        if total > max_bytes:
            max_mb = max_bytes // (1024 * 1024)
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"File '{filename}' exceeds the maximum allowed size of {max_mb} MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


async def upload_evidence_files(
    db: Session,
    *,
    case_id: uuid.UUID,
    files: list[UploadFile],
    settings: Settings,
) -> EvidenceUploadResponse:
    """
    Validate, hash (SHA-256), preserve original bytes, and register evidence files.

    Never modifies original bytes and keeps uploads isolated from derived events.
    """
    case = get_case_or_404(db, case_id)

    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one CSV or JSON evidence file must be provided.",
        )

    existing_count = db.scalar(
        select(func.count(EvidenceFile.id)).where(EvidenceFile.case_id == case.id)
    ) or 0
    if existing_count + len(files) > settings.max_files_per_case:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Uploading {len(files)} file(s) would exceed the limit of "
                f"{settings.max_files_per_case} files per case "
                f"(currently {existing_count})."
            ),
        )

    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    prepared: list[_PreparedUpload] = []

    for upload in files:
        # Strip any directory segments to prevent path traversal
        raw_name = upload.filename or ""
        safe_name = Path(raw_name).name.strip()
        if not safe_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded file is missing a valid filename.",
            )

        ext = Path(safe_name).suffix.lower()
        if ext not in settings.allowed_evidence_extensions:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Unsupported file format for '{safe_name}'. "
                    f"Only {', '.join(settings.allowed_evidence_extensions)} files are supported."
                ),
            )

        raw_bytes = await _read_bounded_bytes(upload, max_bytes=max_bytes, filename=safe_name)
        sha256_hash = compute_sha256_bytes(raw_bytes)
        file_format = ext.lstrip(".")
        parsed = parse_evidence_bytes(raw_bytes, file_format=file_format)

        if not parsed.is_valid_structure:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Invalid evidence file '{safe_name}': {parsed.structure_error}",
            )

        evidence_id = uuid.uuid4()
        if settings.storage_backend.lower() == "r2":
            stored_path = make_r2_location(
                f"evidence/{case.id}/{evidence_id}{ext}"
            )
        elif settings.storage_backend.lower() == "local":
            stored_path = str(_safe_resolve_storage_path(
                upload_dir=settings.upload_dir,
                case_id=case.id,
                evidence_id=evidence_id,
                ext=ext,
            ))
        else:
            raise RuntimeError(
                f"Unsupported evidence storage backend: {settings.storage_backend}"
            )
        suggestions = detect_field_suggestions(parsed.headers)

        prepared.append(
            _PreparedUpload(
                evidence_id=evidence_id,
                original_filename=safe_name,
                file_format=file_format,
                mime_type=upload.content_type,
                raw_bytes=raw_bytes,
                sha256_hash=sha256_hash,
                stored_path=stored_path,
                parsed=parsed,
                suggestions=suggestions,
            )
        )

    written_locations: list[str] = []
    created_records: list[EvidenceFile] = []
    try:
        for item in prepared:
            write_evidence_bytes(item.stored_path, item.raw_bytes, settings)
            written_locations.append(item.stored_path)

            evidence_row = EvidenceFile(
                id=item.evidence_id,
                case_id=case.id,
                original_filename=item.original_filename,
                stored_path=str(item.stored_path),
                file_format=item.file_format,
                mime_type=item.mime_type,
                file_size_bytes=len(item.raw_bytes),
                sha256_hash=item.sha256_hash,
                upload_status="preserved",
                validation_error=None,
                total_records=item.parsed.total_records,
                valid_records=0,
                invalid_records=item.parsed.structurally_invalid_records,
            )
            db.add(evidence_row)

            mapping_row = FieldMapping(
                evidence_file_id=item.evidence_id,
                detected_headers_json=item.parsed.headers,
                suggestions_json=item.suggestions,
                mapping_json={},
                source_timezone=None,
                is_confirmed=False,
            )
            db.add(mapping_row)

            record_audit_log(
                db,
                action="evidence_uploaded",
                case_id=case.id,
                entity_type="evidence_file",
                entity_id=str(item.evidence_id),
                details={
                    "original_filename": item.original_filename,
                    "file_format": item.file_format,
                    "file_size_bytes": len(item.raw_bytes),
                    "sha256_hash": item.sha256_hash,
                    "total_records": item.parsed.total_records,
                    "structurally_invalid_records": item.parsed.structurally_invalid_records,
                },
            )
            created_records.append(evidence_row)

        db.commit()
        for row in created_records:
            db.refresh(row)
    except Exception:
        db.rollback()
        for location in written_locations:
            try:
                delete_evidence_object(location, settings)
            except Exception:
                # Preserve the original transaction error; orphan cleanup can be retried.
                pass
        raise

    return EvidenceUploadResponse(
        case_id=case.id,
        uploaded_count=len(created_records),
        files=[EvidenceFileResponse.model_validate(row) for row in created_records],
    )


def _to_evidence_file_response(db: Session, evidence: EvidenceFile) -> EvidenceFileResponse:
    res = EvidenceFileResponse.model_validate(evidence)
    mapping_row = db.scalar(
        select(FieldMapping).where(FieldMapping.evidence_file_id == evidence.id)
    )
    if mapping_row is not None:
        res.clock_offset_seconds = mapping_row.clock_offset_seconds or 0
    return res


def list_case_evidence(db: Session, case_id: uuid.UUID) -> list[EvidenceFileResponse]:
    """List all evidence files associated with a case."""
    get_case_or_404(db, case_id)
    stmt = (
        select(EvidenceFile)
        .where(EvidenceFile.case_id == case_id)
        .order_by(EvidenceFile.uploaded_at.desc())
    )
    items = list(db.scalars(stmt).all())
    return [_to_evidence_file_response(db, item) for item in items]


def get_evidence_detail(db: Session, evidence_id: uuid.UUID) -> EvidenceFileResponse:
    """Return metadata for a single preserved evidence file."""
    evidence = get_evidence_or_404(db, evidence_id)
    return _to_evidence_file_response(db, evidence)


def _load_and_parse_preserved_evidence(evidence: EvidenceFile) -> ParsedEvidenceResult:
    """Read preserved original bytes from local storage or private object storage."""
    try:
        raw_bytes = read_evidence_bytes(evidence.stored_path, get_settings())
    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Preserved evidence file for '{evidence.original_filename}' is missing.",
        ) from exc
    return parse_evidence_bytes(raw_bytes, file_format=evidence.file_format)


def get_evidence_preview(
    db: Session,
    *,
    evidence_id: uuid.UUID,
    limit: int = 25,
    offset: int = 0,
) -> EvidencePreviewResponse:
    """Generate a real record preview directly from the preserved evidence file."""
    evidence = get_evidence_or_404(db, evidence_id)
    parsed = _load_and_parse_preserved_evidence(evidence)

    sliced = parsed.records[offset : offset + limit]
    invalid_items = [
        PreviewRecordItem(
            record_index=rec.record_index,
            raw_record=rec.raw_record,
            is_structurally_valid=rec.is_structurally_valid,
            parse_error=rec.parse_error,
        )
        for rec in parsed.records
        if not rec.is_structurally_valid
    ][:50]

    return EvidencePreviewResponse(
        evidence=EvidenceFileResponse.model_validate(evidence),
        total_records=parsed.total_records,
        structurally_valid_records=parsed.structurally_valid_records,
        structurally_invalid_records=parsed.structurally_invalid_records,
        detected_headers=parsed.headers,
        limit=limit,
        offset=offset,
        records=[
            PreviewRecordItem(
                record_index=rec.record_index,
                raw_record=rec.raw_record,
                is_structurally_valid=rec.is_structurally_valid,
                parse_error=rec.parse_error,
            )
            for rec in sliced
        ],
        invalid_records=invalid_items,
    )


def _get_or_create_field_mapping(db: Session, evidence: EvidenceFile) -> FieldMapping:
    mapping_row = db.scalar(
        select(FieldMapping).where(FieldMapping.evidence_file_id == evidence.id)
    )
    if mapping_row is not None:
        return mapping_row

    parsed = _load_and_parse_preserved_evidence(evidence)
    suggestions = detect_field_suggestions(parsed.headers)
    mapping_row = FieldMapping(
        evidence_file_id=evidence.id,
        detected_headers_json=parsed.headers,
        suggestions_json=suggestions,
        mapping_json={},
        source_timezone=None,
        is_confirmed=False,
    )
    db.add(mapping_row)
    db.commit()
    db.refresh(mapping_row)
    return mapping_row


def _extract_sample_values(evidence: EvidenceFile) -> dict[str, list[str]]:
    """Collect up to 3 real distinct non-empty sample values per column from preserved bytes."""
    try:
        parsed = _load_and_parse_preserved_evidence(evidence)
    except HTTPException:
        return {}
    samples: dict[str, list[str]] = {h: [] for h in parsed.headers}
    for rec in parsed.records[:40]:
        if not rec.is_structurally_valid:
            continue
        for header in parsed.headers:
            if len(samples[header]) >= 3:
                continue
            val = rec.raw_record.get(header)
            if val is None:
                continue
            text = str(val).strip()
            if text and text not in samples[header]:
                samples[header].append(text[:80])
    return samples


def get_evidence_mappings(db: Session, evidence_id: uuid.UUID) -> FieldMappingResponse:
    """Return detected headers, sample values, advisory suggestions, confirmed mapping, and reusable case mappings."""
    evidence = get_evidence_or_404(db, evidence_id)
    mapping_row = _get_or_create_field_mapping(db, evidence)
    header_set = set(mapping_row.detected_headers_json)
    sample_values = _extract_sample_values(evidence)

    # Find confirmed mappings from other files in the same case for optional reuse
    peer_rows = db.execute(
        select(FieldMapping, EvidenceFile.original_filename)
        .join(EvidenceFile, FieldMapping.evidence_file_id == EvidenceFile.id)
        .where(
            EvidenceFile.case_id == evidence.case_id,
            EvidenceFile.id != evidence.id,
            FieldMapping.is_confirmed.is_(True),
        )
    ).all()

    reusable: list[ReusableMappingHint] = []
    for peer_mapping, peer_filename in peer_rows:
        applicable = {
            canonical: col
            for canonical, col in (peer_mapping.mapping_json or {}).items()
            if isinstance(col, str) and col in header_set
        }
        if "timestamp" in applicable:
            reusable.append(
                ReusableMappingHint(
                    source_evidence_id=peer_mapping.evidence_file_id,
                    source_filename=peer_filename,
                    source_timezone=peer_mapping.source_timezone,
                    mapping=applicable,
                    overlap_count=len(applicable),
                )
            )

    suggestions = {
        k: FieldSuggestionItem(**v)
        for k, v in (mapping_row.suggestions_json or {}).items()
    }

    ts_col = (mapping_row.mapping_json or {}).get("timestamp") or (
        suggestions["timestamp"].source_field if "timestamp" in suggestions else None
    )
    unix_hint_raw = (
        detect_unix_timestamp_hint(sample_values.get(ts_col, []))
        if ts_col
        else None
    )
    unix_hint = UnixTimestampHint(**unix_hint_raw) if unix_hint_raw else None

    return FieldMappingResponse(
        evidence_id=evidence.id,
        detected_headers=mapping_row.detected_headers_json,
        sample_values=sample_values,
        suggestions=suggestions,
        mapping=mapping_row.mapping_json or {},
        source_timezone=mapping_row.source_timezone,
        timestamp_format=mapping_row.timestamp_format,
        clock_offset_seconds=mapping_row.clock_offset_seconds or 0,
        unix_timestamp_hint=unix_hint,
        is_confirmed=mapping_row.is_confirmed,
        confirmed_at=mapping_row.confirmed_at,
        reusable_mappings=reusable,
        available_timezones=list(COMMON_INVESTIGATION_TIMEZONES),
    )


def save_evidence_mappings(
    db: Session,
    *,
    evidence_id: uuid.UUID,
    payload: FieldMappingUpdateRequest,
) -> FieldMappingResponse:
    """Validate and persist investigator field mappings and source timezone."""
    evidence = get_evidence_or_404(db, evidence_id)
    mapping_row = _get_or_create_field_mapping(db, evidence)

    clean_mapping, clean_tz, errors = validate_mapping_payload(
        mapping=payload.mapping,
        detected_headers=mapping_row.detected_headers_json,
        source_timezone=payload.source_timezone,
    )
    if errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="; ".join(errors),
        )

    mapping_row.mapping_json = clean_mapping
    mapping_row.source_timezone = clean_tz
    mapping_row.timestamp_format = payload.timestamp_format
    mapping_row.clock_offset_seconds = payload.clock_offset_seconds
    mapping_row.is_confirmed = payload.confirm
    mapping_row.confirmed_at = utc_now() if payload.confirm else None

    if evidence.upload_status == "preserved":
        evidence.upload_status = "mapped"

    record_audit_log(
        db,
        action="field_mapping_saved",
        case_id=evidence.case_id,
        entity_type="field_mapping",
        entity_id=str(mapping_row.id),
        details={
            "evidence_file_id": str(evidence.id),
            "mapping": clean_mapping,
            "source_timezone": clean_tz,
            "timestamp_format": payload.timestamp_format,
            "clock_offset_seconds": payload.clock_offset_seconds,
            "is_confirmed": payload.confirm,
        },
    )
    db.commit()
    db.refresh(mapping_row)
    return get_evidence_mappings(db, evidence.id)


@dataclass(slots=True)
class _EvaluatedRecord:
    record_index: int
    raw_record: dict[str, Any]
    raw_timestamp: str | None
    normalized_timestamp_utc: Any
    source_timezone_used: str | None
    timestamp_status: str
    parse_status: str
    parse_error: str | None
    external_event_id: str | None
    event_type: str | None
    actor_identifier: str | None
    target_identifier: str | None
    source_ip: str | None
    device_identifier: str | None
    transaction_id: str | None
    summary: str | None


def _extract_optional_str(raw_record: dict[str, Any], mapping: dict[str, str], key: str) -> str | None:
    col = mapping.get(key)
    if not col:
        return None
    val = raw_record.get(col)
    if val is None:
        return None
    text = str(val).strip()
    return text if text else None


def _evaluate_evidence_records(
    *,
    evidence: EvidenceFile,
    mapping_row: FieldMapping,
    mapping: dict[str, str],
    source_timezone: str | None,
    is_mapping_confirmed: bool,
    timestamp_format: str | None = None,
    clock_offset_seconds: int = 0,
) -> tuple[ValidationSummaryResponse, list[_EvaluatedRecord]]:
    """Run deterministic parsing + timestamp normalization across every record."""
    parsed = _load_and_parse_preserved_evidence(evidence)
    timestamp_col = mapping.get("timestamp")
    if not timestamp_col:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="A 'timestamp' field mapping is required before validation.",
        )

    evaluated: list[_EvaluatedRecord] = []
    valid_count = 0
    invalid_count = 0
    missing_ts = 0
    invalid_ts = 0
    ambiguous_ts = 0
    nonexistent_ts = 0
    tz_required_ts = 0
    structural_err_count = 0

    issues: list[ValidationRecordDiagnostic] = []
    sample_normalized: list[ValidationRecordDiagnostic] = []

    for rec in parsed.records:
        if not rec.is_structurally_valid:
            structural_err_count += 1
            invalid_count += 1
            diag = ValidationRecordDiagnostic(
                record_index=rec.record_index,
                raw_timestamp=None,
                normalized_timestamp_utc=None,
                timestamp_status="invalid",
                parse_status="invalid_record",
                error=rec.parse_error,
                raw_record=rec.raw_record,
            )
            if len(issues) < 100:
                issues.append(diag)
            evaluated.append(
                _EvaluatedRecord(
                    record_index=rec.record_index,
                    raw_record=rec.raw_record,
                    raw_timestamp=None,
                    normalized_timestamp_utc=None,
                    source_timezone_used=None,
                    timestamp_status="invalid",
                    parse_status="invalid_record",
                    parse_error=rec.parse_error,
                    external_event_id=None,
                    event_type=None,
                    actor_identifier=None,
                    target_identifier=None,
                    source_ip=None,
                    device_identifier=None,
                    transaction_id=None,
                    summary=None,
                )
            )
            continue

        raw_ts_val = rec.raw_record.get(timestamp_col)
        ts_res = normalize_timestamp(
            raw_ts_val,
            source_timezone=source_timezone,
            timestamp_format=timestamp_format,
            clock_offset_seconds=clock_offset_seconds,
        )

        if ts_res.status == "valid":
            valid_count += 1
            parse_status = "valid"
        else:
            invalid_count += 1
            if ts_res.status == "missing":
                missing_ts += 1
                parse_status = "missing_timestamp"
            elif ts_res.status == "ambiguous_dst":
                ambiguous_ts += 1
                parse_status = "ambiguous_dst"
            elif ts_res.status == "nonexistent_dst":
                nonexistent_ts += 1
                parse_status = "nonexistent_dst"
            elif ts_res.status == "timezone_required":
                tz_required_ts += 1
                parse_status = "timezone_required"
            else:
                invalid_ts += 1
                parse_status = "invalid_timestamp"

        diag = ValidationRecordDiagnostic(
            record_index=rec.record_index,
            raw_timestamp=ts_res.raw_timestamp,
            normalized_timestamp_utc=ts_res.normalized_timestamp_utc,
            timestamp_status=ts_res.status,
            parse_status=parse_status,
            error=ts_res.error,
            raw_record=rec.raw_record,
        )
        if ts_res.status != "valid" and len(issues) < 100:
            issues.append(diag)
        elif ts_res.status == "valid" and len(sample_normalized) < 15:
            sample_normalized.append(diag)

        evaluated.append(
            _EvaluatedRecord(
                record_index=rec.record_index,
                raw_record=rec.raw_record,
                raw_timestamp=ts_res.raw_timestamp,
                normalized_timestamp_utc=ts_res.normalized_timestamp_utc,
                source_timezone_used=ts_res.source_timezone_used,
                timestamp_status=ts_res.status,
                parse_status=parse_status,
                parse_error=ts_res.error,
                external_event_id=_extract_optional_str(rec.raw_record, mapping, "event_id"),
                event_type=_extract_optional_str(rec.raw_record, mapping, "event_type"),
                actor_identifier=_extract_optional_str(rec.raw_record, mapping, "user"),
                target_identifier=_extract_optional_str(rec.raw_record, mapping, "target"),
                source_ip=_extract_optional_str(rec.raw_record, mapping, "ip"),
                device_identifier=_extract_optional_str(rec.raw_record, mapping, "device"),
                transaction_id=_extract_optional_str(rec.raw_record, mapping, "transaction"),
                summary=_extract_optional_str(rec.raw_record, mapping, "summary"),
            )
        )

    detected_map = {
        k: str(v["source_field"])
        for k, v in (mapping_row.suggestions_json or {}).items()
        if isinstance(v, dict) and "source_field" in v
    }

    summary = ValidationSummaryResponse(
        evidence_id=evidence.id,
        total_records=parsed.total_records,
        valid_records=valid_count,
        invalid_records=invalid_count,
        missing_timestamps=missing_ts,
        invalid_timestamps=invalid_ts,
        ambiguous_timestamps=ambiguous_ts,
        nonexistent_timestamps=nonexistent_ts,
        timezone_required_timestamps=tz_required_ts,
        structural_errors=structural_err_count,
        detected_mappings=detected_map,
        confirmed_mappings=mapping if is_mapping_confirmed else {},
        is_mapping_confirmed=is_mapping_confirmed,
        source_timezone=source_timezone,
        requires_timezone_selection=tz_required_ts > 0,
        ready_for_import=parsed.total_records > 0 and tz_required_ts == 0,
        issues=issues,
        sample_normalized=sample_normalized,
    )
    return summary, evaluated


def validate_evidence_processing(
    db: Session,
    *,
    evidence_id: uuid.UUID,
    draft_mapping: dict[str, str | None] | None = None,
    draft_timezone: str | None = None,
    draft_timestamp_format: str | None = None,
    draft_clock_offset_seconds: int | None = None,
) -> ValidationSummaryResponse:
    """Compute a dry-run validation summary before importing events."""
    evidence = get_evidence_or_404(db, evidence_id)
    mapping_row = _get_or_create_field_mapping(db, evidence)

    if draft_mapping is not None:
        clean_mapping, clean_tz, errors = validate_mapping_payload(
            mapping=draft_mapping,
            detected_headers=mapping_row.detected_headers_json,
            source_timezone=draft_timezone,
        )
        if errors:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="; ".join(errors),
            )
        is_confirmed = False
    else:
        if not mapping_row.mapping_json:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Field mapping has not been saved yet. Map and save fields before validating.",
            )
        clean_mapping = dict(mapping_row.mapping_json)
        clean_tz = (
            draft_timezone.strip()
            if draft_timezone is not None and draft_timezone.strip()
            else mapping_row.source_timezone
        )
        if clean_tz:
            _, _, tz_errors = validate_mapping_payload(
                mapping=clean_mapping,
                detected_headers=mapping_row.detected_headers_json,
                source_timezone=clean_tz,
            )
            if tz_errors:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="; ".join(tz_errors),
                )
        is_confirmed = mapping_row.is_confirmed

    summary, _ = _evaluate_evidence_records(
        evidence=evidence,
        mapping_row=mapping_row,
        mapping=clean_mapping,
        source_timezone=clean_tz,
        is_mapping_confirmed=is_confirmed,
        timestamp_format=(
            draft_timestamp_format
            if draft_timestamp_format is not None
            else mapping_row.timestamp_format
        ),
        clock_offset_seconds=(
            draft_clock_offset_seconds
            if draft_clock_offset_seconds is not None
            else (mapping_row.clock_offset_seconds or 0)
        ),
    )
    return summary


def import_evidence_events(db: Session, evidence_id: uuid.UUID) -> ImportSummaryResponse:
    """
    Idempotently and transactionally import normalized and quarantined Event records.

    Invalid records are never silently discarded; they are stored with parse_status
    and parse_error alongside untouched raw_record_json.
    """
    evidence = get_evidence_or_404(db, evidence_id)
    mapping_row = _get_or_create_field_mapping(db, evidence)

    if not mapping_row.is_confirmed or not mapping_row.mapping_json.get("timestamp"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Confirmed field mapping with a mapped 'timestamp' column is required before import.",
        )

    summary, evaluated = _evaluate_evidence_records(
        evidence=evidence,
        mapping_row=mapping_row,
        mapping=dict(mapping_row.mapping_json),
        source_timezone=mapping_row.source_timezone,
        is_mapping_confirmed=mapping_row.is_confirmed,
        timestamp_format=mapping_row.timestamp_format,
        clock_offset_seconds=mapping_row.clock_offset_seconds or 0,
    )

    if summary.requires_timezone_selection:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"{summary.timezone_required_timestamps} record(s) have naive timestamps "
                "without UTC offsets. Select and confirm a source timezone before importing."
            ),
        )

    # Atomic idempotent replacement for this evidence file
    db.execute(delete(Event).where(Event.evidence_file_id == evidence.id))

    for item in evaluated:
        db.add(
            Event(
                case_id=evidence.case_id,
                evidence_file_id=evidence.id,
                record_index=item.record_index,
                raw_timestamp=item.raw_timestamp,
                normalized_timestamp_utc=item.normalized_timestamp_utc,
                source_timezone_used=item.source_timezone_used,
                timestamp_status=item.timestamp_status,
                parse_status=item.parse_status,
                parse_error=item.parse_error,
                external_event_id=item.external_event_id,
                event_type=item.event_type,
                actor_identifier=item.actor_identifier,
                target_identifier=item.target_identifier,
                source_ip=item.source_ip,
                device_identifier=item.device_identifier,
                transaction_id=item.transaction_id,
                summary=item.summary,
                raw_record_json=item.raw_record,
            )
        )

    evidence.total_records = summary.total_records
    evidence.valid_records = summary.valid_records
    evidence.invalid_records = summary.invalid_records
    evidence.upload_status = (
        "imported_with_issues" if summary.invalid_records > 0 else "imported"
    )
    evidence.validation_error = (
        f"{summary.invalid_records} record(s) flagged with timestamp or structural issues."
        if summary.invalid_records > 0
        else None
    )

    record_audit_log(
        db,
        action="evidence_imported",
        case_id=evidence.case_id,
        entity_type="evidence_file",
        entity_id=str(evidence.id),
        details={
            "total_records": summary.total_records,
            "valid_records": summary.valid_records,
            "invalid_records": summary.invalid_records,
            "source_timezone": mapping_row.source_timezone,
            "clock_offset_seconds": mapping_row.clock_offset_seconds or 0,
        },
    )

    db.commit()
    db.refresh(evidence)

    return ImportSummaryResponse(
        evidence=_to_evidence_file_response(db, evidence),
        validation=summary,
        imported_events_count=len(evaluated),
        valid_events_count=summary.valid_records,
        quarantined_events_count=summary.invalid_records,
        message=(
            f"Imported {summary.valid_records} valid event(s) and preserved "
            f"{summary.invalid_records} quarantined record(s)."
        ),
    )
