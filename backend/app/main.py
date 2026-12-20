"""FastAPI application entrypoint and lifecycle configuration."""

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.database import build_engine, init_db
from app.core.exceptions import register_exception_handlers


def create_application(custom_settings: Settings | None = None) -> FastAPI:
    """Create and configure the CaseChronicle FastAPI application."""
    settings = custom_settings or get_settings()

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        """Initialize required directories and optionally create the database schema."""
        settings.upload_dir.mkdir(parents=True, exist_ok=True)

        if settings.auto_create_db:
            startup_engine = build_engine(settings.database_url)
            try:
                init_db(startup_engine)
            finally:
                startup_engine.dispose()

        yield

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "CaseChronicle — Digital Crime Timeline Reconstructor API. "
            "Turn scattered digital records into one clear, traceable investigation timeline."
        ),
        debug=settings.debug,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url=f"{settings.api_v1_prefix}/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition", "X-Report-Id", "X-Generated-At-UTC"],
    )

    register_exception_handlers(app)
    app.include_router(api_v1_router, prefix=settings.api_v1_prefix)

    return app


app = create_application()
