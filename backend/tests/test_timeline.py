"""Tests for Phase 4 Unified Timeline, Event Detail, Raw Source Inspection, and Invalid Records."""

import hashlib
import json
import uuid
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.evidence import EvidenceFile


def _ingest_case_evidence(
    client: TestClient,
    *,
    title: str,
    files: list[tuple[str, bytes, str]],
    mapping: dict[str, str],
    source_timezone: str | None = "UTC",
) -> tuple[str, list[str]]:
    case_id = client.post(
        "/api/v1/cases",
        json={"title": title, "default_timezone": source_timezone or "UTC"},
    ).json()["id"]

    upload_res = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", item) for item in files],
    )
    assert upload_res.status_code == 201
    evidence_ids = [f["id"] for f in upload_res.json()["files"]]

    for ev_id in evidence_ids:
        map_res = client.put(
            f"/api/v1/evidence/{ev_id}/mappings",
            json={
                "mapping": mapping,
                "source_timezone": source_timezone,
                "confirm": True,
            },
        )
        assert map_res.status_code == 200
        imp_res = client.post(f"/api/v1/evidence/{ev_id}/import")
        assert imp_res.status_code == 200

    return case_id, evidence_ids


def test_unified_timeline_ordering_pagination_and_filters(client: TestClient) -> None:
    """Verify multi-source chronological UTC timeline, pagination, and all filter parameters."""
    csv_bytes = (
        "Custom Timestamp Header,Event Kind,Account Name,Client IP,Host Device,Txn Ref,Msg\n"
        "2026-06-01 09:00:00,login,alice,198.51.100.5,workstation-1,,User logged in\n"
        "2026-06-01 11:30:00,wire_transfer,alice,198.51.100.5,workstation-1,TXN-9001,Initiated wire\n"
        ",heartbeat,system,,,,Missing timestamp quarantined\n"
        "not-a-date,logout,alice,198.51.100.5,workstation-1,,Bad date quarantined\n"
    ).encode("utf-8")

    json_bytes = json.dumps(
        [
            {
                "Custom Timestamp Header": "2026-06-01T15:00:00+05:30",  # 09:30:00 UTC
                "Event Kind": "token_refresh",
                "Account Name": "bob",
                "Client IP": "203.0.113.44",
                "Host Device": "mobile-9",
                "Txn Ref": "TXN-555",
                "Msg": "Refreshed session token",
            }
        ]
    ).encode("utf-8")

    case_id, evidence_ids = _ingest_case_evidence(
        client,
        title="Multi-Source Timeline Case",
        files=[
            ("auth.csv", csv_bytes, "text/csv"),
            ("tokens.json", json_bytes, "application/json"),
        ],
        mapping={
            "timestamp": "Custom Timestamp Header",
            "event_type": "Event Kind",
            "user": "Account Name",
            "ip": "Client IP",
            "device": "Host Device",
            "transaction": "Txn Ref",
            "summary": "Msg",
        },
        source_timezone="UTC",
    )

    # Default timeline excludes quarantined records -> 3 valid normalized events ordered ASC
    tl_asc = client.get(f"/api/v1/cases/{case_id}/timeline?order=asc&page=1&page_size=2")
    assert tl_asc.status_code == 200
    body_asc = tl_asc.json()
    assert body_asc["total"] == 3
    assert body_asc["total_pages"] == 2
    assert len(body_asc["items"]) == 2
    assert [i["event_type"] for i in body_asc["items"]] == ["login", "token_refresh"]

    # Page 2
    tl_p2 = client.get(f"/api/v1/cases/{case_id}/timeline?order=asc&page=2&page_size=2").json()
    assert [i["event_type"] for i in tl_p2["items"]] == ["wire_transfer"]

    # DESC order
    tl_desc = client.get(f"/api/v1/cases/{case_id}/timeline?order=desc").json()
    assert [i["event_type"] for i in tl_desc["items"]] == ["wire_transfer", "token_refresh", "login"]

    # Filter by evidence_file_id
    by_file = client.get(
        f"/api/v1/cases/{case_id}/timeline?evidence_file_id={evidence_ids[1]}"
    ).json()
    assert by_file["total"] == 1
    assert by_file["items"][0]["source_filename"] == "tokens.json"

    # Filter by event_type, user, ip, device, transaction, search, and UTC date range
    assert client.get(f"/api/v1/cases/{case_id}/timeline?event_type=wire_transfer").json()["total"] == 1
    assert client.get(f"/api/v1/cases/{case_id}/timeline?user=bob").json()["total"] == 1
    assert client.get(f"/api/v1/cases/{case_id}/timeline?ip=198.51.100.5").json()["total"] == 2
    assert client.get(f"/api/v1/cases/{case_id}/timeline?device=mobile-9").json()["total"] == 1
    assert client.get(f"/api/v1/cases/{case_id}/timeline?transaction=TXN-9001").json()["total"] == 1
    assert client.get(f"/api/v1/cases/{case_id}/timeline?search=Initiated").json()["total"] == 1
    range_res = client.get(
        f"/api/v1/cases/{case_id}/timeline",
        params={"start_utc": "2026-06-01T09:15:00Z", "end_utc": "2026-06-01T10:00:00Z"},
    ).json()
    assert range_res["total"] == 1
    assert range_res["items"][0]["event_type"] == "token_refresh"

    # Available filters derived from real DB rows
    assert len(body_asc["available_filters"]["evidence_files"]) == 2
    assert "wire_transfer" in body_asc["available_filters"]["event_types"]


