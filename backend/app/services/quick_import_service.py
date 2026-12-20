"""Guided Quick Import service composing existing mapping, validation, and import services."""

import uuid

from sqlalchemy.orm import Session

from app.schemas.evidence import FieldMappingUpdateRequest
from app.schemas.quick_import import (
    QuickImportAnswers,
    QuickImportFileResult,
    QuickImportQuestion,
    QuickImportRequest,
    QuickImportResponse,
)
from app.services.audit_service import record_audit_log
from app.services.case_service import get_case_or_404
from app.services.evidence_service import (
    get_evidence_mappings,
    get_evidence_or_404,
    import_evidence_events,
    save_evidence_mappings,
    validate_evidence_processing,
)
from app.services.timestamp_service import (
    COMMON_INVESTIGATION_TIMEZONES,
    detect_unix_timestamp_hint,
)


def _process_single_file_quick_import(
    db: Session,
    *,
    case_id: uuid.UUID,
    case_default_tz: str,
    evidence_id: uuid.UUID,
    file_answers: QuickImportAnswers | None,
    global_tz: str | None,
    auto_accept: bool,
) -> QuickImportFileResult:
    evidence = get_evidence_or_404(db, evidence_id)
    if evidence.case_id != case_id:
        return QuickImportFileResult(
            evidence_id=evidence_id,
            filename=evidence.original_filename,
            status="error",
            total_records=evidence.total_records,
            usable_records=0,
            attention_records=evidence.total_records,
            message="File does not belong to this investigation.",
        )

    mapping_info = get_evidence_mappings(db, evidence_id)
    assumptions: list[str] = []

    # 1. Determine candidate field mapping (existing confirmed -> overrides -> safe auto suggestions)
    candidate_mapping: dict[str, str] = {}
    if mapping_info.mapping:
        candidate_mapping.update(mapping_info.mapping)
    elif auto_accept:
        for canonical, suggestion in mapping_info.suggestions.items():
            if suggestion.score >= 0.7:
                candidate_mapping[canonical] = suggestion.source_field
                assumptions.append(
                    f"Matched column '{suggestion.source_field}' as '{canonical}' ({suggestion.confidence} confidence: {suggestion.reason})"
                )

    if file_answers:
        if file_answers.timestamp_column:
            candidate_mapping["timestamp"] = file_answers.timestamp_column
            assumptions.append(
                f"Investigator selected '{file_answers.timestamp_column}' as the date & time column."
            )
        for canonical, col in file_answers.mapping_overrides.items():
            if col:
                candidate_mapping[canonical] = col
            else:
                candidate_mapping.pop(canonical, None)

    # 2. If timestamp column is still unknown, pause and ask investigator cleanly
    if not candidate_mapping.get("timestamp"):
        question = QuickImportQuestion(
            question_type="select_timestamp_column",
            prompt=f"Which column in '{evidence.original_filename}' tells us when each event happened?",
            explanation=(
                "CaseChronicle needs a date and time column to put events in order. "
                "None of the column names matched common date labels automatically."
            ),
            options=mapping_info.detected_headers,
            recommended_value=mapping_info.detected_headers[0] if mapping_info.detected_headers else None,
            sample_values=mapping_info.sample_values,
        )
        return QuickImportFileResult(
            evidence_id=evidence.id,
            filename=evidence.original_filename,
            status="needs_input",
            total_records=evidence.total_records,
            usable_records=0,
            attention_records=0,
            assumptions=assumptions,
            questions=[question],
            applied_mapping=candidate_mapping,
            message="Please choose which column holds the date and time.",
        )

    # 3. Resolve timezone and timestamp format from explicit answers / saved mapping
    explicit_tz = (
        (file_answers.source_timezone if file_answers else None)
        or mapping_info.source_timezone
        or global_tz
    )
    if explicit_tz:
        assumptions.append(
            f"Timestamps without a timezone offset use '{explicit_tz}'."
        )

    explicit_fmt = (
        (file_answers.timestamp_format if file_answers else None)
        or mapping_info.timestamp_format
    )
    if explicit_fmt in ("unix_seconds", "unix_milliseconds"):
        assumptions.append(
            f"Confirmed numeric timestamp unit as '{explicit_fmt.replace('_', ' ')}'."
        )

    # 4. Run dry-run validation BEFORE committing mapping/import so we never guess silently
    validation = validate_evidence_processing(
        db,
        evidence_id=evidence.id,
        draft_mapping=candidate_mapping,
        draft_timezone=explicit_tz,
        draft_timestamp_format=explicit_fmt,
    )

    # Check if numeric Unix timestamps need explicit unit confirmation
    ts_col = candidate_mapping["timestamp"]
    sample_ts = mapping_info.sample_values.get(ts_col, [])
    unix_hint_dict = (
        mapping_info.unix_timestamp_hint.model_dump()
        if mapping_info.unix_timestamp_hint
        else detect_unix_timestamp_hint(sample_ts)
    )
    if unix_hint_dict and not explicit_fmt:
        q = QuickImportQuestion(
            question_type="confirm_timestamp_unit",
            prompt=f"How should CaseChronicle read the numeric dates in '{evidence.original_filename}'?",
            explanation=unix_hint_dict["explanation"],
            options=["unix_seconds", "unix_milliseconds", "iso_or_text"],
            recommended_value=unix_hint_dict["suggested_format"],
            sample_values={ts_col: sample_ts},
        )
        return QuickImportFileResult(
            evidence_id=evidence.id,
            filename=evidence.original_filename,
            status="needs_input",
            total_records=validation.total_records,
            usable_records=validation.valid_records,
            attention_records=validation.invalid_records,
            assumptions=assumptions,
            questions=[q],
            applied_mapping=candidate_mapping,
            source_timezone=explicit_tz,
            timestamp_format=explicit_fmt,
            message="Please confirm whether the numbers represent Unix seconds or milliseconds.",
        )

    # Check if naive timestamps require an explicit timezone
    if validation.requires_timezone_selection and not explicit_tz:
        q = QuickImportQuestion(
            question_type="select_timezone",
            prompt=f"Which clock (timezone) was used when '{evidence.original_filename}' was recorded?",
            explanation=(
                f"{validation.timezone_required_timestamps} record(s) do not include a timezone offset "
                "(like +05:30 or Z). CaseChronicle never guesses a timezone silently so your timeline stays accurate."
            ),
            options=list(COMMON_INVESTIGATION_TIMEZONES),
            recommended_value=case_default_tz or "UTC",
            sample_values={ts_col: sample_ts},
        )
        return QuickImportFileResult(
            evidence_id=evidence.id,
            filename=evidence.original_filename,
            status="needs_input",
            total_records=validation.total_records,
            usable_records=validation.valid_records,
            attention_records=validation.invalid_records,
            assumptions=assumptions,
            questions=[q],
            applied_mapping=candidate_mapping,
            source_timezone=None,
            timestamp_format=explicit_fmt,
            message="Please choose the timezone these records came from.",
        )

    if validation.timezone_required_timestamps == 0 and validation.valid_records > 0 and not explicit_tz:
        assumptions.append(
            "All valid dates already included explicit timezone offsets (no timezone guess needed)."
        )

    # 5. Save confirmed mapping & run idempotent import
    save_evidence_mappings(
        db,
        evidence_id=evidence.id,
        payload=FieldMappingUpdateRequest(
            mapping=candidate_mapping,
            source_timezone=explicit_tz,
            timestamp_format=explicit_fmt,
            confirm=True,
        ),
    )
    import_summary = import_evidence_events(db, evidence.id)

    record_audit_log(
        db,
        action="quick_import_completed",
        case_id=case_id,
        entity_type="evidence_file",
        entity_id=str(evidence.id),
        details={
            "filename": evidence.original_filename,
            "total_records": import_summary.validation.total_records,
            "usable_records": import_summary.valid_events_count,
            "attention_records": import_summary.quarantined_events_count,
            "assumptions": assumptions,
            "source_timezone": explicit_tz,
            "timestamp_format": explicit_fmt,
        },
    )
    db.commit()

    return QuickImportFileResult(
        evidence_id=evidence.id,
        filename=evidence.original_filename,
        status="done",
        total_records=import_summary.validation.total_records,
        usable_records=import_summary.valid_events_count,
        attention_records=import_summary.quarantined_events_count,
        assumptions=assumptions,
        questions=[],
        applied_mapping=candidate_mapping,
        source_timezone=explicit_tz,
        timestamp_format=explicit_fmt,
        message=import_summary.message,
    )


def run_quick_import(
    db: Session,
    *,
    case_id: uuid.UUID,
    payload: QuickImportRequest,
) -> QuickImportResponse:
    """Execute Quick Import across a list of evidence files for a case."""
    case = get_case_or_404(db, case_id)

    file_results: list[QuickImportFileResult] = []
    for ev_id in payload.evidence_ids:
        ans = payload.answers.get(ev_id)
        res = _process_single_file_quick_import(
            db,
            case_id=case.id,
            case_default_tz=case.default_timezone,
            evidence_id=ev_id,
            file_answers=ans,
            global_tz=payload.default_timezone,
            auto_accept=payload.auto_accept_high_confidence,
        )
        file_results.append(res)

    completed = sum(1 for item in file_results if item.status == "done")
    needs_input = sum(1 for item in file_results if item.status == "needs_input")
    overall_status = "needs_input" if needs_input > 0 else "done"

    return QuickImportResponse(
        case_id=case.id,
        status=overall_status,
        total_files=len(file_results),
        completed_files=completed,
        needs_input_files=needs_input,
        files=file_results,
    )
