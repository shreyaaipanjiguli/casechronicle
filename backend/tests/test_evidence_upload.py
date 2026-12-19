"""Tests for multi-file evidence upload, SHA-256 verification, and raw preservation."""

import hashlib
import uuid
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.evidence import EvidenceFile


def _create_sample_case(client: TestClient) -> str:
    res = client.post("/api/v1/cases", json={"title": "Upload Verification Case"})
    assert res.status_code == 201
    return res.json()["id"]


def test_multi_file_upload_sha256_and_preservation(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
) -> None:
    """Verify CSV + JSON multi-file upload, exact SHA-256 hashing, and immutable storage."""
    case_id = _create_sample_case(client)

    csv_bytes = "\ufefftimestamp,event_type,user,ip_address\n2026-05-10T10:00:00Z,login,alice,10.0.0.1\n".encode("utf-8")
    json_bytes = b'[{"timestamp":"2026-05-10T10:05:00Z","action":"transfer","account":"alice"}]'

    res = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[
            ("files", ("../../traversal/auth_logs.csv", csv_bytes, "text/csv")),
            ("files", ("ledger.json", json_bytes, "application/json")),
        ],
    )
    assert res.status_code == 201
    body = res.json()
    assert body["uploaded_count"] == 2

    files_by_name = {f["original_filename"]: f for f in body["files"]}
    assert set(files_by_name.keys()) == {"auth_logs.csv", "ledger.json"}

    csv_meta = files_by_name["auth_logs.csv"]
    assert csv_meta["sha256_hash"] == hashlib.sha256(csv_bytes).hexdigest()
    assert csv_meta["file_size_bytes"] == len(csv_bytes)
    assert csv_meta["upload_status"] == "preserved"
    assert csv_meta["total_records"] == 1
    # Internal storage path must never be leaked in API response
    assert "stored_path" not in csv_meta

    # Verify raw file bytes on disk match original upload byte-for-byte
    db_evidence = db_session.get(EvidenceFile, uuid.UUID(csv_meta["id"]))
    assert db_evidence is not None
    stored_path = Path(db_evidence.stored_path)
    assert stored_path.is_file()
    assert test_settings.upload_dir.resolve() in stored_path.resolve().parents
    assert stored_path.read_bytes() == csv_bytes

    # Case evidence_count reflects actual DB records
    case_detail = client.get(f"/api/v1/cases/{case_id}").json()
    assert case_detail["evidence_count"] == 2


def test_upload_rejects_unsupported_empty_malformed_and_oversized(
    client: TestClient,
    test_settings: Settings,
) -> None:
    """Verify strict rejection of unsupported formats, empty files, malformed content, and oversized uploads."""
    case_id = _create_sample_case(client)

    # Unsupported extension
    res_ext = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", ("payload.exe", b"MZ...", "application/octet-stream"))],
    )
    assert res_ext.status_code == 400

    # Empty file
    res_empty = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", ("empty.csv", b"", "text/csv"))],
    )
    assert res_empty.status_code == 422

    # Malformed JSON
    res_bad_json = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", ("broken.json", b'{"timestamp": "2026-01-01",', "application/json"))],
    )
    assert res_bad_json.status_code == 422

    # Oversized file (> max_upload_size_mb; test_settings uses default 10 MB)
    oversized = b"a" * (test_settings.max_upload_size_mb * 1024 * 1024 + 10)
    res_big = client.post(
        f"/api/v1/cases/{case_id}/evidence",
        files=[("files", ("huge.csv", oversized, "text/csv"))],
    )
    assert res_big.status_code == 413
