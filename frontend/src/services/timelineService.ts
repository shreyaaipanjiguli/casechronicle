import { apiClient } from "./apiClient";
import type {
  CaseAnalysisResponse,
  EntityDetailResponse,
  EntitySummaryResponse,
  EventDetailResponse,
  FindingResponse,
  FindingReviewStatus,
  InvalidRecordsResponse,
  RawEventInspectionResponse,
  TimelineQueryParams,
  TimelineResponse,
} from "../types/timeline";

export async function getCaseTimeline(
  caseId: string,
  params: TimelineQueryParams
): Promise<TimelineResponse> {
  const cleanedParams: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== "") {
      cleanedParams[key] = val as string | number | boolean;
    }
  }
  const response = await apiClient.get<TimelineResponse>(`/cases/${caseId}/timeline`, {
    params: cleanedParams,
  });
  return response.data;
}

export async function getEventDetail(
  eventId: string,
  caseId?: string
): Promise<EventDetailResponse> {
  const response = await apiClient.get<EventDetailResponse>(`/events/${eventId}`, {
    params: caseId ? { case_id: caseId } : undefined,
  });
  return response.data;
}

export async function getEventRaw(
  eventId: string,
  caseId?: string
): Promise<RawEventInspectionResponse> {
  const response = await apiClient.get<RawEventInspectionResponse>(
    `/events/${eventId}/raw`,
    { params: caseId ? { case_id: caseId } : undefined }
  );
  return response.data;
}

export async function getCaseInvalidRecords(
  caseId: string,
  params: { page?: number; page_size?: number; parse_status?: string; evidence_file_id?: string }
): Promise<InvalidRecordsResponse> {
  const cleanedParams: Record<string, string | number> = {};
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== "") {
      cleanedParams[key] = val as string | number;
    }
  }
  const response = await apiClient.get<InvalidRecordsResponse>(
    `/cases/${caseId}/invalid-records`,
    { params: cleanedParams }
  );
  return response.data;
}

export async function analyzeCase(caseId: string): Promise<CaseAnalysisResponse> {
  const response = await apiClient.post<CaseAnalysisResponse>(`/cases/${caseId}/analyze`);
  return response.data;
}

export async function listCaseEntities(
  caseId: string,
  params?: {
    entity_type?: string;
    min_events?: number;
    cross_source_only?: boolean;
    search?: string;
  }
): Promise<EntitySummaryResponse[]> {
  const response = await apiClient.get<EntitySummaryResponse[]>(
    `/cases/${caseId}/entities`,
    { params }
  );
  return response.data;
}

export async function getEntityDetail(
  entityId: string,
  caseId?: string
): Promise<EntityDetailResponse> {
  const response = await apiClient.get<EntityDetailResponse>(`/entities/${entityId}`, {
    params: caseId ? { case_id: caseId } : undefined,
  });
  return response.data;
}

export async function listCaseFindings(
  caseId: string,
  params?: {
    finding_type?: string;
    severity?: string;
    review_status?: string;
  }
): Promise<FindingResponse[]> {
  const response = await apiClient.get<FindingResponse[]>(`/cases/${caseId}/findings`, {
    params,
  });
  return response.data;
}

export async function reviewFinding(
  findingId: string,
  payload: { review_status: FindingReviewStatus; reviewer_notes?: string | null }
): Promise<FindingResponse> {
  const response = await apiClient.patch<FindingResponse>(
    `/findings/${findingId}`,
    payload
  );
  return response.data;
}

export async function downloadCasePdfReport(
  caseId: string,
  timelineLimit = 200,
  reportMode: "full" | "short" = "full"
): Promise<{ filename: string; reportId: string | null }> {
  const response = await apiClient.post<Blob>(
    `/cases/${caseId}/reports/pdf`,
    null,
    {
      params: { timeline_limit: timelineLimit, report_mode: reportMode },
      responseType: "blob",
      timeout: 60000,
    }
  );

  const disposition = response.headers["content-disposition"] as string | undefined;
  let filename = `CaseChronicle_${caseId.slice(0, 8)}_Report.pdf`;
  if (disposition) {
    const match = /filename="?([^"]+)"?/i.exec(disposition);
    if (match?.[1]) {
      filename = match[1];
    }
  }

  const reportId = (response.headers["x-report-id"] as string | undefined) ?? null;

  const blob = new Blob([response.data], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return { filename, reportId };
}
