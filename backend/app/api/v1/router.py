"""Version 1 API router aggregation."""

from fastapi import APIRouter

from app.api.v1.routes.analysis import router as analysis_router
from app.api.v1.routes.cases import router as cases_router
from app.api.v1.routes.evidence import router as evidence_router
from app.api.v1.routes.health import router as health_router
from app.api.v1.routes.quick_import import router as quick_import_router
from app.api.v1.routes.reports import router as reports_router
from app.api.v1.routes.timeline import router as timeline_router
from app.api.v1.routes.tools import router as tools_router
from app.api.v1.routes.visuals import router as visuals_router

api_v1_router = APIRouter()
api_v1_router.include_router(health_router)
api_v1_router.include_router(cases_router)
api_v1_router.include_router(evidence_router)
api_v1_router.include_router(quick_import_router)
api_v1_router.include_router(timeline_router)
api_v1_router.include_router(tools_router)
api_v1_router.include_router(visuals_router)
api_v1_router.include_router(analysis_router)
api_v1_router.include_router(reports_router)
