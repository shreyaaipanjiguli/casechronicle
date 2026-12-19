"""Tests for deterministic field detection, manual mapping, and validation."""

from fastapi.testclient import TestClient

from app.services.mapping_service import detect_field_suggestions


def test_deterministic_synonym_detection_returns_reasons_and_unverified() -> None:
    """Verify all major forensic field categories are detected deterministically without claiming verification."""
    headers = [
        "event_time",
        "action",
        "account_id",
        "client_ip",
        "device_identifier",
        "txn_id",
        "record_id",
    ]
    suggestions = detect_field_suggestions(headers)

    assert suggestions["timestamp"]["source_field"] == "event_time"
    assert suggestions["event_type"]["source_field"] == "action"
    assert suggestions["user"]["source_field"] == "account_id"
    assert suggestions["ip"]["source_field"] == "client_ip"
    assert suggestions["device"]["source_field"] == "device_identifier"
    assert suggestions["transaction"]["source_field"] == "txn_id"
    assert suggestions["event_id"]["source_field"] == "record_id"

    for item in suggestions.values():
        assert item["verified"] is False
        assert item["reason"]
        assert item["confidence"] in {"high", "medium"}


def test_manual_mapping_validation_and_reuse_hints(client: TestClient) -> None:
    """Verify saving manual mapping, rejecting missing/invalid fields, and cross-file reuse hints."""
    case_id = client.post("/api/v1/cases", json={"title": "Mapping Case"}).json()["id"]

    csv_a = b"ts,evt,usr\n2026-05-01 10:00:00,login,bob\n"
    csv_b = b"ts,evt,usr\n2026-05-01 11:00:00,logout,bob\n"

    up = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[
            ("files", ("file_a.csv", csv_a, "text/csv")),
            ("files", ("file_b.csv", csv_b, "text/csv")),
        ],
    ).json()
    ev_a, ev_b = up["files"][0]["id"], up["files"][1]["id"]

    # Missing required timestamp mapping -> 422
    res_missing = client.put(
        f"/api/v1/evidence/{ev_a}/mappings",
        json={"mapping": {"event_type": "evt"}, "source_timezone": "UTC", "confirm": True},
    )
    assert res_missing.status_code == 422

    # Invalid column name -> 422
    res_bad_col = client.put(
        f"/api/v1/evidence/{ev_a}/mappings",
        json={"mapping": {"timestamp": "nonexistent_col"}, "source_timezone": "UTC"},
    )
    assert res_bad_col.status_code == 422

    # Valid manual mapping on file A
    res_save = client.put(
        f"/api/v1/evidence/{ev_a}/mappings",
        json={
            "mapping": {"timestamp": "ts", "event_type": "evt", "user": "usr"},
            "source_timezone": "America/New_York",
            "confirm": True,
        },
    )
    assert res_save.status_code == 200
    saved = res_save.json()
    assert saved["is_confirmed"] is True
    assert saved["mapping"]["timestamp"] == "ts"
    assert saved["source_timezone"] == "America/New_York"

    # File B sees File A's confirmed mapping as a reusable hint and sample column previews
    res_b = client.get(f"/api/v1/evidence/{ev_b}/mappings").json()
    assert res_b["is_confirmed"] is False
    assert len(res_b["reusable_mappings"]) == 1
    assert res_b["reusable_mappings"][0]["source_filename"] == "file_a.csv"
    assert res_b["reusable_mappings"][0]["mapping"]["timestamp"] == "ts"
    assert res_b["sample_values"]["ts"] == ["2026-05-01 11:00:00"]
    assert res_b["sample_values"]["evt"] == ["logout"]
    assert res_b["sample_values"]["usr"] == ["bob"]
