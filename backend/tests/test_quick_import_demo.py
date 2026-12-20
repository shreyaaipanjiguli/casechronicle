"""Tests for Phase B Quick Import and One-Click Demo Loader endpoints."""

from fastapi.testclient import TestClient

from tests.test_reports import _extract_pdf_text


def test_quick_import_auto_imports_and_asks_only_necessary_questions(
    client: TestClient,
) -> None:
    """Verify Quick Import handles auto-suggestions, naive-timezone questions, Unix epoch prompts, audit logs, and PDF assumptions."""
    case_id = client.post(
        "/api/v1/cases",
        json={"title": "Quick Import Audit Case", "default_timezone": "Asia/Kolkata"},
    ).json()["id"]

    # File 1: Naive timestamps -> should ask select_timezone once before importing
    naive_csv = (
        "event_time,action,user_id,source_ip\n"
        "2026-12-18 09:00:00,login,alice,192.0.2.10\n"
        "2026-12-18 09:30:00,logout,alice,192.0.2.10\n"
    ).encode("utf-8")

    # File 2: Unusual column names + Unix epoch seconds -> should ask timestamp column then unix unit
    custom_csv = (
        "recorded_epoch,what_happened,who\n"
        "1766048400,login,alice\n"
    ).encode("utf-8")

    up_res = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[
            ("files", ("naive_events.csv", naive_csv, "text/csv")),
            ("files", ("custom_epoch.csv", custom_csv, "text/csv")),
        ],
    )
    assert up_res.status_code == 201
    ev_naive, ev_custom = up_res.json()["files"][0]["id"], up_res.json()["files"][1]["id"]

    # Pass 1: No answers yet -> naive asks select_timezone, custom asks select_timestamp_column
    step1 = client.post(
        f"/api/v1/cases/{case_id}/quick-import",
        json={"evidence_ids": [ev_naive, ev_custom]},
    )
    assert step1.status_code == 200
    d1 = step1.json()
    assert d1["status"] == "needs_input"
    assert d1["needs_input_files"] == 2
    assert d1["files"][0]["questions"][0]["question_type"] == "select_timezone"
    assert d1["files"][1]["questions"][0]["question_type"] == "select_timestamp_column"

    # Pass 2: Supply timezone for naive file and timestamp_column for custom file -> custom asks confirm_timestamp_unit
    step2 = client.post(
        f"/api/v1/cases/{case_id}/quick-import",
        json={
            "evidence_ids": [ev_naive, ev_custom],
            "answers": {
                ev_naive: {"source_timezone": "Asia/Kolkata"},
                ev_custom: {"timestamp_column": "recorded_epoch"},
            },
        },
    )
    assert step2.status_code == 200
    d2 = step2.json()
    assert d2["status"] == "needs_input"
    assert d2["files"][0]["status"] == "done"
    assert d2["files"][0]["usable_records"] == 2
    assert d2["files"][1]["status"] == "needs_input"
    assert d2["files"][1]["questions"][0]["question_type"] == "confirm_timestamp_unit"

    # Pass 3: Confirm Unix seconds -> all done!
    step3 = client.post(
        f"/api/v1/cases/{case_id}/quick-import",
        json={
            "evidence_ids": [ev_naive, ev_custom],
            "answers": {
                ev_naive: {"source_timezone": "Asia/Kolkata"},
                ev_custom: {
                    "timestamp_column": "recorded_epoch",
                    "timestamp_format": "unix_seconds",
                },
            },
        },
    )
    assert step3.status_code == 200
    d3 = step3.json()
    assert d3["status"] == "done"
    assert d3["completed_files"] == 2
    assert d3["files"][1]["usable_records"] == 1
    assert any("unix seconds" in a.lower() for a in d3["files"][1]["assumptions"])

    # Audit log & PDF report both contain recorded Quick Import assumptions
    audit_res = client.get(f"/api/v1/cases/{case_id}/audit-logs").json()
    qi_audits = [a for a in audit_res if a["action"] == "quick_import_completed"]
    assert len(qi_audits) >= 2

    pdf_res = client.post(f"/api/v1/cases/{case_id}/reports/pdf")
    assert pdf_res.status_code == 200
    pdf_text = _extract_pdf_text(pdf_res.content)
    assert "Recorded Import Assumptions" in pdf_text
    assert "Asia/Kolkata" in pdf_text


def test_one_click_demo_loader_uses_real_pipeline_and_prevents_duplicates(
    client: TestClient,
) -> None:
    """Verify POST /api/v1/demo/load runs real upload, Quick Import, and analysis."""
    res1 = client.post("/api/v1/demo/load")
    assert res1.status_code == 200
    d1 = res1.json()
    assert d1["is_fictional_sample"] is True
    assert d1["reused_existing"] is False
    assert d1["evidence_count"] >= 3
    assert d1["imported_events_count"] >= 18
    assert d1["attention_records_count"] >= 2
    assert d1["entities_count"] > 0
    assert d1["findings_count"] > 0

    # Calling again without force_new reuses the open demo investigation
    res2 = client.post("/api/v1/demo/load", json={"force_new": False})
    assert res2.status_code == 200
    d2 = res2.json()
    assert d2["reused_existing"] is True
    assert d2["case_id"] == d1["case_id"]

    # Deliberate force_new creates a fresh sample case
    res3 = client.post("/api/v1/demo/load", json={"force_new": True})
    assert res3.status_code == 200
    d3 = res3.json()
    assert d3["reused_existing"] is False
    assert d3["case_id"] != d1["case_id"]
