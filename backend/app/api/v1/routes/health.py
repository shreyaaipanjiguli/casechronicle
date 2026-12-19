"""Health check endpoint."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.health import HealthResponse
from app.services.health_service import get_health_status

router = APIRouter(tags=["Health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Backend and database health check",
    responses={
        status.HTTP_200_OK: {"description": "Backend and database are healthy"},
        status.HTTP_503_SERVICE_UNAVAILABLE: {"description": "Database check failed"},
    },
)
def health_check(
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> HealthResponse:
    """Return live backend health status and database connectivity."""
    health = get_health_status(db=db, settings=settings)
    if not health.database.connected:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return health
