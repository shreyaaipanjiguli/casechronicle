"""Deterministic synonym-based field detection and mapping validation service."""

from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

CANONICAL_FIELDS: tuple[str, ...] = (
    "timestamp",
    "event_type",
    "user",
    "ip",
    "device",
    "transaction",
    "event_id",
    "target",
    "summary",
)

REQUIRED_CANONICAL_FIELDS: tuple[str, ...] = ("timestamp",)

# Ordered from strongest to weakest per canonical field
FIELD_SYNONYMS: dict[str, tuple[str, ...]] = {
    "timestamp": (
        "timestamp",
        "time",
        "datetime",
        "created_at",
        "event_time",
        "date",
        "occurred_at",
        "utc_time",
        "logged_at",
    ),
    "event_type": (
        "event_type",
        "event",
        "action",
        "activity",
        "event_name",
        "type",
        "category",
    ),
    "user": (
        "user",
        "user_id",
        "username",
        "account",
        "account_id",
        "actor",
        "actor_id",
        "email",
    ),
    "ip": (
        "ip",
        "ip_address",
        "source_ip",
        "client_ip",
        "src_ip",
        "remote_ip",
    ),
    "device": (
        "device",
        "device_id",
        "device_identifier",
        "host",
        "hostname",
        "machine_id",
    ),
    "transaction": (
        "transaction_id",
        "transaction",
        "txn_id",
        "tx_id",
        "reference_id",
    ),
    "event_id": (
        "event_id",
        "id",
        "record_id",
        "log_id",
        "uuid",
    ),
    "target": (
        "target",
        "target_id",
        "target_identifier",
        "resource",
        "destination",
        "dest_ip",
    ),
    "summary": (
        "summary",
        "description",
        "message",
        "details",
        "notes",
    ),
}


def _normalize_key(key: str) -> str:
    return key.strip().lower().replace("-", "_").replace(" ", "_")


def detect_field_suggestions(headers: list[str]) -> dict[str, dict[str, Any]]:
    """
    Produce deterministic mapping suggestions with explicit reasons and confidence scores.

    Suggestions are advisory only and are never treated as verified until confirmed
    by an investigator.
    """
    normalized_lookup = [(header, _normalize_key(header)) for header in headers]
    suggestions: dict[str, dict[str, Any]] = {}
    claimed_headers: set[str] = set()

    # Pass 1: exact synonym matches
    for canonical_field, synonyms in FIELD_SYNONYMS.items():
        for synonym in synonyms:
            matched_header = next(
                (
                    orig
                    for orig, norm in normalized_lookup
                    if norm == synonym and orig not in claimed_headers
                ),
                None,
            )
            if matched_header is not None:
                claimed_headers.add(matched_header)
                suggestions[canonical_field] = {
                    "source_field": matched_header,
                    "confidence": "high",
                    "score": 0.95,
                    "reason": (
                        f"Exact synonym match: header '{matched_header}' matches "
                        f"known {canonical_field} synonym '{synonym}'."
                    ),
                    "verified": False,
                }
                break

    # Pass 2: token / substring matches for any unmapped canonical fields
    for canonical_field, synonyms in FIELD_SYNONYMS.items():
        if canonical_field in suggestions:
            continue
        for synonym in synonyms:
            if len(synonym) < 2:
                continue
            matched_header = next(
                (
                    orig
                    for orig, norm in normalized_lookup
                    if (
                        orig not in claimed_headers
                        and (
                            norm.endswith(f"_{synonym}")
                            or norm.startswith(f"{synonym}_")
                            or (len(synonym) >= 4 and synonym in norm)
                        )
                    )
                ),
                None,
            )
            if matched_header is not None:
                claimed_headers.add(matched_header)
                suggestions[canonical_field] = {
                    "source_field": matched_header,
                    "confidence": "medium",
                    "score": 0.70,
                    "reason": (
                        f"Partial keyword match: header '{matched_header}' contains "
                        f"'{synonym}' associated with {canonical_field}."
                    ),
                    "verified": False,
                }
                break

    return suggestions


def validate_mapping_payload(
    *,
    mapping: dict[str, str | None],
    detected_headers: list[str],
    source_timezone: str | None,
) -> tuple[dict[str, str], str | None, list[str]]:
    """
    Validate investigator-submitted field mappings and optional timezone.

    Returns (clean_mapping, clean_timezone, errors).
    """
    errors: list[str] = []
    header_set = set(detected_headers)
    clean_mapping: dict[str, str] = {}

    for canonical_field, source_column in mapping.items():
        if canonical_field not in CANONICAL_FIELDS:
            errors.append(f"Unknown target field '{canonical_field}'.")
            continue
        if source_column is None or not str(source_column).strip():
            continue
        col_name = str(source_column).strip()
        if col_name not in header_set:
            errors.append(
                f"Mapped column '{col_name}' for '{canonical_field}' does not exist in detected headers."
            )
            continue
        clean_mapping[canonical_field] = col_name

    for req_field in REQUIRED_CANONICAL_FIELDS:
        if req_field not in clean_mapping:
            errors.append(f"Required mapping '{req_field}' is missing.")

    clean_tz: str | None = None
    if source_timezone is not None and source_timezone.strip():
        candidate_tz = source_timezone.strip()
        try:
            ZoneInfo(candidate_tz)
            clean_tz = candidate_tz
        except (ZoneInfoNotFoundError, KeyError, ValueError):
            errors.append(f"Invalid IANA timezone '{source_timezone}'.")

    return clean_mapping, clean_tz, errors
