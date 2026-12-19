"""Tests for CSV and JSON parsing service including invalid record preservation."""

from app.services.parsing_service import parse_evidence_bytes


def test_parse_csv_with_utf8_bom_and_ragged_row() -> None:
    """Verify CSV BOM decoding and non-destructive capture of mismatched row column counts."""
    raw = (
        "\ufefftimestamp,event_type,user\n"
        "2026-05-01T08:00:00Z,login,jdoe\n"
        "2026-05-01T08:05:00Z,logout\n"
    ).encode("utf-8")

    result = parse_evidence_bytes(raw, "csv")
    assert result.is_valid_structure is True
    assert result.headers == ["timestamp", "event_type", "user"]
    assert result.total_records == 2
    assert result.structurally_valid_records == 1
    assert result.structurally_invalid_records == 1
    assert result.records[0].record_index == 1
    assert result.records[0].is_structurally_valid is True
    assert result.records[1].record_index == 2
    assert result.records[1].is_structurally_valid is False
    assert "expected 3" in (result.records[1].parse_error or "")


def test_parse_json_single_object_and_mixed_array() -> None:
    """Verify single JSON object and array with invalid non-object element preserved."""
    single = b'{"timestamp": "2026-05-01T09:00:00Z", "event": "boot"}'
    res_single = parse_evidence_bytes(single, "json")
    assert res_single.is_valid_structure is True
    assert res_single.total_records == 1
    assert res_single.records[0].record_index == 1

    mixed = b'[{"timestamp": "2026-05-01T09:00:00Z"}, "corrupted_entry"]'
    res_mixed = parse_evidence_bytes(mixed, "json")
    assert res_mixed.is_valid_structure is True
    assert res_mixed.total_records == 2
    assert res_mixed.structurally_valid_records == 1
    assert res_mixed.structurally_invalid_records == 1
    assert res_mixed.records[1].record_index == 2
    assert res_mixed.records[1].raw_record == {"_raw_value": "corrupted_entry"}


def test_parse_invalid_json_structures_and_empty_inputs() -> None:
    """Verify actionable errors on empty files and invalid JSON root structures."""
    assert parse_evidence_bytes(b"", "csv").is_valid_structure is False
    assert parse_evidence_bytes(b"[]", "json").is_valid_structure is False
    assert parse_evidence_bytes(b"{}", "json").is_valid_structure is False
    assert parse_evidence_bytes(b'"just a string"', "json").is_valid_structure is False
    assert parse_evidence_bytes(b"header_only_1,header_only_2\n", "csv").is_valid_structure is False
