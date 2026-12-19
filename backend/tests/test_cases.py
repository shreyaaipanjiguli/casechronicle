"""Tests for Case Management API endpoints and non-destructive archival."""

import uuid

from fastapi.testclient import TestClient


def test_create_list_get_update_and_archive_case(client: TestClient) -> None:
    """Verify full lifecycle of case management endpoints."""
    # Create
    create_res = client.post(
        "/api/v1/cases",
        json={
            "title": "Unauthorized Wire Transfer Investigation",
            "description": "Correlate auth logs and payment ledger exports.",
            "case_number": "CC-2026-0042",
            "default_timezone": "America/New_York",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    case_id = created["id"]
    assert created["case_number"] == "CC-2026-0042"
    assert created["status"] == "open"
    assert created["evidence_count"] == 0
    assert created["archived_at"] is None

    # Duplicate reference conflict
    dup_res = client.post(
        "/api/v1/cases",
        json={"title": "Duplicate Case Ref", "case_number": "CC-2026-0042"},
    )
    assert dup_res.status_code == 409

    # List
    list_res = client.get("/api/v1/cases")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1
    assert list_res.json()[0]["id"] == case_id

    # Retrieve
    get_res = client.get(f"/api/v1/cases/{case_id}")
    assert get_res.status_code == 200
    assert get_res.json()["title"] == "Unauthorized Wire Transfer Investigation"

    # Update
    patch_res = client.patch(
        f"/api/v1/cases/{case_id}",
        json={
            "title": "Wire Transfer Incident — Updated",
            "status": "in_review",
            "default_timezone": "UTC",
        },
    )
    assert patch_res.status_code == 200
    updated = patch_res.json()
    assert updated["title"] == "Wire Transfer Incident — Updated"
    assert updated["status"] == "in_review"
    assert updated["default_timezone"] == "UTC"

    # Archive (safe non-destructive delete)
    archive_res = client.delete(f"/api/v1/cases/{case_id}")
    assert archive_res.status_code == 200
    archive_payload = archive_res.json()
    assert archive_payload["case"]["status"] == "archived"
    assert archive_payload["case"]["archived_at"] is not None
    assert "non_destructive_archive" in archive_payload["policy"]

    # Excluded from default list, included when include_archived=true
    assert client.get("/api/v1/cases").json() == []
    with_archived = client.get("/api/v1/cases?include_archived=true").json()
    assert len(with_archived) == 1
    assert with_archived[0]["status"] == "archived"

    # Audit trail recorded create, update, archive
    audit_res = client.get(f"/api/v1/cases/{case_id}/audit-logs")
    assert audit_res.status_code == 200
    actions = {item["action"] for item in audit_res.json()}
    assert {"case_created", "case_updated", "case_archived"}.issubset(actions)


def test_case_invalid_ids_and_validation_errors(client: TestClient) -> None:
    """Verify 404 for unknown UUID and 422 for malformed UUID or invalid timezone."""
    unknown_id = str(uuid.uuid4())
    assert client.get(f"/api/v1/cases/{unknown_id}").status_code == 404
    assert client.patch(f"/api/v1/cases/{unknown_id}", json={"title": "Test"}).status_code == 404
    assert client.delete(f"/api/v1/cases/{unknown_id}").status_code == 404

    assert client.get("/api/v1/cases/not-a-uuid").status_code == 422

    bad_tz = client.post(
        "/api/v1/cases",
        json={"title": "Invalid TZ Case", "default_timezone": "Mars/Olympus"},
    )
    assert bad_tz.status_code == 422
