export interface TimelineEvidenceOption {
  id: string;
  original_filename: string;
}

export interface TimelineAvailableFilters {
  evidence_files: TimelineEvidenceOption[];
  event_types: string[];
}

export interface TimelineEventItem {
  id: string;
  case_id: string;
  evidence_file_id: string;
  source_filename: string;
  record_index: number;
  raw_timestamp: string | null;
  normalized_timestamp_utc: string | null;
  source_timezone_used: string | null;
  timestamp_status: string;
  parse_status: string;
  external_event_id: string | null;
  event_type: string | null;
  actor_identifier: string | null;
  target_identifier: string | null;
  source_ip: string | null;
  device_identifier: string | null;
  transaction_id: string | null;
  summary: string | null;
  duplicate_group_id: string | null;
  is_bookmarked?: boolean;
}

export interface TimelineResponse {
  case_id: string;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  order: "asc" | "desc";
  available_filters: TimelineAvailableFilters;
  items: TimelineEventItem[];
}

export interface TimelineQueryParams {
  order?: "asc" | "desc";
  page?: number;
  page_size?: number;
  search?: string;
  evidence_file_id?: string;
  event_type?: string;
  activity_category?: string;
  user?: string;
  ip?: string;
  device?: string;
  transaction?: string;
  start_utc?: string;
  end_utc?: string;
  timestamp_status?: string;
  duplicate_only?: boolean;
  cross_source_only?: boolean;
  flagged_by_rule_only?: boolean;
  bookmarked_only?: boolean;
}

export interface EventDetailResponse {
  id: string;
  case_id: string;
  evidence_file_id: string;
  source_filename: string;
  record_index: number;
  raw_timestamp: string | null;
  normalized_timestamp_utc: string | null;
  source_timezone_used: string | null;
  timestamp_status: string;
  parse_status: string;
  parse_error: string | null;
  event_type: string | null;
  extracted_identifiers: {
    user: string | null;
    target: string | null;
    ip: string | null;
    device: string | null;
    transaction: string | null;
    event_id: string | null;
  };
  summary: string | null;
  duplicate_group_id: string | null;
  original_record_reference: {
    evidence_file_id: string;
    original_filename: string;
    sha256_hash: string;
    record_index: number;
  };
  linked_entities: {
    entity_id: string;
    entity_type: string;
    identifier_value: string;
    role: string;
    event_count: number;
  }[];
}

export interface RawEventInspectionResponse {
  event_id: string;
  case_id: string;
  evidence_file_id: string;
  original_filename: string;
  evidence_sha256: string;
  record_index: number;
  raw_timestamp: string | null;
  source_verification: string;
  raw_record: Record<string, unknown>;
}

export interface InvalidRecordItem {
  event_id: string;
  case_id: string;
  evidence_file_id: string;
  source_filename: string;
  record_index: number;
  raw_timestamp: string | null;
  timestamp_status: string;
  parse_status: string;
  parse_error: string | null;
  raw_record: Record<string, unknown>;
}

export interface InvalidRecordsResponse {
  case_id: string;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  breakdown: {
    missing_timestamps: number;
    invalid_timestamps: number;
    timezone_required: number;
    ambiguous_dst: number;
    nonexistent_dst: number;
    structural_errors: number;
  };
  items: InvalidRecordItem[];
}

export interface EntitySummaryResponse {
  id: string;
  case_id: string;
  entity_type: string;
  identifier_value: string;
  display_label: string | null;
  event_count: number;
  source_file_count: number;
  source_filenames: string[];
  first_seen_utc: string | null;
  last_seen_utc: string | null;
  epistemic_note: string;
}

export interface EntityDetailResponse {
  entity: EntitySummaryResponse;
  events: {
    event_id: string;
    evidence_file_id: string;
    source_filename: string;
    record_index: number;
    role: string;
    raw_timestamp: string | null;
    normalized_timestamp_utc: string | null;
    event_type: string | null;
    summary: string | null;
    duplicate_group_id: string | null;
  }[];
}

export type FindingReviewStatus = "open" | "verified" | "dismissed" | "needs_follow_up";

export interface FindingResponse {
  id: string;
  case_id: string;
  evidence_file_id: string | null;
  event_id: string | null;
  entity_id: string | null;
  finding_type: string;
  severity: string;
  title: string;
  description: string;
  details_json: Record<string, unknown> | null;
  review_status: FindingReviewStatus;
  reviewer_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CaseAnalysisResponse {
  case_id: string;
  analyzed_events_count: number;
  duplicate_groups_count: number;
  flagged_duplicate_events_count: number;
  entities_count: number;
  cross_source_entities_count: number;
  findings_total: number;
  findings_by_type: Record<string, number>;
  message: string;
}
