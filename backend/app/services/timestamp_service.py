"""Timezone-aware deterministic timestamp normalization service."""

import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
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

TimestampFormat = Literal["iso_or_text", "unix_seconds", "unix_milliseconds"]
SUPPORTED_TIMESTAMP_FORMATS: tuple[str, ...] = (
    "iso_or_text",
    "unix_seconds",
    "unix_milliseconds",
)

_NUMERIC_EPOCH_RE = re.compile(r"^-?\d+(?:\.\d+)?$")
# Reasonable Unix epoch windows (~2001-09-09 to ~2286-11-20)
_SECONDS_MIN = 1_000_000_000.0
_SECONDS_MAX = 9_999_999_999.999
_MILLIS_MIN = 1_000_000_000_000.0
_MILLIS_MAX = 9_999_999_999_999.0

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


def _parse_numeric_epoch(raw_str: str) -> float | None:
    if not _NUMERIC_EPOCH_RE.match(raw_str):
        return None
    try:
        val = float(raw_str)
    except ValueError:
        return None
    return val


def detect_unix_timestamp_hint(values: list[Any]) -> dict[str, str] | None:
    """Detect whether non-empty values look like Unix epoch seconds or milliseconds without auto-confirming."""
    sec_samples: list[str] = []
    ms_samples: list[str] = []
    for raw in values[:25]:
        s = _stringify_raw_timestamp(raw)
        if not s:
            continue
        num = _parse_numeric_epoch(s)
        if num is None:
            continue
        if _MILLIS_MIN <= num <= _MILLIS_MAX:
            ms_samples.append(s)
        elif _SECONDS_MIN <= num <= _SECONDS_MAX:
            sec_samples.append(s)

    if len(ms_samples) >= max(1, len(sec_samples)) and ms_samples:
        sample = ms_samples[0]
        preview_dt = datetime.fromtimestamp(float(sample) / 1000.0, tz=timezone.utc)
        return {
            "suggested_format": "unix_milliseconds",
            "sample_raw": sample,
            "sample_utc_preview": preview_dt.strftime("%Y-%m-%d %H:%M:%S UTC"),
            "explanation": (
                f"Value '{sample}' has 13 digits, which matches Unix epoch milliseconds "
                f"({preview_dt.strftime('%Y-%m-%d %H:%M:%S UTC')}). Confirm before importing."
            ),
        }
    if sec_samples:
        sample = sec_samples[0]
        preview_dt = datetime.fromtimestamp(float(sample), tz=timezone.utc)
        return {
            "suggested_format": "unix_seconds",
            "sample_raw": sample,
            "sample_utc_preview": preview_dt.strftime("%Y-%m-%d %H:%M:%S UTC"),
            "explanation": (
                f"Value '{sample}' has 10 digits, which matches Unix epoch seconds "
                f"({preview_dt.strftime('%Y-%m-%d %H:%M:%S UTC')}). Confirm before importing."
            ),
        }
    return None


def _apply_clock_offset(dt: datetime, clock_offset_seconds: int) -> datetime:
    if not clock_offset_seconds:
        return dt
    return dt + timedelta(seconds=clock_offset_seconds)


def normalize_timestamp(
    raw_value: Any,
    source_timezone: str | None,
    *,
    timestamp_format: TimestampFormat | str | None = None,
    clock_offset_seconds: int = 0,
) -> NormalizedTimestampResult:
    """
    Normalize a raw timestamp value to UTC with explicit DST, Unix unit, and naive-timezone checks.

    - Preserves raw string.
    - Respects explicit UTC offsets on aware timestamps.
    - Requires explicit confirmation for Unix epoch seconds/milliseconds (never guesses numeric units).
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

    # Explicit Unix epoch seconds or milliseconds mode
    if timestamp_format in ("unix_seconds", "unix_milliseconds"):
        num_val = _parse_numeric_epoch(raw_str)
        if num_val is None:
            return NormalizedTimestampResult(
                raw_timestamp=raw_str,
                normalized_timestamp_utc=None,
                status="invalid",
                error=f"Expected numeric {timestamp_format.replace('_', ' ')} value, got '{raw_str}'.",
            )
        epoch_seconds = num_val / 1000.0 if timestamp_format == "unix_milliseconds" else num_val
        if epoch_seconds < 0 or epoch_seconds > 253402300799:
            return NormalizedTimestampResult(
                raw_timestamp=raw_str,
                normalized_timestamp_utc=None,
                status="invalid",
                error=f"Numeric timestamp '{raw_str}' is outside valid UTC date range.",
            )
        utc_dt = _apply_clock_offset(
            datetime.fromtimestamp(epoch_seconds, tz=timezone.utc),
            clock_offset_seconds,
        )
        return NormalizedTimestampResult(
            raw_timestamp=raw_str,
            normalized_timestamp_utc=utc_dt,
            status="valid",
            source_timezone_used=str(timestamp_format),
        )

    # Unconfirmed bare numeric timestamps must NEVER be silently guessed
    num_candidate = _parse_numeric_epoch(raw_str)
    if num_candidate is not None:
        if _MILLIS_MIN <= num_candidate <= _MILLIS_MAX:
            return NormalizedTimestampResult(
                raw_timestamp=raw_str,
                normalized_timestamp_utc=None,
                status="invalid",
                error=(
                    f"Numeric timestamp '{raw_str}' looks like Unix epoch milliseconds. "
                    "Please confirm Unix timestamp format explicitly before importing."
                ),
            )
        if _SECONDS_MIN <= num_candidate <= _SECONDS_MAX:
            return NormalizedTimestampResult(
                raw_timestamp=raw_str,
                normalized_timestamp_utc=None,
                status="invalid",
                error=(
                    f"Numeric timestamp '{raw_str}' looks like Unix epoch seconds. "
                    "Please confirm Unix timestamp format explicitly before importing."
                ),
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
        utc_dt = _apply_clock_offset(parsed_dt.astimezone(timezone.utc), clock_offset_seconds)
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
        normalized_timestamp_utc=_apply_clock_offset(utc_fold0, clock_offset_seconds),
        status="valid",
        source_timezone_used=tz_name,
    )
