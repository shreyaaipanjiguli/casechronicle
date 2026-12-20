"""End-to-end tests exercising the full workflow with demo-evidence datasets and beginner-friendly APIs."""

from pathlib import Path

from fastapi.testclient import TestClient


DEMO_DIR = Path(__file__).resolve().parents[2] / "demo-evidence"


def test_demo_evidence_end_to_end_pipeline(client: TestClient) -> None:
    """Verify full workflow: create case -> upload demo files -> map -> validate -> import -> timeline filters -> analyze -> PDF."""
    assert (DEMO_DIR / "login_activity.csv").exists()
    assert (DEMO_DIR / "network_activity.json").exists()
    assert (DEMO_DIR / "quality_test.csv").exists()

    # 1. Create investigation case
    case_res = client.post(
        "/api/v1/cases",
        json={
            "title": "Demo Account Activity Check",
            "description": "E2E verification of demo digital record files.",
            "default_timezone": "UTC",
        },
    )
    assert case_res.status_code == 201
    case_id = case_res.json()["id"]

    # 2. Upload all 3 demo files together (20 raw records total)
    files_payload = [
        ("files", ("login_activity.csv", (DEMO_DIR / "login_activity.csv").read_bytes(), "text/csv")),
        ("files", ("network_activity.json", (DEMO_DIR / "network_activity.json").read_bytes(), "application/json")),
        ("files", ("quality_test.csv", (DEMO_DIR / "quality_test.csv").read_bytes(), "text/csv")),
    ]
    up_res = client.post(f"/api/v1/cases/{case_id}/evidence", files=files_payload)
    assert up_res.status_code == 201
    uploaded = up_res.json()["files"]
    assert len(uploaded) == 3

    ev_by_name = {item["original_filename"]: item for item in uploaded}
    assert ev_by_name["login_activity.csv"]["total_records"] == 10
    assert ev_by_name["network_activity.json"]["total_records"] == 5
    assert ev_by_name["quality_test.csv"]["total_records"] == 5

    # 3. Preview, verify deterministic suggestions + sample values, confirm mapping, validate, and import
    for filename, item in ev_by_name.items():
        ev_id = item["id"]
        prev_res = client.get(f"/api/v1/evidence/{ev_id}/preview")
        assert prev_res.status_code == 200

        map_get = client.get(f"/api/v1/evidence/{ev_id}/mappings")
        assert map_get.status_code == 200
        map_data = map_get.json()
        assert map_data["sample_values"]

        auto_mapping = {
            canonical: info["source_field"]
            for canonical, info in map_data["suggestions"].items()
            if info.get("source_field")
        }
        assert "timestamp" in auto_mapping, f"timestamp not suggested for {filename}"

        put_res = client.put(
            f"/api/v1/evidence/{ev_id}/mappings",
            json={
                "mapping": auto_mapping,
                "source_timezone": "UTC",
                "confirm": True,
            },
        )
        assert put_res.status_code == 200

        val_res = client.post(f"/api/v1/evidence/{ev_id}/validate")
        assert val_res.status_code == 200
        imp_res = client.post(f"/api/v1/evidence/{ev_id}/import")
        assert imp_res.status_code == 200

    # 4. Verify quality_test.csv has 3 valid and 2 invalid (missing + unparseable)
    invalid_res = client.get(f"/api/v1/cases/{case_id}/invalid-records")
    assert invalid_res.status_code == 200
    assert invalid_res.json()["total"] == 2

    # 5. Verify timeline totals and activity_category filtering
    tl_all = client.get(f"/api/v1/cases/{case_id}/timeline")
    assert tl_all.status_code == 200
    assert tl_all.json()["total"] == 18

    tl_login = client.get(
        f"/api/v1/cases/{case_id}/timeline?activity_category=login"
    )
    assert tl_login.status_code == 200
    assert tl_login.json()["total"] > 0
    assert all(
        (item["event_type"] or "").lower() in {"login", "logout"}
        for item in tl_login.json()["items"]
    )

    tl_txn = client.get(
        f"/api/v1/cases/{case_id}/timeline?activity_category=transaction"
    )
    assert tl_txn.status_code == 200
    assert tl_txn.json()["total"] > 0

    # 6. Run correlation & findings analysis
    an_res = client.post(f"/api/v1/cases/{case_id}/analyze")
    assert an_res.status_code == 200
    an_data = an_res.json()
    assert an_data["analyzed_events_count"] == 20
    assert an_data["entities_count"] > 0
    assert an_data["findings_total"] > 0
    # quality_test.csv rows Q004 & Q005 share identical UTC timestamp, event_type, user, ip, device
    assert an_data["duplicate_groups_count"] == 1
    assert an_data["flagged_duplicate_events_count"] == 2

    # 7. Verify CaseResponse exposes accurate aggregate counts and timezone-aware UTC strings
    case_after = client.get(f"/api/v1/cases/{case_id}")
    assert case_after.status_code == 200
    case_data = case_after.json()
    assert case_data["evidence_count"] == 3
    assert case_data["valid_events_count"] == 18
    assert case_data["invalid_records_count"] == 2
    assert case_data["entities_count"] == an_data["entities_count"]
    assert case_data["findings_count"] == an_data["findings_total"]
    assert case_data["created_at"].endswith("Z") or case_data["created_at"].endswith("+00:00")
    first_ts = tl_all.json()["items"][0]["normalized_timestamp_utc"]
    assert first_ts.endswith("Z") or first_ts.endswith("+00:00")

    # 8. Export PDF report cleanly
    pdf_res = client.post(f"/api/v1/cases/{case_id}/reports/pdf")
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"].startswith("application/pdf")
    assert pdf_res.content[:4] == b"%PDF"


