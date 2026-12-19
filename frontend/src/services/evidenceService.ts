import { apiClient } from "./apiClient";
import type {
  EvidenceFile,
  EvidencePreviewResponse,
  EvidenceUploadResponse,
  FieldMappingResponse,
  FieldMappingUpdatePayload,
  ImportSummaryResponse,
  ValidationSummaryResponse,
} from "../types/evidence";

export async function uploadEvidenceFiles(
  caseId: string,
  files: File[]
): Promise<EvidenceUploadResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file);
  }
  const response = await apiClient.post<EvidenceUploadResponse>(
    `/cases/${caseId}/evidence`,
    formData,
    {
      headers: {
        "Content-Type": "multipart/form-data",
      },
      timeout: 60000,
    }
  );
  return response.data;
}

export async function listCaseEvidence(caseId: string): Promise<EvidenceFile[]> {
  const response = await apiClient.get<EvidenceFile[]>(`/cases/${caseId}/evidence`);
  return response.data;
}

export async function getEvidenceDetail(evidenceId: string): Promise<EvidenceFile> {
  const response = await apiClient.get<EvidenceFile>(`/evidence/${evidenceId}`);
  return response.data;
}

export async function previewEvidence(
  evidenceId: string,
  limit = 25,
  offset = 0
): Promise<EvidencePreviewResponse> {
  const response = await apiClient.get<EvidencePreviewResponse>(
    `/evidence/${evidenceId}/preview`,
    { params: { limit, offset } }
  );
  return response.data;
}

export async function getEvidenceMappings(
  evidenceId: string
): Promise<FieldMappingResponse> {
  const response = await apiClient.get<FieldMappingResponse>(
    `/evidence/${evidenceId}/mappings`
  );
  return response.data;
}

export async function saveEvidenceMappings(
  evidenceId: string,
  payload: FieldMappingUpdatePayload
): Promise<FieldMappingResponse> {
  const response = await apiClient.put<FieldMappingResponse>(
    `/evidence/${evidenceId}/mappings`,
    payload
  );
  return response.data;
}

export async function validateEvidence(
  evidenceId: string,
  draft?: { mapping?: Record<string, string | null>; source_timezone?: string | null }
): Promise<ValidationSummaryResponse> {
  const response = await apiClient.post<ValidationSummaryResponse>(
    `/evidence/${evidenceId}/validate`,
    draft ?? null
  );
  return response.data;
}

export async function importEvidence(
  evidenceId: string
): Promise<ImportSummaryResponse> {
  const response = await apiClient.post<ImportSummaryResponse>(
    `/evidence/${evidenceId}/import`
  );
  return response.data;
}
