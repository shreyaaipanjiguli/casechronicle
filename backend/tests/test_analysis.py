"""Tests for Phase 5 Exact Identifier Correlation, Duplicate Detection, Findings, and Idempotency."""

import json

from fastapi.testclient import TestClient


def _setup_correlation_case(client: TestClient) -> tuple[str, list[str]]:
    case_id = client.post(
        "/api/v1/cases",
        json={"title": "Correlation & Duplicate Analysis Case", "default_timezone": "UTC"},
    ).json()["id"]

    # File A: Auth logs (includes an identical duplicate row & cross-source shared identifiers)
    auth_csv = (
        "timestamp,event_type,user,source_ip,device_id,summary\n"
        "2026-06-10T10:00:00Z,login,alice,198.51.100.10,DEV-A1,Portal login\n"
        "2026-06-10T10:00:00Z,login,alice,198.51.100.10,DEV-A1,Portal login duplicate\n"
        ",heartbeat,system,,,Missing timestamp for data quality\n"
    ).encode("utf-8")

    # File B: Payment JSON sharing alice, 198.51.100.10, and DEV-A1
    payment_json = json.dumps(
        [
            {
                "timestamp": "2026-06-10T10:05:00Z",
                "event_type": "wire_transfer",
                "user": "alice",
                "source_ip": "198.51.100.10",
                "device_id": "DEV-A1",
                "transaction_id": "TXN-7788",
                "summary": "Outbound wire",
            }
        ]
    ).encode("utf-8")

    upload_res = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[
            ("files", ("auth.csv", auth_csv, "text/csv")),
            ("files", ("payments.json", payment_json, "application/json")),
        ],
    ).json()
    ev_a, ev_b = upload_res["files"][0]["id"], upload_res["files"][1]["id"]

    client.put(
        f"/api/v1/evidence/{ev_a}/mappings",
        json={
            "mapping": {
                "timestamp": "timestamp",
                "event_type": "event_type",
                "user": "user",
                "ip": "source_ip",
                "device": "device_id",
                "summary": "summary",
            },
            "source_timezone": "UTC",
            "confirm": True,
        },
    )
    client.put(
        f"/api/v1/evidence/{ev_b}/mappings",
        json={
            "mapping": {
                "timestamp": "timestamp",
                "event_type": "event_type",
                "user": "user",
                "ip": "source_ip",
                "device": "device_id",
                "transaction": "transaction_id",
                "summary": "summary",
            },
            "source_timezone": "UTC",
            "confirm": True,
        },
    )
    assert client.post(f"/api/v1/evidence/{ev_a}/import").status_code == 200
    assert client.post(f"/api/v1/evidence/{ev_b}/import").status_code == 200

    return case_id, [ev_a, ev_b]


def test_correlation_duplicate_detection_and_findings_workflow(client: TestClient) -> None:
    """Verify exact correlation, non-destructive duplicate flagging, findings generation, and review."""
    case_id, _ = _setup_correlation_case(client)

    # Run deterministic analysis
    res = client.post(f"/api/v1/cases/{case_id}/analyze")
    assert res.status_code == 200
    summary = res.json()
    assert summary["analyzed_events_count"] == 4
    assert summary["duplicate_groups_count"] == 1
    assert summary["flagged_duplicate_events_count"] == 2
    assert summary["cross_source_entities_count"] == 3  # alice, 198.51.100.10, DEV-A1

    # Duplicate events are flagged but NEVER deleted (timeline still has all 3 valid events)
    tl_all = client.get(f"/api/v1/cases/{case_id}/timeline").json()
    assert tl_all["total"] == 3
    tl_dups = client.get(f"/api/v1/cases/{case_id}/timeline?duplicate_only=true").json()
    assert tl_dups["total"] == 2
    dup_ids = {item["duplicate_group_id"] for item in tl_dups["items"]}
    assert len(dup_ids) == 1
    assert next(iter(dup_ids)).startswith("DUP-")

    # Entities list & cross-source filter & epistemic honesty note
    cross_entities = client.get(
        f"/api/v1/cases/{case_id}/entities?cross_source_only=true"
    ).json()
    assert len(cross_entities) == 3
    for ent in cross_entities:
        assert "do not prove identity" in ent["epistemic_note"].lower()
        assert ent["source_file_count"] == 2

    # Entity detail shows chronologically ordered linked events
    alice_entity = next(e for e in cross_entities if e["identifier_value"] == "alice")
    ent_detail = client.get(f"/api/v1/entities/{alice_entity['id']}").json()
    assert len(ent_detail["events"]) == 3

    # Findings include duplicate_event, shared_identifier_cluster, and missing_field
    findings = client.get(f"/api/v1/cases/{case_id}/findings").json()
    types = {f["finding_type"] for f in findings}
    assert {"duplicate_event", "shared_identifier_cluster", "missing_field"}.issubset(types)

    # Investigator reviews a finding -> persisted & audited
    dup_finding = next(f for f in findings if f["finding_type"] == "duplicate_event")
    review_res = client.patch(
        f"/api/v1/findings/{dup_finding['id']}",
        json={
            "review_status": "verified",
            "reviewer_notes": "Confirmed retry duplicate from auth proxy.",
        },
    )
    assert review_res.status_code == 200
    assert review_res.json()["review_status"] == "verified"
    assert review_res.json()["reviewer_notes"] == "Confirmed retry duplicate from auth proxy."

    # Idempotency check: re-running correlate preserves review_status & notes and does not duplicate findings
    rerun = client.post(f"/api/v1/cases/{case_id}/correlate")
    assert rerun.status_code == 200
    assert rerun.json()["findings_total"] == summary["findings_total"]

    findings_after = client.get(f"/api/v1/cases/{case_id}/findings").json()
    dup_after = next(f for f in findings_after if f["id"] == dup_finding["id"])
    assert dup_after["review_status"] == "verified"
    assert dup_after["reviewer_notes"] == "Confirmed retry duplicate from auth proxy."

    # Audit log captures case_analyzed and finding_reviewed
    audit_actions = {
        a["action"] for a in client.get(f"/api/v1/cases/{case_id}/audit-logs").json()
    }
    assert {"case_analyzed", "finding_reviewed"}.issubset(audit_actions)


def test_analysis_case_isolation(client: TestClient) -> None:
    """Verify entities and findings cannot be accessed or reviewed across case boundaries."""
    case_a, _ = _setup_correlation_case(client)
    case_b = client.post("/api/v1/cases", json={"title": "Isolated Case B"}).json()["id"]

    client.post(f"/api/v1/cases/{case_a}/analyze")
    entities_a = client.get(f"/api/v1/cases/{case_a}/entities").json()
    findings_a = client.get(f"/api/v1/cases/{case_a}/findings").json()

    assert client.get(f"/api/v1/cases/{case_b}/entities").json() == []
    assert client.get(f"/api/v1/cases/{case_b}/findings").json() == []

    # Guarded cross-case entity and finding access rejected with 404
    assert (
        client.get(f"/api/v1/entities/{entities_a[0]['id']}?case_id={case_b}").status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/v1/findings/{findings_a[0]['id']}?case_id={case_b}",
            json={"review_status": "dismissed"},
        ).status_code
        == 404
    )
