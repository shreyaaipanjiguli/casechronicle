"""Response schemas for health and readiness endpoints."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class DatabaseHealth(BaseModel):
    """Database connectivity status summary."""

    connected: bool
    dialect: str
    error: str | None = None


class HealthResponse(BaseModel):
    """Response payload for GET /api/v1/health."""

    status: Literal["ok", "degraded"]
    service: str
    version: str
    environment: str
    timestamp_utc: datetime
    database: DatabaseHealth
