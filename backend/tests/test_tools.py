"""Tests for Phase F investigator tools: Bookmarks, Quick Timeline Filters, Filtered Exports, Integrity Verification, Clock Offset, Formats, and PDF modes."""

import json
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.evidence import EvidenceFile
from app.services.parsing_service import parse_evidence_bytes
from tests.test_reports import _extract_pdf_text


def test_more_input_formats_semicolon_tsv_jsonl_and_nested_json() -> None:
    """Verify semicolon-CSV, TSV, JSONL (preserving malformed lines), and nested JSON flattening."""
    semi = parse_evidence_bytes(
        b"timestamp;event_type;user\n2026-12-18T10:00:00Z;login;alice\n",
        "csv",
    )
    assert semi.is_valid_structure is True
    assert semi.headers == ["timestamp", "event_type", "user"]
    assert semi.records[0].raw_record["user"] == "alice"

    tsv = parse_evidence_bytes(
        b"timestamp\tevent_type\tuser\n2026-12-18T10:05:00Z\tlogout\talice\n",
        "tsv",
    )
    assert tsv.is_valid_structure is True
    assert tsv.records[0].raw_record["event_type"] == "logout"

    nested = parse_evidence_bytes(
        json.dumps(
            [{"ts": "2026-12-18T10:00:00Z", "actor": {"name": "alice", "ip": "192.0.2.1"}}]
        ).encode("utf-8"),
        "json",
    )
    assert nested.is_valid_structure is True
    assert "actor.name" in nested.headers
    assert nested.records[0].raw_record["actor.ip"] == "192.0.2.1"

    jsonl = parse_evidence_bytes(
        b'{"timestamp":"2026-12-18T10:00:00Z","event":"login"}\n{broken json}\n',
        "jsonl",
    )
    assert jsonl.is_valid_structure is True
    assert jsonl.total_records == 2
    assert jsonl.structurally_valid_records == 1
    assert jsonl.structurally_invalid_records == 1


