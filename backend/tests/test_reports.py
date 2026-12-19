"""Tests for Phase 6 ReportLab PDF investigation report generation."""

import base64
import hashlib
import json
import re
import uuid
import zlib

from fastapi.testclient import TestClient


def _extract_pdf_text(pdf_bytes: bytes) -> str:
    """Decode ASCII85 + FlateDecode ReportLab PDF streams and extract literal text."""
    chunks: list[str] = []
    for match in re.finditer(rb"stream\r?\n(.*?)endstream", pdf_bytes, re.DOTALL):
        raw_stream = match.group(1).strip()
        decoded_bytes = raw_stream
        if decoded_bytes.endswith(b"~>"):
            try:
                decoded_bytes = base64.a85decode(decoded_bytes[:-2], adobe=False)
            except ValueError:
                pass
        try:
            decoded_text = zlib.decompress(decoded_bytes).decode("latin-1", errors="ignore")
        except zlib.error:
            decoded_text = decoded_bytes.decode("latin-1", errors="ignore")
        for lit in re.findall(r"\(((?:\\.|[^()])*)\)", decoded_text):
            cleaned = lit.replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\")
            chunks.append(cleaned)
    return " ".join(chunks)


def test_generate_full_case_pdf_report_and_verify_sections(client: TestClient) -> None:
    """Verify PDF export contains real DB records across all required A-K sections."""
    case_res = client.post(
        "/api/v1/cases",
        json={
            "title": "Treasury Wire & Auth Investigation <Audit>",
            "description": "Verify & correlate CSV + JSON logs with <special> characters.",
            "case_number": "CC-2026-RPT1",
            "default_timezone": "UTC",
        },
    )
    assert case_res.status_code == 201
    case_id = case_res.json()["id"]

    auth_csv = (
        "timestamp,event_type,user,source_ip,summary\n"
        "2026-06-15T08:00:00Z,login,alice,198.51.100.77,Initial login <ok>\n"
        "2026-06-15T08:00:00Z,login,alice,198.51.100.77,Initial login <ok>\n"
        ",heartbeat,system,,Missing timestamp row\n"
    ).encode("utf-8")
    pay_json = json.dumps(
        [
            {
                "timestamp": "2026-06-15T08:05:00Z",
                "event_type": "wire_transfer",
                "user": "alice",
                "source_ip": "198.51.100.77",
                "transaction_id": "TXN-8844",
                "summary": "Transfer & settlement",
            }
        ]
    ).encode("utf-8")
    auth_sha = hashlib.sha256(auth_csv).hexdigest()

    up = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[
            ("files", ("auth_export.csv", auth_csv, "text/csv")),
            ("files", ("payments_export.json", pay_json, "application/json")),
        ],
    ).json()
    ev_a, ev_b = up["files"][0]["id"], up["files"][1]["id"]

    for ev_id in (ev_a, ev_b):
        client.put(
            f"/api/v1/evidence/{ev_id}/mappings",
            json={
                "mapping": {
                    "timestamp": "timestamp",
                    "event_type": "event_type",
                    "user": "user",
                    "ip": "source_ip",
                    "transaction": "transaction_id" if ev_id == ev_b else None,
                    "summary": "summary",
                },
                "source_timezone": "UTC",
                "confirm": True,
            },
        )
        assert client.post(f"/api/v1/evidence/{ev_id}/import").status_code == 200

    assert client.post(f"/api/v1/cases/{case_id}/analyze").status_code == 200

    findings = client.get(f"/api/v1/cases/{case_id}/findings").json()
    dup_finding = next(f for f in findings if f["finding_type"] == "duplicate_event")
    client.patch(
        f"/api/v1/findings/{dup_finding['id']}",
        json={"review_status": "verified", "reviewer_notes": "Confirmed retry log."},
    )

    # Generate PDF report
    pdf_res = client.post(f"/api/v1/cases/{case_id}/reports/pdf")
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert "CaseChronicle_CC-2026-RPT1_" in pdf_res.headers["content-disposition"]
    assert pdf_res.headers.get("x-report-id", "").startswith("RPT-")
    assert pdf_res.content.startswith(b"%PDF-")

    extracted = _extract_pdf_text(pdf_res.content)
    for expected_fragment in [
        "CC-2026-RPT1",
        "PROTOTYPE INVESTIGATION REPORT",
        "Investigation Overview",
        "Evidence Inventory",
        "auth_export.csv",
        "payments_export.json",
        auth_sha[:24],
        "Methodology",
        "Unified Chronological Timeline",
        "wire_transfer",
        "Correlations",
        "198.51.100.77",
        "Duplicate Events",
        "DUP-",
        "Findings and Investigator Review",
        "Confirmed retry log.",
        "Data Quality and Limitations",
        "Audit History",
        "report_pdf_generated",
        "Disclaimer",
        "does not certify the authenticity",
    ]:
        assert expected_fragment in extracted, f"Missing expected PDF text: {expected_fragment}"

    # Verify audit log recorded report generation without exposing stored_path or secrets
    logs = client.get(f"/api/v1/cases/{case_id}/audit-logs").json()
    rpt_log = next(item for item in logs if item["action"] == "report_pdf_generated")
    assert "stored_path" not in (rpt_log["details_json"] or {})
    assert "database_url" not in (rpt_log["details_json"] or {})


def test_pdf_report_discloses_timeline_truncation_and_handles_empty_case(
    client: TestClient,
) -> None:
    """Verify timeline truncation disclosure and empty-case PDF generation."""
    # Empty case still yields valid PDF
    empty_id = client.post("/api/v1/cases", json={"title": "Empty Report Case"}).json()["id"]
    empty_pdf = client.post(f"/api/v1/cases/{empty_id}/reports/pdf")
    assert empty_pdf.status_code == 200
    assert empty_pdf.content.startswith(b"%PDF-")
    assert "No evidence files have been uploaded" in _extract_pdf_text(empty_pdf.content)

    # Case with 3 valid events requested with timeline_limit=1 discloses truncation
    case_id = client.post("/api/v1/cases", json={"title": "Truncated Timeline Case"}).json()["id"]
    csv_data = (
        "timestamp,event_type\n"
        "2026-06-20T01:00:00Z,evt_1\n"
        "2026-06-20T02:00:00Z,evt_2\n"
        "2026-06-20T03:00:00Z,evt_3\n"
    ).encode("utf-8")
    ev_id = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", ("three.csv", csv_data, "text/csv"))],
    ).json()["files"][0]["id"]
    client.put(
        f"/api/v1/evidence/{ev_id}/mappings",
        json={"mapping": {"timestamp": "timestamp", "event_type": "event_type"}, "source_timezone": "UTC", "confirm": True},
    )
    client.post(f"/api/v1/evidence/{ev_id}/import")

    trunc_res = client.post(f"/api/v1/cases/{case_id}/reports/pdf?timeline_limit=1")
    assert trunc_res.status_code == 200
    text = _extract_pdf_text(trunc_res.content)
    assert "TIMELINE TRUNCATION DISCLOSURE" in text
    assert "earliest 1 of 3" in text

    # Unknown case returns 404
    assert client.post(f"/api/v1/cases/{uuid.uuid4()}/reports/pdf").status_code == 404
