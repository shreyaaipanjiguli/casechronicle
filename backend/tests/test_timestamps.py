"""Tests for timezone-aware timestamp normalization and DST edge cases."""

from datetime import datetime, timezone

from app.services.timestamp_service import normalize_timestamp


def test_iso_and_explicit_utc_offset_normalization() -> None:
    """Verify ISO 8601 and explicit offsets convert accurately to UTC."""
    res_z = normalize_timestamp("2026-05-14T10:30:00Z", source_timezone=None)
    assert res_z.status == "valid"
    assert res_z.normalized_timestamp_utc == datetime(2026, 5, 14, 10, 30, 0, tzinfo=timezone.utc)
    assert res_z.source_timezone_used == "explicit_offset"

    res_ist = normalize_timestamp("2026-05-14T16:00:00+05:30", source_timezone="America/New_York")
    assert res_ist.status == "valid"
    assert res_ist.normalized_timestamp_utc == datetime(2026, 5, 14, 10, 30, 0, tzinfo=timezone.utc)
    assert res_ist.source_timezone_used == "explicit_offset"


def test_naive_timestamp_requires_selected_timezone() -> None:
    """Verify naive timestamps are never silently assumed to be UTC."""
    res_no_tz = normalize_timestamp("2026-05-14 10:30:00", source_timezone=None)
    assert res_no_tz.status == "timezone_required"
    assert res_no_tz.normalized_timestamp_utc is None
    assert res_no_tz.raw_timestamp == "2026-05-14 10:30:00"

    res_with_tz = normalize_timestamp("2026-05-14 10:30:00", source_timezone="America/New_York")
    assert res_with_tz.status == "valid"
    # EDT in May is UTC-4 -> 10:30 EDT = 14:30 UTC
    assert res_with_tz.normalized_timestamp_utc == datetime(2026, 5, 14, 14, 30, 0, tzinfo=timezone.utc)


def test_missing_and_invalid_timestamps() -> None:
    """Verify missing and unparseable timestamp strings are flagged explicitly."""
    assert normalize_timestamp(None, "UTC").status == "missing"
    assert normalize_timestamp("   ", "UTC").status == "missing"

    bad_text = normalize_timestamp("not-a-timestamp", "UTC")
    assert bad_text.status == "invalid"
    assert bad_text.raw_timestamp == "not-a-timestamp"

    bare_num = normalize_timestamp("12345", "UTC")
    assert bare_num.status == "invalid"


def test_ambiguous_and_nonexistent_dst_timestamps() -> None:
    """Verify DST fall-back ambiguity and spring-forward gaps are flagged explicitly."""
    # 2025-11-02 01:30:00 occurred twice in America/New_York (EDT & EST)
    ambig = normalize_timestamp("2025-11-02 01:30:00", source_timezone="America/New_York")
    assert ambig.status == "ambiguous_dst"
    assert ambig.normalized_timestamp_utc is None
    assert "ambiguous" in (ambig.error or "").lower()

    # 2025-03-09 02:30:00 was skipped in America/New_York spring-forward
    nonexist = normalize_timestamp("2025-03-09 02:30:00", source_timezone="America/New_York")
    assert nonexist.status == "nonexistent_dst"
    assert nonexist.normalized_timestamp_utc is None
    assert "nonexistent" in (nonexist.error or "").lower()


def test_unix_epoch_seconds_and_milliseconds_require_confirmation() -> None:
    """Verify Unix epoch seconds/ms normalize accurately only after explicit confirmation."""
    # Never guess silently
    unconfirmed_sec = normalize_timestamp("1766048400", source_timezone="UTC")
    assert unconfirmed_sec.status == "invalid"
    assert "unix" in (unconfirmed_sec.error or "").lower()

    unconfirmed_ms = normalize_timestamp("1766048400000", source_timezone="UTC")
    assert unconfirmed_ms.status == "invalid"
    assert "milliseconds" in (unconfirmed_ms.error or "").lower()

    # Explicitly confirmed Unix seconds
    sec_ok = normalize_timestamp(
        1766048400, source_timezone=None, timestamp_format="unix_seconds"
    )
    assert sec_ok.status == "valid"
    assert sec_ok.normalized_timestamp_utc == datetime(2025, 12, 18, 9, 0, 0, tzinfo=timezone.utc)
    assert sec_ok.source_timezone_used == "unix_seconds"

    # Explicitly confirmed Unix milliseconds
    ms_ok = normalize_timestamp(
        "1766048400000", source_timezone=None, timestamp_format="unix_milliseconds"
    )
    assert ms_ok.status == "valid"
    assert ms_ok.normalized_timestamp_utc == datetime(2025, 12, 18, 9, 0, 0, tzinfo=timezone.utc)
    assert ms_ok.source_timezone_used == "unix_milliseconds"
