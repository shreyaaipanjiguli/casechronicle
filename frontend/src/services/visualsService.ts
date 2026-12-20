import { apiClient } from "./apiClient";
import type {
  CaseStoryResponse,
  ConnectionGraphResponse,
  GroupByMode,
  TimelineOverviewResponse,
} from "../types/visuals";

export async function getTimelineOverview(
  caseId: string,
  groupBy: GroupByMode = "user"
): Promise<TimelineOverviewResponse> {
  const { data } = await apiClient.get<TimelineOverviewResponse>(
    `/cases/${caseId}/timeline/overview`,
    { params: { group_by: groupBy } }
  );
  return data;
}

export async function getConnectionGraph(
  caseId: string,
  limit = 60
): Promise<ConnectionGraphResponse> {
  const { data } = await apiClient.get<ConnectionGraphResponse>(
    `/cases/${caseId}/graph`,
    { params: { limit } }
  );
  return data;
}

export async function getCaseStory(caseId: string): Promise<CaseStoryResponse> {
  const { data } = await apiClient.get<CaseStoryResponse>(
    `/cases/${caseId}/story`
  );
  return data;
}
