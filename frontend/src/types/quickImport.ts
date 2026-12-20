export type QuickImportQuestionType =
  | "select_timestamp_column"
  | "select_timezone"
  | "confirm_timestamp_unit";

export interface QuickImportQuestion {
  question_type: QuickImportQuestionType;
  prompt: string;
  explanation: string;
  options: string[];
  recommended_value: string | null;
  sample_values: Record<string, string[]>;
}

export interface QuickImportAnswers {
  timestamp_column?: string | null;
  source_timezone?: string | null;
  timestamp_format?: "iso_or_text" | "unix_seconds" | "unix_milliseconds" | null;
  mapping_overrides?: Record<string, string | null>;
}

export interface QuickImportFileResult {
  evidence_id: string;
  filename: string;
  status: "done" | "needs_input" | "error";
  total_records: number;
  usable_records: number;
  attention_records: number;
  assumptions: string[];
  questions: QuickImportQuestion[];
  applied_mapping: Record<string, string>;
  source_timezone: string | null;
  timestamp_format: string | null;
  message: string;
}

export interface QuickImportResponse {
  case_id: string;
  status: "done" | "needs_input";
  total_files: number;
  completed_files: number;
  needs_input_files: number;
  files: QuickImportFileResult[];
}

export interface DemoLoadResponse {
  case_id: string;
  case_number: string;
  title: string;
  reused_existing: boolean;
  is_fictional_sample: boolean;
  evidence_count: number;
  imported_events_count: number;
  attention_records_count: number;
  entities_count: number;
  findings_count: number;
  message: string;
}
