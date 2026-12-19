"""Tests for the /api/v1/health endpoint and OpenAPI exposure."""

from fastapi.testclient import TestClient


def test_health_endpoint_returns_ok_and_database_status(client: TestClient) -> None:
    """Verify GET /api/v1/health returns genuine DB connectivity metadata."""
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "CaseChronicle API"
    assert payload["environment"] == "test"
    assert payload["database"]["connected"] is True
    assert payload["database"]["dialect"] == "sqlite"
    assert payload["database"]["error"] is None
    assert "timestamp_utc" in payload


def test_openapi_and_swagger_docs_are_available(client: TestClient) -> None:
    """Verify Swagger UI and versioned OpenAPI schema endpoints load."""
    openapi_response = client.get("/api/v1/openapi.json")
    assert openapi_response.status_code == 200
    assert "/api/v1/health" in openapi_response.json()["paths"]

    docs_response = client.get("/docs")
    assert docs_response.status_code == 200


def test_cors_allows_local_frontend_origin(client: TestClient) -> None:
    """Verify CORS headers permit requests from the local Vite dev server."""
    response = client.get(
        "/api/v1/health",
        headers={"Origin": "http://127.0.0.1:5173"},
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"