def test_full_18_record_demo_dataset_workflow(client: TestClient) -> None:
    """Verify the committed 18-record demo dataset: 16 usable events, 2 timestamp issues (FULL016/FULL017), FULL014/FULL015 kept distinct."""
    full_demo_path = DEMO_DIR / "casechronicle_full_demo.json"
    assert full_demo_path.exists(), "Committed fixture demo-evidence/casechronicle_full_demo.json is missing."

    case_id = client.post(
        "/api/v1/cases",
        json={
            "title": "18-Record Full Demo Verification",
            "default_timezone": "Asia/Kolkata",
        },
    ).json()["id"]

    up_res = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", ("casechronicle_full_demo.json", full_demo_path.read_bytes(), "application/json"))],
    )
    assert up_res.status_code == 201
    ev = up_res.json()["files"][0]
    ev_id = ev["id"]
    assert ev["total_records"] == 18

    prev = client.get(f"/api/v1/evidence/{ev_id}/preview").json()
    assert prev["total_records"] == 18

    map_data = client.get(f"/api/v1/evidence/{ev_id}/mappings").json()
    auto_mapping = {
        canonical: info["source_field"]
        for canonical, info in map_data["suggestions"].items()
        if info.get("source_field")
    }
    assert client.put(
        f"/api/v1/evidence/{ev_id}/mappings",
        json={"mapping": auto_mapping, "source_timezone": "Asia/Kolkata", "confirm": True},
    ).status_code == 200

    val_data = client.post(f"/api/v1/evidence/{ev_id}/validate").json()
    assert val_data["total_records"] == 18
    assert val_data["valid_records"] == 16
    assert val_data["invalid_records"] == 2

    imp_data = client.post(f"/api/v1/evidence/{ev_id}/import").json()
    assert imp_data["valid_events_count"] == 16
    assert imp_data["quarantined_events_count"] == 2

    tl_res = client.get(f"/api/v1/cases/{case_id}/timeline").json()
    assert tl_res["total"] == 16

    inv_res = client.get(f"/api/v1/cases/{case_id}/invalid-records").json()
    assert inv_res["total"] == 2
    assert inv_res["breakdown"]["missing_timestamps"] == 1
    assert inv_res["breakdown"]["invalid_timestamps"] == 1
    invalid_ext_ids = {item["raw_record"].get("event_id") for item in inv_res["items"]}
    assert invalid_ext_ids == {"FULL016", "FULL017"}

    an_res = client.post(f"/api/v1/cases/{case_id}/analyze").json()
    assert an_res["analyzed_events_count"] == 18
    assert an_res["duplicate_groups_count"] == 0
    assert an_res["entities_count"] > 0
    assert an_res["findings_total"] > 0

    pdf_res = client.post(f"/api/v1/cases/{case_id}/reports/pdf")
    assert pdf_res.status_code == 200
    assert pdf_res.content[:4] == b"%PDF"


