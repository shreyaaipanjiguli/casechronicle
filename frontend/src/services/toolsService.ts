import { apiClient } from "./apiClient";
import type { TimelineQueryParams } from "../types/timeline";

export interface BookmarkItem {
  id: string;
  case_id: string;
  event_id: string;
  note: string | null;
  created_at: string;
  source_filename: string;
  record_index: number;
  raw_timestamp: string | null;
  normalized_timestamp_utc: string | null;
  event_type: string | null;
  actor_identifier: string | null;
  source_ip: string | null;
  device_identifier: string | null;
  transaction_id: string | null;
  summary: string | null;
}

export interface EvidenceVerifyFileItem {
  evidence_id: string;
  original_filename: string;
  expected_sha256: string;
  actual_sha256: string | null;
  status: "OK" | "MISMATCH" | "MISSING";
  detail: string;
}

export interface EvidenceVerifyResponse {
  case_id: string;
  checked_at_utc: string;
  total_files: number;
  ok_count: number;
  mismatch_count: number;
  missing_count: number;
  all_ok: boolean;
  files: EvidenceVerifyFileItem[];
}

export async function listBookmarks(caseId: string): Promise<BookmarkItem[]> {
  const { data } = await apiClient.get<BookmarkItem[]>(
    `/cases/${caseId}/bookmarks`
  );
  return data;
}

export async function upsertBookmark(
  caseId: string,
  eventId: string,
  note?: string | null
): Promise<BookmarkItem> {
  const { data } = await apiClient.post<BookmarkItem>(
    `/cases/${caseId}/bookmarks`,
    { event_id: eventId, note: note ?? null }
  );
  return data;
}

export async function deleteBookmark(
  caseId: string,
  eventId: string
): Promise<void> {
  await apiClient.delete(`/cases/${caseId}/bookmarks/${eventId}`);
}

export async function verifyCaseEvidence(
  caseId: string
): Promise<EvidenceVerifyResponse> {
  const { data } = await apiClient.post<EvidenceVerifyResponse>(
    `/cases/${caseId}/evidence/verify`
  );
  return data;
}

export async function downloadFilteredTimeline(
  caseId: string,
  format: "csv" | "json",
  params: TimelineQueryParams
): Promise<string> {
  const cleanedParams: Record<string, string | number | boolean> = { format };
  for (const [key, val] of Object.entries(params)) {
    if (key === "page" || key === "page_size") continue;
    if (val !== undefined && val !== null && val !== "") {
      cleanedParams[key] = val as string | number | boolean;
    }
  }
  const response = await apiClient.get<Blob>(`/cases/${caseId}/timeline/export`, {
    params: cleanedParams,
    responseType: "blob",
  });
  const disposition = response.headers["content-disposition"] as
    | string
    | undefined;
  let filename = `casechronicle_timeline.${format}`;
  if (disposition) {
    const match = /filename="?([^"]+)"?/i.exec(disposition);
    if (match?.[1]) {
      filename = match[1];
    }
  }
  const url = URL.createObjectURL(new Blob([response.data]));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return filename;
}