def test_clock_offset_bookmarks_quick_filters_export_verify_and_short_pdf(
    client: TestClient,
    db_session: Session,
) -> None:
    """Verify end-to-end investigator tools: clock offset, bookmarks, quick filters, exports, SHA-256 verify, and PDF modes."""
    import uuid

    case_id = client.post(
        "/api/v1/cases",
        json={"title": "Investigator Tools Case", "default_timezone": "UTC"},
    ).json()["id"]

    csv_a = (
        "timestamp,event_type,user_id,source_ip,summary\n"
        "2026-12-18T10:05:00Z,login,alice,192.0.2.10,Clock was 5m fast\n"
        "2026-12-18T10:15:00Z,transaction,alice,192.0.2.10,No prior login window\n"
    ).encode("utf-8")
    jsonl_b = (
        '{"timestamp":"2026-12-18T10:20:00Z","event_type":"download","actor":{"user":"alice"},"summary":"Cross-source match"}\n'
    ).encode("utf-8")

    up = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[
            ("files", ("fast_clock.csv", csv_a, "text/csv")),
            ("files", ("nested_log.jsonl", jsonl_b, "application/x-ndjson")),
        ],
    )
    assert up.status_code == 201
    ev_a, ev_b = up.json()["files"][0]["id"], up.json()["files"][1]["id"]

    # Confirm fast_clock.csv with -300 seconds (-5 minutes) clock offset correction
    map_a = client.put(
        f"/api/v1/evidence/{ev_a}/mappings",
        json={
            "mapping": {
                "timestamp": "timestamp",
                "event_type": "event_type",
                "user": "user_id",
                "ip": "source_ip",
                "summary": "summary",
            },
            "source_timezone": "UTC",
            "clock_offset_seconds": -300,
            "confirm": True,
        },
    )
    assert map_a.status_code == 200
    assert map_a.json()["clock_offset_seconds"] == -300
    assert client.post(f"/api/v1/evidence/{ev_a}/import").status_code == 200

    map_b = client.put(
        f"/api/v1/evidence/{ev_b}/mappings",
        json={
            "mapping": {
                "timestamp": "timestamp",
                "event_type": "event_type",
                "user": "actor.user",
                "summary": "summary",
            },
            "source_timezone": "UTC",
            "confirm": True,
        },
    )
    assert map_b.status_code == 200
    assert client.post(f"/api/v1/evidence/{ev_b}/import").status_code == 200

    assert client.post(f"/api/v1/cases/{case_id}/analyze").status_code == 200

    tl = client.get(f"/api/v1/cases/{case_id}/timeline").json()
    assert tl["total"] == 3
    first_ev = tl["items"][0]
    # 10:05:00Z adjusted by -300s => 10:00:00Z while raw_timestamp stays untouched!
    assert first_ev["raw_timestamp"] == "2026-12-18T10:05:00Z"
    assert first_ev["normalized_timestamp_utc"].startswith("2026-12-18T10:00:00")

    # Bookmark first event & filter by bookmarked_only / cross_source_only
    bm_res = client.post(
        f"/api/v1/cases/{case_id}/bookmarks",
        json={"event_id": first_ev["id"], "note": "Initial sign-in after clock fix"},
    )
    assert bm_res.status_code == 200
    assert len(client.get(f"/api/v1/cases/{case_id}/bookmarks").json()) == 1

    tl_bm = client.get(f"/api/v1/cases/{case_id}/timeline?bookmarked_only=true").json()
    assert tl_bm["total"] == 1
    assert tl_bm["items"][0]["is_bookmarked"] is True

    tl_cross = client.get(f"/api/v1/cases/{case_id}/timeline?cross_source_only=true").json()
    assert tl_cross["total"] == 3  # all 3 share alice across both files

    # Filtered CSV & JSON export
    exp_csv = client.get(f"/api/v1/cases/{case_id}/timeline/export?format=csv&bookmarked_only=true")
    assert exp_csv.status_code == 200
    assert "Initial sign-in" in exp_csv.text or "Clock was 5m fast" in exp_csv.text

    exp_json = client.get(f"/api/v1/cases/{case_id}/timeline/export?format=json")
    assert exp_json.status_code == 200
    assert exp_json.json()["exported_count"] == 3

    # Verify all evidence integrity (OK then simulated tamper MISMATCH + restore)
    v_ok = client.post(f"/api/v1/cases/{case_id}/evidence/verify").json()
    assert v_ok["all_ok"] is True
    assert v_ok["ok_count"] == 2

    ef_obj = db_session.get(EvidenceFile, uuid.UUID(ev_a))
    assert ef_obj is not None
    p = Path(ef_obj.stored_path)
    orig = p.read_bytes()
    try:
        p.write_bytes(orig + b"\n")
        v_bad = client.post(f"/api/v1/cases/{case_id}/evidence/verify").json()
        assert v_bad["all_ok"] is False
        assert v_bad["mismatch_count"] == 1
        assert v_bad["files"][0]["status"] == "MISMATCH"
    finally:
        p.write_bytes(orig)

    # Full and Short PDF modes include bookmarks, clock offset, and integrity check results
    full_pdf = client.post(f"/api/v1/cases/{case_id}/reports/pdf?report_mode=full")
    assert full_pdf.status_code == 200
    txt = _extract_pdf_text(full_pdf.content)
    assert "Bookmarked Key Events" in txt
    assert "Clock offset correction" in txt
    assert "1 mismatch" in txt.lower() or "MISMATCH" in txt or "Last integrity check" in txt

    short_pdf = client.post(f"/api/v1/cases/{case_id}/reports/pdf?report_mode=short")
    assert short_pdf.status_code == 200
    assert short_pdf.content[:4] == b"%PDF"

    # Delete bookmark works
    del_bm = client.delete(f"/api/v1/cases/{case_id}/bookmarks/{first_ev['id']}")
    assert del_bm.status_code == 200
    assert client.get(f"/api/v1/cases/{case_id}/bookmarks").json() == []
