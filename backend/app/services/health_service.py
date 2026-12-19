"""Health check service verifying live database connectivity."""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.database import check_database_connection
from app.schemas.health import DatabaseHealth, HealthResponse


def get_health_status(db: Session, settings: Settings) -> HealthResponse:
    """Compute genuine backend health status including a database probe."""
    connected, error_message = check_database_connection(db)
    dialect = db.bind.dialect.name if db.bind is not None else "unknown"

    return HealthResponse(
        status="ok" if connected else "degraded",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        timestamp_utc=datetime.now(timezone.utc),
        database=DatabaseHealth(
            connected=connected,
            dialect=dialect,
            error=error_message,
        ),
    )
