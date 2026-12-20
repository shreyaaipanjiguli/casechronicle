"""Focused deterministic unit & API tests for pattern rules R1-R8 and configurable rule settings."""

from fastapi.testclient import TestClient


def _ingest_events(client: TestClient, *, csv_text: str, tz: str = "UTC") -> str:
    case_id = client.post(
        "/api/v1/cases",
        json={"title": "Rules Test Case", "default_timezone": tz},
    ).json()["id"]
    up = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", ("events.csv", csv_text.encode("utf-8"), "text/csv"))],
    ).json()
    ev_id = up["files"][0]["id"]
    assert client.post(
        f"/api/v1/cases/{case_id}/quick-import",
        json={"evidence_ids": [ev_id], "default_timezone": tz},
    ).status_code == 200
    assert client.post(f"/api/v1/cases/{case_id}/analyze").status_code == 200
    return case_id


def _find_rule(client: TestClient, case_id: str, rule_id: str) -> dict:
    findings = client.get(f"/api/v1/cases/{case_id}/findings").json()
    matches = [f for f in findings if f["finding_type"] == f"pattern_rule_{rule_id.lower()}"]
    assert matches, f"Expected finding for {rule_id}, got {[f['finding_type'] for f in findings]}"
    item = matches[0]
    assert item["description"].startswith("Pattern to review:")
    assert item["description"].endswith("This is a pattern to review, not evidence of wrongdoing.")
    assert item["details_json"]["rule_id"] == rule_id
    assert len(item["details_json"]["event_ids"]) >= 1
    return item


def test_rule_r1_many_addresses(client: TestClient) -> None:
    csv_text = (
        "timestamp,event_type,user_id,ip_address,device_id\n"
        "2026-12-18T10:00:00Z,login,alice,192.0.2.1,dev1\n"
        "2026-12-18T10:05:00Z,file_access,alice,198.51.100.2,dev1\n"
        "2026-12-18T10:10:00Z,download,alice,203.0.113.3,dev1\n"
    )
    case_id = _ingest_events(client, csv_text=csv_text)
    f = _find_rule(client, case_id, "R1")
    assert "3 distinct ip" in f["description"].lower()


def test_rule_r2_shared_device(client: TestClient) -> None:
    csv_text = (
        "timestamp,event_type,user_id,ip_address,device_id\n"
        "2026-12-18T10:00:00Z,login,alice,192.0.2.1,shared_kiosk\n"
        "2026-12-18T10:12:00Z,login,bob,192.0.2.2,shared_kiosk\n"
    )
    case_id = _ingest_events(client, csv_text=csv_text)
    f = _find_rule(client, case_id, "R2")
    assert "shared_kiosk" in f["description"]


def test_rule_r3_transaction_without_login(client: TestClient) -> None:
    csv_text = (
        "timestamp,event_type,user_id,transaction_id\n"
        "2026-12-18T12:00:00Z,transaction,alice,TX-9001\n"
    )
    case_id = _ingest_events(client, csv_text=csv_text)
    _find_rule(client, case_id, "R3")


def test_rule_r4_activity_after_logout(client: TestClient) -> None:
    csv_text = (
        "timestamp,event_type,user_id\n"
        "2026-12-18T09:00:00Z,login,alice\n"
        "2026-12-18T09:30:00Z,logout,alice\n"
        "2026-12-18T09:35:00Z,file_access,alice\n"
    )
    case_id = _ingest_events(client, csv_text=csv_text)
    _find_rule(client, case_id, "R4")


def test_rule_r5_activity_burst(client: TestClient) -> None:
    rows = ["timestamp,event_type,user_id"] + [
        f"2026-12-18T10:0{i // 2}:{(i % 2) * 20:02d}Z,file_access,alice"
        for i in range(8)
    ]
    case_id = _ingest_events(client, csv_text="\n".join(rows))
    f = _find_rule(client, case_id, "R5")
    assert "8 events" in f["description"]


def test_rule_r6_quiet_gap(client: TestClient) -> None:
    csv_text = (
        "timestamp,event_type,user_id\n"
        "2026-12-18T09:00:00Z,login,alice\n"
        "2026-12-18T12:00:00Z,logout,alice\n"
    )
    case_id = _ingest_events(client, csv_text=csv_text)
    f = _find_rule(client, case_id, "R6")
    assert "3.00-hour" in f["description"]


def test_rule_r7_outside_working_hours_and_configurable_settings(client: TestClient) -> None:
    csv_text = (
        "timestamp,event_type,user_id\n"
        "2026-12-18T22:15:00Z,login,alice\n"
    )
    case_id = _ingest_events(client, csv_text=csv_text, tz="UTC")
    f = _find_rule(client, case_id, "R7")

    # Mark finding reviewed to verify settings change + re-analyze preserves review note
    rev = client.patch(
        f"/api/v1/findings/{f['id']}",
        json={"review_status": "verified", "reviewer_notes": "Planned late shift."},
    )
    assert rev.status_code == 200

    # Update thresholds so 08:00-23:00 is considered working hours & verify audit log + reset
    settings_res = client.get(f"/api/v1/cases/{case_id}/rule-settings").json()
    updated_thresholds = dict(settings_res["thresholds"])
    updated_thresholds["work_hours_end"] = 23
    put_res = client.put(
        f"/api/v1/cases/{case_id}/rule-settings",
        json=updated_thresholds,
    )
    assert put_res.status_code == 200
    assert put_res.json()["thresholds"]["work_hours_end"] == 23

    # Re-analyze: reviewed R7 finding stays preserved, and reset works cleanly
    assert client.post(f"/api/v1/cases/{case_id}/analyze").status_code == 200
    f_after = [
        item for item in client.get(f"/api/v1/cases/{case_id}/findings").json()
        if item["id"] == f["id"]
    ][0]
    assert f_after["review_status"] == "verified"
    assert f_after["reviewer_notes"] == "Planned late shift."

    reset_res = client.put(
        f"/api/v1/cases/{case_id}/rule-settings?reset_to_defaults=true",
        json=updated_thresholds,
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["thresholds"]["work_hours_end"] == 20

    audits = client.get(f"/api/v1/cases/{case_id}/audit-logs").json()
    assert any(a["action"] == "rule_settings_updated" for a in audits)


def test_rule_r8_access_then_download(client: TestClient) -> None:
    csv_text = (
        "timestamp,event_type,user_id,device_id\n"
        "2026-12-18T10:00:00Z,file_access,alice,dev1\n"
        "2026-12-18T10:07:00Z,download,alice,dev1\n"
    )
    case_id = _ingest_events(client, csv_text=csv_text)
    _find_rule(client, case_id, "R8")
