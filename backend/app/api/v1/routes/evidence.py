"""Evidence upload, preservation, preview, mapping, validation, and import routes."""

import uuid

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.evidence import (
    EvidenceFileResponse,
    EvidencePreviewResponse,
    EvidenceUploadResponse,
    FieldMappingResponse,
    FieldMappingUpdateRequest,
    ImportSummaryResponse,
    ValidationSummaryRequest,
    ValidationSummaryResponse,
)
from app.services import evidence_service

router = APIRouter(tags=["Evidence & Mapping"])


@router.post(
    "/cases/{case_id}/evidence",
    response_model=EvidenceUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload one or more CSV/JSON evidence files",
)
async def upload_evidence_endpoint(
    case_id: uuid.UUID,
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> EvidenceUploadResponse:
    """Validate, hash (SHA-256), and preserve original evidence files for a case."""
    return await evidence_service.upload_evidence_files(
        db,
        case_id=case_id,
        files=files,
        settings=settings,
    )


@router.get(
    "/cases/{case_id}/evidence",
    response_model=list[EvidenceFileResponse],
    summary="List evidence files for a case",
)
def list_case_evidence_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> list[EvidenceFileResponse]:
    """List preserved evidence artifacts belonging to a case."""
    return evidence_service.list_case_evidence(db, case_id)


@router.get(
    "/evidence/{evidence_id}",
    response_model=EvidenceFileResponse,
    summary="Get evidence file metadata",
)
def get_evidence_endpoint(
    evidence_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> EvidenceFileResponse:
    """Return metadata and SHA-256 hash for an evidence file."""
    return evidence_service.get_evidence_detail(db, evidence_id)


@router.get(
    "/evidence/{evidence_id}/preview",
    response_model=EvidencePreviewResponse,
    summary="Preview parsed records and structural issues from preserved evidence",
)
def preview_evidence_endpoint(
    evidence_id: uuid.UUID,
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> EvidencePreviewResponse:
    """Preview parsed rows, detected headers, and invalid records."""
    return evidence_service.get_evidence_preview(
        db,
        evidence_id=evidence_id,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/evidence/{evidence_id}/mappings",
    response_model=FieldMappingResponse,
    summary="Get detected field suggestions and current mappings",
)
def get_evidence_mappings_endpoint(
    evidence_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> FieldMappingResponse:
    """Return deterministic field suggestions, saved mapping, and reusable case mappings."""
    return evidence_service.get_evidence_mappings(db, evidence_id)


@router.put(
    "/evidence/{evidence_id}/mappings",
    response_model=FieldMappingResponse,
    summary="Save and confirm field mappings and source timezone",
)
def save_evidence_mappings_endpoint(
    evidence_id: uuid.UUID,
    payload: FieldMappingUpdateRequest,
    db: Session = Depends(get_db),
) -> FieldMappingResponse:
    """Validate and store investigator field mappings."""
    return evidence_service.save_evidence_mappings(
        db,
        evidence_id=evidence_id,
        payload=payload,
    )


@router.post(
    "/evidence/{evidence_id}/validate",
    response_model=ValidationSummaryResponse,
    summary="Validate timestamps and mappings prior to importing",
)
def validate_evidence_endpoint(
    evidence_id: uuid.UUID,
    payload: ValidationSummaryRequest | None = None,
    db: Session = Depends(get_db),
) -> ValidationSummaryResponse:
    """Run dry-run validation summary for an evidence file."""
    return evidence_service.validate_evidence_processing(
        db,
        evidence_id=evidence_id,
        draft_mapping=payload.mapping if payload else None,
        draft_timezone=payload.source_timezone if payload else None,
        draft_timestamp_format=payload.timestamp_format if payload else None,
        draft_clock_offset_seconds=payload.clock_offset_seconds if payload else None,
    )


@router.post(
    "/evidence/{evidence_id}/import",
    response_model=ImportSummaryResponse,
    summary="Idempotently import normalized and quarantined events",
)
def import_evidence_endpoint(
    evidence_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> ImportSummaryResponse:
    """Persist normalized Event rows and quarantined invalid records in a transaction."""
    return evidence_service.import_evidence_events(db, evidence_id)
