export interface EvidenceFile {
  id: string;
  case_id: string;
  original_filename: string;
  file_format: string;
  mime_type: string | null;
  file_size_bytes: number;
  sha256_hash: string;
  upload_status: string;
  validation_error: string | null;
  total_records: number;
  valid_records: number;
  invalid_records: number;
  uploaded_at: string;
  clock_offset_seconds?: number;
  integrity_note: string;
}

export interface EvidenceUploadResponse {
  case_id: string;
  uploaded_count: number;
  files: EvidenceFile[];
}

export interface PreviewRecordItem {
  record_index: number;
  raw_record: Record<string, unknown>;
  is_structurally_valid: boolean;
  parse_error: string | null;
}

export interface EvidencePreviewResponse {
  evidence: EvidenceFile;
  total_records: number;
  structurally_valid_records: number;
  structurally_invalid_records: number;
  detected_headers: string[];
  limit: number;
  offset: number;
  records: PreviewRecordItem[];
  invalid_records: PreviewRecordItem[];
}

export interface FieldSuggestionItem {
  source_field: string;
  confidence: string;
  score: number;
  reason: string;
  verified: boolean;
}

export interface ReusableMappingHint {
  source_evidence_id: string;
  source_filename: string;
  source_timezone: string | null;
  mapping: Record<string, string>;
  overlap_count: number;
}

export interface UnixTimestampHint {
  suggested_format: "unix_seconds" | "unix_milliseconds";
  sample_raw: string;
  sample_utc_preview: string;
  explanation: string;
}

export interface FieldMappingResponse {
  evidence_id: string;
  detected_headers: string[];
  sample_values: Record<string, string[]>;
  suggestions: Record<string, FieldSuggestionItem>;
  mapping: Record<string, string>;
  source_timezone: string | null;
  timestamp_format?: "iso_or_text" | "unix_seconds" | "unix_milliseconds" | null;
  clock_offset_seconds?: number;
  unix_timestamp_hint?: UnixTimestampHint | null;
  is_confirmed: boolean;
  confirmed_at: string | null;
  reusable_mappings: ReusableMappingHint[];
  available_timezones: string[];
}

export interface FieldMappingUpdatePayload {
  mapping: Record<string, string | null>;
  source_timezone: string | null;
  timestamp_format?: "iso_or_text" | "unix_seconds" | "unix_milliseconds" | null;
  clock_offset_seconds?: number;
  confirm: boolean;
}

export interface ValidationRecordDiagnostic {
  record_index: number;
  raw_timestamp: string | null;
  normalized_timestamp_utc: string | null;
  timestamp_status: string;
  parse_status: string;
  error: string | null;
  raw_record: Record<string, unknown>;
}

export interface ValidationSummaryResponse {
  evidence_id: string;
  total_records: number;
  valid_records: number;
  invalid_records: number;
  missing_timestamps: number;
  invalid_timestamps: number;
  ambiguous_timestamps: number;
  nonexistent_timestamps: number;
  timezone_required_timestamps: number;
  structural_errors: number;
  detected_mappings: Record<string, string>;
  confirmed_mappings: Record<string, string>;
  is_mapping_confirmed: boolean;
  source_timezone: string | null;
  requires_timezone_selection: boolean;
  ready_for_import: boolean;
  issues: ValidationRecordDiagnostic[];
  sample_normalized: ValidationRecordDiagnostic[];
}

export interface ImportSummaryResponse {
  evidence: EvidenceFile;
  validation: ValidationSummaryResponse;
  imported_events_count: number;
  valid_events_count: number;
  quarantined_events_count: number;
  message: string;
}
