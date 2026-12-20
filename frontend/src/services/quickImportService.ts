import { apiClient } from "./apiClient";
import type {
  QuickImportAnswers,
  QuickImportResponse,
} from "../types/quickImport";

export interface QuickImportPayload {
  evidence_ids: string[];
  answers?: Record<string, QuickImportAnswers>;
  default_timezone?: string | null;
  auto_accept_high_confidence?: boolean;
}

export async function runQuickImport(
  caseId: string,
  payload: QuickImportPayload
): Promise<QuickImportResponse> {
  const { data } = await apiClient.post<QuickImportResponse>(
    `/cases/${caseId}/quick-import`,
    payload
  );
  return data;
}