def test_extended_story_demo_dataset_triggers_all_rules_and_features(client: TestClient) -> None:
    """Verify the 4-file extended story demo exercises Quick Import, Unix epochs, JSONL, quarantine, R1-R8, duplicates, and integrity verify."""
    story_files = [
        ("story_auth_sessions.csv", "text/csv"),
        ("story_file_activity_naive.csv", "text/csv"),
        ("story_unix_transactions.csv", "text/csv"),
        ("story_network_proxy.jsonl", "application/x-ndjson"),
    ]
    for name, _ in story_files:
        assert (DEMO_DIR / name).exists(), f"Missing story demo fixture: {name}"

    case_id = client.post(
        "/api/v1/cases",
        json={
            "title": "Extended Multi-Format Story Demo",
            "description": "Fictional cross-source investigation story covering R1-R8.",
            "default_timezone": "Asia/Kolkata",
        },
    ).json()["id"]

    up_res = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[
            ("files", (name, (DEMO_DIR / name).read_bytes(), mime))
            for name, mime in story_files
        ],
    )
    assert up_res.status_code == 201
    uploaded = {item["original_filename"]: item for item in up_res.json()["files"]}
    assert len(uploaded) == 4

    answers = {
        uploaded["story_auth_sessions.csv"]["id"]: {"source_timezone": "Asia/Kolkata"},
        uploaded["story_file_activity_naive.csv"]["id"]: {"source_timezone": "Asia/Kolkata"},
        uploaded["story_unix_transactions.csv"]["id"]: {
            "source_timezone": "Asia/Kolkata",
            "timestamp_format": "unix_seconds",
        },
        uploaded["story_network_proxy.jsonl"]["id"]: {"source_timezone": "Asia/Kolkata"},
    }
    qi_res = client.post(
        f"/api/v1/cases/{case_id}/quick-import",
        json={
            "evidence_ids": [item["id"] for item in uploaded.values()],
            "answers": answers,
            "default_timezone": "Asia/Kolkata",
        },
    )
    assert qi_res.status_code == 200
    qi_data = qi_res.json()
    assert qi_data["status"] == "done"
    assert sum(f["usable_records"] for f in qi_data["files"]) == 23
    assert sum(f["attention_records"] for f in qi_data["files"]) == 3

    an_res = client.post(f"/api/v1/cases/{case_id}/analyze")
    assert an_res.status_code == 200
    an_data = an_res.json()
    assert an_data["duplicate_groups_count"] >= 1

    findings = client.get(f"/api/v1/cases/{case_id}/findings").json()
    rule_ids = {
        (f.get("details_json") or {}).get("rule_id")
        for f in findings
        if isinstance(f.get("details_json"), dict) and f["details_json"].get("rule_id")
    }
    assert rule_ids == {"R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"}

    inv_res = client.get(f"/api/v1/cases/{case_id}/invalid-records").json()
    assert inv_res["total"] == 3

    verify_res = client.post(f"/api/v1/cases/{case_id}/evidence/verify").json()
    assert verify_res["ok_count"] == 4
    assert verify_res["mismatch_count"] == 0
    assert verify_res["all_ok"] is True

    pdf_res = client.post(f"/api/v1/cases/{case_id}/reports/pdf?report_mode=full")
    assert pdf_res.status_code == 200
    assert pdf_res.content[:4] == b"%PDF"
