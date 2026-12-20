"""Modular CSV and JSON evidence parsing service preserving raw records and row numbers."""

import csv
import io
import json
from dataclasses import dataclass, field
from typing import Any


@dataclass(slots=True)
class ParsedRecord:
    """Single parsed source record with 1-based source row/item index."""

    record_index: int
    raw_record: dict[str, Any]
    is_structurally_valid: bool = True
    parse_error: str | None = None


@dataclass(slots=True)
class ParsedEvidenceResult:
    """Deterministic result of parsing an uploaded CSV or JSON evidence artifact."""

    file_format: str
    is_valid_structure: bool
    structure_error: str | None = None
    headers: list[str] = field(default_factory=list)
    records: list[ParsedRecord] = field(default_factory=list)

    @property
    def total_records(self) -> int:
        return len(self.records)

    @property
    def structurally_valid_records(self) -> int:
        return sum(1 for item in self.records if item.is_structurally_valid)

    @property
    def structurally_invalid_records(self) -> int:
        return sum(1 for item in self.records if not item.is_structurally_valid)


def _decode_utf8(raw_bytes: bytes) -> tuple[str | None, str | None]:
    """Decode raw bytes as UTF-8 (supporting UTF-8 BOM via utf-8-sig)."""
    if not raw_bytes:
        return None, "File is empty (0 bytes)."
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        return None, f"File is not valid UTF-8 text (byte offset {exc.start})."

    if not text.strip():
        return None, "File contains no records (whitespace only)."
    return text, None


def _flatten_json_object(obj: dict[str, Any], prefix: str = "") -> dict[str, Any]:
    """Flatten nested JSON dicts into dotted keys while preserving primitive values."""
    out: dict[str, Any] = {}
    for raw_k, val in obj.items():
        key = f"{prefix}.{raw_k}" if prefix else str(raw_k)
        if isinstance(val, dict) and val:
            out.update(_flatten_json_object(val, prefix=key))
        else:
            out[key] = val
    return out


def _detect_delimited_delimiter(text: str, *, fmt: str) -> str:
    if fmt == "tsv":
        return "\t"
    first_line = text.splitlines()[0] if text.splitlines() else ""
    if ";" in first_line and "," not in first_line:
        return ";"
    if "\t" in first_line and "," not in first_line:
        return "\t"
    return ","


def _parse_csv_text(text: str, *, fmt: str = "csv") -> ParsedEvidenceResult:
    """Parse CSV, semicolon CSV, or TSV text with header preservation and row-level anomaly capture."""
    delimiter = _detect_delimited_delimiter(text, fmt=fmt)
    stream = io.StringIO(text, newline="")
    reader = csv.reader(stream, delimiter=delimiter)

    try:
        raw_headers = next(reader, None)
    except csv.Error as exc:
        return ParsedEvidenceResult(
            file_format="csv",
            is_valid_structure=False,
            structure_error=f"Malformed CSV header: {exc}",
        )

    if not raw_headers:
        return ParsedEvidenceResult(
            file_format="csv",
            is_valid_structure=False,
            structure_error="CSV file has no header row.",
        )

    headers = [col.strip() for col in raw_headers]
    if not any(headers):
        return ParsedEvidenceResult(
            file_format="csv",
            is_valid_structure=False,
            structure_error="CSV header row contains only empty column names.",
        )

    # Disambiguate duplicate or blank header names deterministically while keeping originals traceable
    seen_counts: dict[str, int] = {}
    normalized_headers: list[str] = []
    for idx, col in enumerate(headers):
        base_name = col if col else f"column_{idx + 1}"
        count = seen_counts.get(base_name, 0) + 1
        seen_counts[base_name] = count
        normalized_headers.append(base_name if count == 1 else f"{base_name}_{count}")

    records: list[ParsedRecord] = []
    row_number = 1  # 1 = header; data rows start at row 2 in CSV, record_index starts at 1
    while True:
        try:
            row = next(reader)
        except StopIteration:
            break
        except csv.Error as exc:
            records.append(
                ParsedRecord(
                    record_index=len(records) + 1,
                    raw_record={"_csv_row": row_number + 1, "_raw_error": str(exc)},
                    is_structurally_valid=False,
                    parse_error=f"Malformed CSV row {row_number + 1}: {exc}",
                )
            )
            return ParsedEvidenceResult(
                file_format="csv",
                is_valid_structure=False,
                structure_error=f"Malformed CSV syntax near row {row_number + 1}: {exc}",
                headers=normalized_headers,
                records=records,
            )

        row_number += 1
        # Skip completely blank lines without fabricating records
        if not row or all(cell == "" for cell in row):
            continue

        record_index = len(records) + 1
        if len(row) != len(normalized_headers):
            raw_dict: dict[str, Any] = {}
            for i, header in enumerate(normalized_headers):
                raw_dict[header] = row[i] if i < len(row) else None
            if len(row) > len(normalized_headers):
                raw_dict["_extra_columns"] = row[len(normalized_headers) :]
            records.append(
                ParsedRecord(
                    record_index=record_index,
                    raw_record=raw_dict,
                    is_structurally_valid=False,
                    parse_error=(
                        f"CSV row {row_number} has {len(row)} columns, "
                        f"expected {len(normalized_headers)}."
                    ),
                )
            )
            continue

        raw_dict = {normalized_headers[i]: row[i] for i in range(len(normalized_headers))}
        records.append(
            ParsedRecord(
                record_index=record_index,
                raw_record=raw_dict,
                is_structurally_valid=True,
            )
        )

    if not records:
        return ParsedEvidenceResult(
            file_format="csv",
            is_valid_structure=False,
            structure_error="CSV file contains headers but zero data rows.",
            headers=normalized_headers,
        )

    return ParsedEvidenceResult(
        file_format=fmt,
        is_valid_structure=True,
        headers=normalized_headers,
        records=records,
    )


