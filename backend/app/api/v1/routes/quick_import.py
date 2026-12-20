"""API routes for guided Quick Import and one-click Demo Loader."""

import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.quick_import import (
    DemoLoadRequest,
    DemoLoadResponse,
    QuickImportRequest,
    QuickImportResponse,
)
from app.services import demo_service, quick_import_service

router = APIRouter(tags=["Quick Import & Demo"])


@router.post(
    "/cases/{case_id}/quick-import",
    response_model=QuickImportResponse,
    status_code=status.HTTP_200_OK,
    summary="Guided one-step Quick Import with minimal investigator questions",
)
def quick_import_endpoint(
    case_id: uuid.UUID,
    payload: QuickImportRequest,
    db: Session = Depends(get_db),
) -> QuickImportResponse:
    """Run deterministic field detection, validation, and idempotent import with explicit assumptions."""
    return quick_import_service.run_quick_import(
        db,
        case_id=case_id,
        payload=payload,
    )


@router.post(
    "/demo/load",
    response_model=DemoLoadResponse,
    status_code=status.HTTP_200_OK,
    summary="Create and process a genuine fictional demo investigation",
)
async def load_demo_endpoint(
    payload: DemoLoadRequest | None = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DemoLoadResponse:
    """Load committed demo-evidence files through upload, Quick Import, and correlation analysis."""
    return await demo_service.load_demo_investigation(
        db,
        settings=settings,
        force_new=payload.force_new if payload else False,
    )
