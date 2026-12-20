"""PDF investigation report generation routes."""

from typing import Literal
import uuid

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services import report_service

router = APIRouter(tags=["Reports"])


@router.post(
    "/cases/{case_id}/reports/pdf",
    summary="Generate and download a traceable PDF investigation report for a case",
    responses={
        200: {
            "content": {"application/pdf": {}},
            "description": "Downloadable ReportLab PDF investigation report",
        }
    },
)
def generate_case_pdf_report_endpoint(
    case_id: uuid.UUID,
    timeline_limit: int = Query(
        default=200,
        ge=1,
        le=2000,
        description="Maximum timeline events rendered in the PDF (truncation is explicitly disclosed)",
    ),
    report_mode: Literal["full", "short"] = Query(
        default="full",
        description="Report length mode: 'full' (all sections & inventory) or 'short' (~3-page executive summary)",
    ),
    db: Session = Depends(get_db),
) -> Response:
    """Generate a ReportLab PDF investigation report from actual database records."""
    generated = report_service.generate_case_pdf_report(
        db,
        case_id=case_id,
        timeline_limit=timeline_limit,
        report_mode=report_mode,
    )
    return Response(
        content=generated.pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{generated.filename}"',
            "X-Report-Id": generated.report_id,
            "X-Generated-At-UTC": generated.generated_at_utc.isoformat(),
        },
    )
