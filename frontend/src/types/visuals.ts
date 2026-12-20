export type GroupByMode = "user" | "ip" | "device" | "source";

export interface SwimlaneEventPoint {
  id: string;
  lane_key: string;
  evidence_file_id: string;
  source_filename: string;
  record_index: number;
  normalized_timestamp_utc: string;
  raw_timestamp: string | null;
  event_type: string | null;
  actor_identifier: string | null;
  source_ip: string | null;
  device_identifier: string | null;
  transaction_id: string | null;
  summary: string | null;
  duplicate_group_id: string | null;
  is_cross_source: boolean;
}

export interface SwimlaneLane {
  lane_key: string;
  lane_label: string;
  event_count: number;
  events: SwimlaneEventPoint[];
}

export interface QuietGapSpan {
  start_utc: string;
  end_utc: string;
  duration_minutes: number;
}

export interface HeatmapCell {
  date: string;
  hour: number;
  count: number;
}

export interface TimelineOverviewResponse {
  case_id: string;
  case_timezone: string;
  group_by: GroupByMode;
  total_events: number;
  returned_events: number;
  is_truncated: boolean;
  truncation_note: string | null;
  earliest_utc: string | null;
  latest_utc: string | null;
  lanes: SwimlaneLane[];
  quiet_gaps: QuietGapSpan[];
  heatmap: HeatmapCell[];
}

export interface GraphNode {
  id: string;
  entity_type: string;
  identifier_value: string;
  label: string;
  event_count: number;
  source_file_count: number;
  source_filenames: string[];
  column_bucket: "left" | "middle" | "right";
}

export interface GraphEdge {
  source_id: string;
  target_id: string;
  weight: number;
  cross_source: boolean;
  event_ids: string[];
}

export interface ConnectionGraphResponse {
  case_id: string;
  total_nodes: number;
  returned_nodes: number;
  has_more: boolean;
  disclaimer: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface StorySessionItem {
  account_label: string;
  start_utc: string;
  end_utc: string;
  sentence: string;
  event_ids: string[];
  event_count: number;
  source_filenames: string[];
}

export interface CaseStoryResponse {
  case_id: string;
  case_timezone: string;
  total_events_summarized: number;
  sessions: StorySessionItem[];
  methodology_note: string;
}
