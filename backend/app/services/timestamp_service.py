"""Timezone-aware deterministic timestamp normalization service."""

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dateutil import parser as dateutil_parser

TimestampStatus = Literal[
    "valid",
    "missing",
    "invalid",
    "timezone_required",
    "ambiguous_dst",
    "nonexistent_dst",
]

# Two distinct sentinel dates used to verify the input string supplies full Y/M/D components.
_SENTINEL_A = datetime(2000, 1, 1, 0, 0, 0)
_SENTINEL_B = datetime(2001, 2, 3, 4, 5, 6)

COMMON_INVESTIGATION_TIMEZONES: tuple[str, ...] = (
    "UTC",
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "Europe/London",
    "Europe/Berlin",
    "Europe/Paris",
    "Asia/Kolkata",
    "Asia/Dubai",
    "Asia/Singapore",
    "Asia/Tokyo",
    "Australia/Sydney",
)


@dataclass(slots=True)
class NormalizedTimestampResult:
    """Result of attempting to normalize a single raw timestamp value."""

    raw_timestamp: str | None
    normalized_timestamp_utc: datetime | None
    status: TimestampStatus
    source_timezone_used: str | None = None
    error: str | None = None


def _stringify_raw_timestamp(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return str(value)
    text = str(value).strip()
    return text if text else None


def _parse_datetime_string(raw_str: str) -> datetime | None:
    """
    Parse ISO 8601 or common date/time strings without inventing missing Y/M/D parts.
    """
    # Reject bare numbers unless explicitly unambiguous ISO/common formatted timestamps
    if raw_str.isdigit():
        return None

    try:
        dt_a = dateutil_parser.parse(raw_str, default=_SENTINEL_A)
        dt_b = dateutil_parser.parse(raw_str, default=_SENTINEL_B)
    except (ValueError, OverflowError, TypeError):
        return None

    # Ensure date components (year, month, day) were actually present in raw_str
    if (dt_a.year, dt_a.month, dt_a.day) != (dt_b.year, dt_b.month, dt_b.day):
        return None

    # If time was omitted completely (only date given), verify date-only strings still normalize predictably at 00:00:00
    if (dt_a.hour, dt_a.minute, dt_a.second) != (dt_b.hour, dt_b.minute, dt_b.second):
        return dt_a.replace(hour=0, minute=0, second=0, microsecond=0)

    return dt_a


def normalize_timestamp(
    raw_value: Any,
    source_timezone: str | None,
) -> NormalizedTimestampResult:
    """
    Normalize a raw timestamp value to UTC with explicit DST and naive-timezone checks.

    - Preserves raw string.
    - Respects explicit UTC offsets on aware timestamps.
    - Never silently assumes a timezone for naive timestamps.
    - Flags missing, invalid, ambiguous DST, and nonexistent DST timestamps explicitly.
    """
    raw_str = _stringify_raw_timestamp(raw_value)
    if raw_str is None:
        return NormalizedTimestampResult(
            raw_timestamp=None,
            normalized_timestamp_utc=None,
            status="missing",
            error="Timestamp value is missing.",
        )

    parsed_dt = _parse_datetime_string(raw_str)
    if parsed_dt is None:
        return NormalizedTimestampResult(
            raw_timestamp=raw_str,
            normalized_timestamp_utc=None,
            status="invalid",
            error=f"Unable to parse timestamp '{raw_str}' as a valid date/time.",
        )

    # Aware timestamp (contains explicit UTC offset or 'Z')
    if parsed_dt.tzinfo is not None and parsed_dt.utcoffset() is not None:
        utc_dt = parsed_dt.astimezone(timezone.utc)
        return NormalizedTimestampResult(
            raw_timestamp=raw_str,
            normalized_timestamp_utc=utc_dt,
            status="valid",
            source_timezone_used="explicit_offset",
        )

    # Naive timestamp: never silently assume UTC or server local time
    if not source_timezone or not source_timezone.strip():
        return NormalizedTimestampResult(
            raw_timestamp=raw_str,
            normalized_timestamp_utc=None,
            status="timezone_required",
            error=(
                f"Naive timestamp '{raw_str}' has no UTC offset; "
                "investigator must select a source timezone."
            ),
        )

    tz_name = source_timezone.strip()
    try:
        tz = ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, KeyError, ValueError):
        return NormalizedTimestampResult(
            raw_timestamp=raw_str,
            normalized_timestamp_utc=None,
            status="invalid",
            error=f"Configured source timezone '{tz_name}' is invalid.",
        )

    naive_dt = parsed_dt.replace(tzinfo=None)
    utc_fold0 = naive_dt.replace(tzinfo=tz, fold=0).astimezone(timezone.utc)
    utc_fold1 = naive_dt.replace(tzinfo=tz, fold=1).astimezone(timezone.utc)

    # Check nonexistent DST spring-forward gap first: round-trip back to local naive time mismatches
    roundtrip_local = utc_fold0.astimezone(tz).replace(tzinfo=None)
    if roundtrip_local != naive_dt:
        return NormalizedTimestampResult(
            raw_timestamp=raw_str,
            normalized_timestamp_utc=None,
            status="nonexistent_dst",
            source_timezone_used=tz_name,
            error=(
                f"Timestamp '{raw_str}' falls in a nonexistent DST spring-forward gap "
                f"in timezone '{tz_name}'."
            ),
        )

    # Check ambiguous DST fall-back repeated hour: fold=0 and fold=1 map to different UTC instants
    if utc_fold0 != utc_fold1:
        return NormalizedTimestampResult(
            raw_timestamp=raw_str,
            normalized_timestamp_utc=None,
            status="ambiguous_dst",
            source_timezone_used=tz_name,
            error=(
                f"Timestamp '{raw_str}' is ambiguous during DST fall-back in '{tz_name}' "
                f"(could be {utc_fold0.isoformat()} or {utc_fold1.isoformat()})."
            ),
        )

    return NormalizedTimestampResult(
        raw_timestamp=raw_str,
        normalized_timestamp_utc=utc_fold0,
        status="valid",
        source_timezone_used=tz_name,
    )
