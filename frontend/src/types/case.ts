export type CaseStatus = "open" | "in_review" | "closed" | "archived";

export interface InvestigationCase {
  id: string;
  case_number: string;
  title: string;
  description: string | null;
  status: CaseStatus | string;
  default_timezone: string;
  evidence_count: number;
  valid_events_count: number;
  invalid_records_count: number;
  findings_count: number;
  entities_count: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface CaseCreatePayload {
  title: string;
  description?: string | null;
  case_number?: string | null;
  default_timezone: string;
}

export interface CaseUpdatePayload {
  title?: string;
  description?: string | null;
  case_number?: string;
  status?: CaseStatus;
  default_timezone?: string;
}

export interface CaseArchiveResponse {
  case: InvestigationCase;
  message: string;
  policy: string;
}

export interface AuditLogEntry {
  id: string;
  case_id: string | null;
  action: string;
  actor: string;
  entity_type: string | null;
  entity_id: string | null;
  details_json: Record<string, unknown> | null;
  created_at: string;
}
