"""Correlation, Duplicate Detection, Entities, and Findings Review API routes."""

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.analysis import (
    CaseAnalysisResponse,
    EntityDetailResponse,
    EntitySummaryResponse,
    FindingResponse,
    FindingReviewRequest,
    RuleSettingsResponse,
    RuleThresholds,
)
from app.services import analysis_service, rules_service

router = APIRouter(tags=["Correlation & Findings"])


@router.post(
    "/cases/{case_id}/analyze",
    response_model=CaseAnalysisResponse,
    summary="Run duplicate detection, exact identifier correlation, and data-quality findings",
)
def analyze_case_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> CaseAnalysisResponse:
    """Run deterministic case analysis without deleting duplicates or claiming identity proof."""
    return analysis_service.run_case_analysis(db, case_id)


@router.post(
    "/cases/{case_id}/correlate",
    response_model=CaseAnalysisResponse,
    summary="Correlate exact identifiers and flag duplicates/findings for a case",
)
def correlate_case_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> CaseAnalysisResponse:
    """Alias route for deterministic correlation, duplicate detection, and findings generation."""
    return analysis_service.run_case_analysis(db, case_id)


@router.get(
    "/cases/{case_id}/entities",
    response_model=list[EntitySummaryResponse],
    summary="List exact identifier entities observed in a case",
)
def list_case_entities_endpoint(
    case_id: uuid.UUID,
    entity_type: str | None = Query(default=None),
    min_events: int = Query(default=1, ge=1),
    cross_source_only: bool = Query(default=False),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[EntitySummaryResponse]:
    """List exact identifier entities linked across case events."""
    return analysis_service.list_case_entities(
        db,
        case_id=case_id,
        entity_type=entity_type,
        min_events=min_events,
        cross_source_only=cross_source_only,
        search=search,
    )


@router.get(
    "/entities/{entity_id}",
    response_model=EntityDetailResponse,
    summary="Inspect a correlated entity and its linked events",
)
def get_entity_detail_endpoint(
    entity_id: uuid.UUID,
    case_id: uuid.UUID | None = Query(default=None),
    db: Session = Depends(get_db),
) -> EntityDetailResponse:
    """Return entity metadata and every linked event in chronological order."""
    return analysis_service.get_entity_detail(db, entity_id=entity_id, case_id=case_id)


@router.get(
    "/cases/{case_id}/findings",
    response_model=list[FindingResponse],
    summary="List data-quality, duplicate, and correlation findings for a case",
)
def list_case_findings_endpoint(
    case_id: uuid.UUID,
    finding_type: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    review_status: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[FindingResponse]:
    """List deterministic findings generated for a case."""
    return analysis_service.list_case_findings(
        db,
        case_id=case_id,
        finding_type=finding_type,
        severity=severity,
        review_status=review_status,
    )


@router.patch(
    "/findings/{finding_id}",
    response_model=FindingResponse,
    summary="Update investigator review status and notes on a finding",
)
def review_finding_endpoint(
    finding_id: uuid.UUID,
    payload: FindingReviewRequest,
    case_id: uuid.UUID | None = Query(default=None, description="Optional case ownership guard"),
    db: Session = Depends(get_db),
) -> FindingResponse:
    """Persist analyst verification or dismissal decision on a finding."""
    return analysis_service.review_finding(
        db, finding_id=finding_id, payload=payload, case_id=case_id
    )


@router.get(
    "/cases/{case_id}/rule-settings",
    response_model=RuleSettingsResponse,
    summary="Get deterministic pattern-rule thresholds and rule descriptions for a case",
)
def get_rule_settings_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> RuleSettingsResponse:
    """Return active rule thresholds, defaults, and R1-R8 explanations."""
    return rules_service.get_rule_settings(db, case_id)


@router.put(
    "/cases/{case_id}/rule-settings",
    response_model=RuleSettingsResponse,
    summary="Update deterministic pattern-rule thresholds for a case",
)
def update_rule_settings_endpoint(
    case_id: uuid.UUID,
    payload: RuleThresholds,
    reset_to_defaults: bool = Query(default=False, description="Reset thresholds back to defaults"),
    db: Session = Depends(get_db),
) -> RuleSettingsResponse:
    """Persist rule threshold adjustments and record change in AuditLog."""
    return rules_service.update_rule_settings(
        db,
        case_id=case_id,
        thresholds=payload,
        reset_to_defaults=reset_to_defaults,
    )
