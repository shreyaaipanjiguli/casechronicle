import { apiClient } from "./apiClient";
import type {
  AuditLogEntry,
  CaseArchiveResponse,
  CaseCreatePayload,
  CaseUpdatePayload,
  InvestigationCase,
} from "../types/case";

export async function listCases(includeArchived = false): Promise<InvestigationCase[]> {
  const response = await apiClient.get<InvestigationCase[]>("/cases", {
    params: { include_archived: includeArchived },
  });
  return response.data;
}

export async function getCase(caseId: string): Promise<InvestigationCase> {
  const response = await apiClient.get<InvestigationCase>(`/cases/${caseId}`);
  return response.data;
}

export async function createCase(payload: CaseCreatePayload): Promise<InvestigationCase> {
  const response = await apiClient.post<InvestigationCase>("/cases", payload);
  return response.data;
}

export async function updateCase(
  caseId: string,
  payload: CaseUpdatePayload
): Promise<InvestigationCase> {
  const response = await apiClient.patch<InvestigationCase>(`/cases/${caseId}`, payload);
  return response.data;
}

export async function archiveCase(caseId: string): Promise<CaseArchiveResponse> {
  const response = await apiClient.delete<CaseArchiveResponse>(`/cases/${caseId}`);
  return response.data;
}

export async function listCaseAuditLogs(caseId: string): Promise<AuditLogEntry[]> {
  const response = await apiClient.get<AuditLogEntry[]>(`/cases/${caseId}/audit-logs`);
  return response.data;
}