def _parse_json_text(text: str) -> ParsedEvidenceResult:
    """Parse a JSON array of objects or a single JSON object into records."""
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as exc:
        return ParsedEvidenceResult(
            file_format="json",
            is_valid_structure=False,
            structure_error=(
                f"Malformed JSON at line {exc.lineno}, column {exc.colno}: {exc.msg}."
            ),
        )

    if isinstance(payload, dict):
        if not payload:
            return ParsedEvidenceResult(
                file_format="json",
                is_valid_structure=False,
                structure_error="JSON object is empty ({}).",
            )
        raw_record = _flatten_json_object(payload)
        headers = list(raw_record.keys())
        return ParsedEvidenceResult(
            file_format="json",
            is_valid_structure=True,
            headers=headers,
            records=[
                ParsedRecord(
                    record_index=1,
                    raw_record=raw_record,
                    is_structurally_valid=True,
                )
            ],
        )

    if isinstance(payload, list):
        if not payload:
            return ParsedEvidenceResult(
                file_format="json",
                is_valid_structure=False,
                structure_error="JSON array is empty ([]).",
            )

        headers: list[str] = []
        seen_headers: set[str] = set()
        records: list[ParsedRecord] = []
        has_any_object = False

        for idx, item in enumerate(payload, start=1):
            if isinstance(item, dict):
                has_any_object = True
                clean_obj = _flatten_json_object(item)
                for key in clean_obj.keys():
                    if key not in seen_headers:
                        seen_headers.add(key)
                        headers.append(key)
                records.append(
                    ParsedRecord(
                        record_index=idx,
                        raw_record=clean_obj,
                        is_structurally_valid=True,
                    )
                )
            else:
                records.append(
                    ParsedRecord(
                        record_index=idx,
                        raw_record={"_raw_value": item},
                        is_structurally_valid=False,
                        parse_error=(
                            f"JSON array element #{idx} is {type(item).__name__}; expected object."
                        ),
                    )
                )

        if not has_any_object:
            return ParsedEvidenceResult(
                file_format="json",
                is_valid_structure=False,
                structure_error="JSON array contains no object records.",
            )

        return ParsedEvidenceResult(
            file_format="json",
            is_valid_structure=True,
            headers=headers,
            records=records,
        )

    return ParsedEvidenceResult(
        file_format="json",
        is_valid_structure=False,
        structure_error=(
            f"Unsupported JSON root type '{type(payload).__name__}'; "
            "expected a JSON object or an array of JSON objects."
        ),
    )


def _parse_jsonl_text(text: str) -> ParsedEvidenceResult:
    """Parse newline-delimited JSON (.jsonl) preserving valid lines and flagging malformed lines."""
    headers: list[str] = []
    seen_headers: set[str] = set()
    records: list[ParsedRecord] = []
    has_any_object = False

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        stripped = raw_line.strip()
        if not stripped:
            continue
        rec_idx = len(records) + 1
        try:
            obj = json.loads(stripped)
        except json.JSONDecodeError as exc:
            records.append(
                ParsedRecord(
                    record_index=rec_idx,
                    raw_record={"_line": line_no, "_raw_line": stripped},
                    is_structurally_valid=False,
                    parse_error=f"Malformed JSONL on line {line_no}: {exc.msg}.",
                )
            )
            continue

        if isinstance(obj, dict):
            has_any_object = True
            flat = _flatten_json_object(obj)
            for key in flat.keys():
                if key not in seen_headers:
                    seen_headers.add(key)
                    headers.append(key)
            records.append(
                ParsedRecord(
                    record_index=rec_idx,
                    raw_record=flat,
                    is_structurally_valid=True,
                )
            )
        else:
            records.append(
                ParsedRecord(
                    record_index=rec_idx,
                    raw_record={"_line": line_no, "_raw_value": obj},
                    is_structurally_valid=False,
                    parse_error=f"JSONL line {line_no} is {type(obj).__name__}; expected JSON object.",
                )
            )

    if not records or not has_any_object:
        return ParsedEvidenceResult(
            file_format="jsonl",
            is_valid_structure=False,
            structure_error="JSONL file contains no valid JSON object records.",
            headers=headers,
            records=records,
        )

    return ParsedEvidenceResult(
        file_format="jsonl",
        is_valid_structure=True,
        headers=headers,
        records=records,
    )


def parse_evidence_bytes(raw_bytes: bytes, file_format: str) -> ParsedEvidenceResult:
    """Parse raw CSV, TSV, JSON, or JSONL bytes deterministically without mutating original content."""
    fmt = file_format.lower().lstrip(".")
    text, decode_error = _decode_utf8(raw_bytes)
    if decode_error or text is None:
        return ParsedEvidenceResult(
            file_format=fmt,
            is_valid_structure=False,
            structure_error=decode_error or "Unable to decode file.",
        )

    if fmt in ("csv", "tsv"):
        return _parse_csv_text(text, fmt=fmt)
    if fmt == "json":
        return _parse_json_text(text)
    if fmt == "jsonl":
        return _parse_jsonl_text(text)

    return ParsedEvidenceResult(
        file_format=fmt,
        is_valid_structure=False,
        structure_error=f"Unsupported evidence format '{file_format}'.",
    )
