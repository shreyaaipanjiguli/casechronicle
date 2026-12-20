"""API routes for Swimlane Overview, Connection Graph, Activity Heatmap, and Deterministic Story View."""

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.visuals import (
    CaseStoryResponse,
    ConnectionGraphResponse,
    GroupByMode,
    TimelineOverviewResponse,
)
from app.services import visuals_service

router = APIRouter(tags=["Visual Exploration"])


@router.get(
    "/cases/{case_id}/timeline/overview",
    response_model=TimelineOverviewResponse,
    summary="Visual swimlane lanes and activity heatmap capped at 5,000 events",
)
def get_timeline_overview_endpoint(
    case_id: uuid.UUID,
    group_by: GroupByMode = Query(default="user", description="Lane grouping: user, ip, device, or source"),
    db: Session = Depends(get_db),
) -> TimelineOverviewResponse:
    """Return grouped swimlane points, quiet gaps, and date x hour heatmap."""
    return visuals_service.get_timeline_overview(db, case_id=case_id, group_by=group_by)


@router.get(
    "/cases/{case_id}/graph",
    response_model=ConnectionGraphResponse,
    summary="Deterministic exact-identifier connection graph",
)
def get_connection_graph_endpoint(
    case_id: uuid.UUID,
    limit: int = Query(default=60, ge=5, le=200, description="Maximum identifier nodes to include"),
    db: Session = Depends(get_db),
) -> ConnectionGraphResponse:
    """Return deterministic graph nodes and weighted co-occurrence edges."""
    return visuals_service.get_connection_graph(db, case_id=case_id, limit=limit)


@router.get(
    "/cases/{case_id}/story",
    response_model=CaseStoryResponse,
    summary="Deterministic plain-English session story (no AI)",
)
def get_case_story_endpoint(
    case_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> CaseStoryResponse:
    """Return neutral template-based activity paragraphs linked to event IDs."""
    return visuals_service.get_case_story(db, case_id=case_id)
