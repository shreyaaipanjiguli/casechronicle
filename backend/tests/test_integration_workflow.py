"""End-to-end integration test across Case, Evidence, Preview, Mapping, Validation, and Import."""

import hashlib
import uuid
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.event import Event
from app.models.evidence import EvidenceFile


def test_full_phase2_phase3_investigation_intake_workflow(
    client: TestClient,
    db_session: Session,
) -> None:
    """Verify Case -> Upload -> Preview -> Map -> Validate -> Import -> Preservation."""
    # 1. Create Case
    case_res = client.post(
        "/api/v1/cases",
        json={"title": "End-to-End Intake Integration", "default_timezone": "America/New_York"},
    )
    assert case_res.status_code == 201
    case_id = case_res.json()["id"]

    # 2. Upload CSV containing valid, missing, invalid, and DST-ambiguous timestamps
    csv_content = (
        "event_time,action,user,source_ip\n"
        "2025-11-01 12:00:00,login,alice,192.0.2.10\n"
        "2025-11-02 01:30:00,transfer,alice,192.0.2.10\n"
        ",heartbeat,system,192.0.2.1\n"
        "bad-date-value,logout,alice,192.0.2.10\n"
    ).encode("utf-8")
    expected_sha256 = hashlib.sha256(csv_content).hexdigest()

    up_res = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", ("session_events.csv", csv_content, "text/csv"))],
    )
    assert up_res.status_code == 201
    evidence_id = up_res.json()["files"][0]["id"]

    # 3. Preview Evidence
    prev_res = client.get(f"/api/v1/evidence/{evidence_id}/preview?limit=10&offset=0")
    assert prev_res.status_code == 200
    preview = prev_res.json()
    assert preview["total_records"] == 4
    assert preview["detected_headers"] == ["event_time", "action", "user", "source_ip"]
    assert len(preview["records"]) == 4

    # 4. Inspect Auto Suggestions, Save Mapping without Timezone first, verify timezone_required
    map_get = client.get(f"/api/v1/evidence/{evidence_id}/mappings").json()
    assert map_get["suggestions"]["timestamp"]["source_field"] == "event_time"
    assert map_get["suggestions"]["timestamp"]["verified"] is False

    # Validate draft without timezone -> requires_timezone_selection must be True
    val_no_tz = client.post(
        f"/api/v1/evidence/{evidence_id}/validate",
        json={
            "mapping": {
                "timestamp": "event_time",
                "event_type": "action",
                "user": "user",
                "ip": "source_ip",
            },
            "source_timezone": None,
        },
    )
    assert val_no_tz.status_code == 200
    assert val_no_tz.json()["requires_timezone_selection"] is True
    assert val_no_tz.json()["timezone_required_timestamps"] == 2
    assert val_no_tz.json()["ready_for_import"] is False

    # Save & confirm mapping WITH explicit source timezone
    map_put = client.put(
        f"/api/v1/evidence/{evidence_id}/mappings",
        json={
            "mapping": {
                "timestamp": "event_time",
                "event_type": "action",
                "user": "user",
                "ip": "source_ip",
            },
            "source_timezone": "America/New_York",
            "confirm": True,
        },
    )
    assert map_put.status_code == 200
    assert map_put.json()["is_confirmed"] is True

    # 5. Validate with confirmed mapping & timezone
    val_res = client.post(f"/api/v1/evidence/{evidence_id}/validate")
    assert val_res.status_code == 200
    summary = val_res.json()
    assert summary["total_records"] == 4
    assert summary["valid_records"] == 1
    assert summary["invalid_records"] == 3
    assert summary["ambiguous_timestamps"] == 1
    assert summary["missing_timestamps"] == 1
    assert summary["invalid_timestamps"] == 1
    assert summary["ready_for_import"] is True

    # 6. Import events (and re-import idempotently)
    imp_1 = client.post(f"/api/v1/evidence/{evidence_id}/import")
    assert imp_1.status_code == 200
    assert imp_1.json()["imported_events_count"] == 4
    assert imp_1.json()["valid_events_count"] == 1
    assert imp_1.json()["quarantined_events_count"] == 3

    imp_2 = client.post(f"/api/v1/evidence/{evidence_id}/import")
    assert imp_2.status_code == 200

    # Confirm DB has exact 4 rows (idempotent) and quarantined rows are preserved
    ev_uuid = uuid.UUID(evidence_id)
    events = list(
        db_session.scalars(
            select(Event).where(Event.evidence_file_id == ev_uuid).order_by(Event.record_index)
        ).all()
    )
    assert len(events) == 4
    assert events[0].parse_status == "valid"
    assert events[0].raw_timestamp == "2025-11-01 12:00:00"
    assert events[1].parse_status == "ambiguous_dst"
    assert events[2].parse_status == "missing_timestamp"
    assert events[3].parse_status == "invalid_timestamp"
    assert events[3].raw_timestamp == "bad-date-value"

    # 7. Confirm original uploaded file on disk remains byte-identical
    db_file = db_session.get(EvidenceFile, ev_uuid)
    assert db_file is not None
    disk_bytes = Path(db_file.stored_path).read_bytes()
    assert disk_bytes == csv_content
    assert hashlib.sha256(disk_bytes).hexdigest() == expected_sha256