def test_event_detail_raw_inspection_and_integrity_check(
    client: TestClient,
    db_session: Session,
) -> None:
    """Verify event detail, exact original source record preservation, and disk SHA-256 verification."""
    csv_bytes = (
        "Original Time Col,Action,Actor,Extra Metadata\n"
        "2026-06-02T08:15:00Z,ssh_login,admin_user,raw_note_preserved\n"
    ).encode("utf-8")
    expected_sha = hashlib.sha256(csv_bytes).hexdigest()

    case_id, evidence_ids = _ingest_case_evidence(
        client,
        title="Source Traceability Case",
        files=[("ssh_events.csv", csv_bytes, "text/csv")],
        mapping={"timestamp": "Original Time Col", "event_type": "Action", "user": "Actor"},
        source_timezone="UTC",
    )

    event_id = client.get(f"/api/v1/cases/{case_id}/timeline").json()["items"][0]["id"]

    # Event detail
    detail_res = client.get(f"/api/v1/events/{event_id}")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["case_id"] == case_id
    assert detail["source_filename"] == "ssh_events.csv"
    assert detail["record_index"] == 1
    assert detail["raw_timestamp"] == "2026-06-02T08:15:00Z"
    assert detail["extracted_identifiers"]["user"] == "admin_user"
    assert detail["original_record_reference"]["sha256_hash"] == expected_sha

    # Raw source inspection preserves untouched original keys and unmapped columns
    raw_res = client.get(f"/api/v1/events/{event_id}/raw")
    assert raw_res.status_code == 200
    raw = raw_res.json()
    assert raw["source_verification"] == "preserved_file_sha256_verified"
    assert raw["evidence_sha256"] == expected_sha
    assert raw["raw_record"] == {
        "Original Time Col": "2026-06-02T08:15:00Z",
        "Action": "ssh_login",
        "Actor": "admin_user",
        "Extra Metadata": "raw_note_preserved",
    }

    # Case isolation check: querying with another case_id fails cleanly
    other_case_id = client.post("/api/v1/cases", json={"title": "Other Case"}).json()["id"]
    assert client.get(f"/api/v1/events/{event_id}?case_id={other_case_id}").status_code == 404
    assert client.get(f"/api/v1/events/{event_id}/raw?case_id={other_case_id}").status_code == 404

    # Tampering with preserved file triggers integrity failure rather than returning altered data
    ev_file = db_session.get(EvidenceFile, uuid.UUID(evidence_ids[0]))
    assert ev_file is not None
    stored_path = Path(ev_file.stored_path)
    original_disk_bytes = stored_path.read_bytes()
    try:
        stored_path.write_bytes(b"tampered")
        tamper_res = client.get(f"/api/v1/events/{event_id}/raw")
        assert tamper_res.status_code == 500
    finally:
        stored_path.write_bytes(original_disk_bytes)


def test_invalid_records_endpoint_captures_all_quarantine_categories(
    client: TestClient,
) -> None:
    """Verify missing, invalid, ambiguous DST, nonexistent DST, and structural errors surface accurately."""
    csv_bytes = (
        "ts,evt,usr\n"
        "2025-11-01 12:00:00,ok_event,alice\n"
        ",missing_ts_event,alice\n"
        "gibberish-ts,invalid_ts_event,alice\n"
        "2025-11-02 01:30:00,ambig_dst_event,alice\n"
        "2025-03-09 02:30:00,nonexistent_dst_event,alice\n"
        "2025-11-01 12:05:00,ragged_row\n"
    ).encode("utf-8")

    case_id, _ = _ingest_case_evidence(
        client,
        title="Quarantine Breakdown Case",
        files=[("mixed.csv", csv_bytes, "text/csv")],
        mapping={"timestamp": "ts", "event_type": "evt", "user": "usr"},
        source_timezone="America/New_York",
    )

    # Timeline has only 1 valid event
    assert client.get(f"/api/v1/cases/{case_id}/timeline").json()["total"] == 1

    # Invalid records endpoint exposes all 5 quarantined records with breakdown
    inv_res = client.get(f"/api/v1/cases/{case_id}/invalid-records")
    assert inv_res.status_code == 200
    inv = inv_res.json()
    assert inv["total"] == 5
    assert inv["breakdown"] == {
        "missing_timestamps": 1,
        "invalid_timestamps": 1,
        "timezone_required": 0,
        "ambiguous_dst": 1,
        "nonexistent_dst": 1,
        "structural_errors": 1,
    }

    # Filter by specific parse_status
    dst_only = client.get(
        f"/api/v1/cases/{case_id}/invalid-records?parse_status=ambiguous_dst"
    ).json()
    assert dst_only["total"] == 1
    assert dst_only["items"][0]["record_index"] == 4
    assert dst_only["items"][0]["raw_timestamp"] == "2025-11-02 01:30:00"
