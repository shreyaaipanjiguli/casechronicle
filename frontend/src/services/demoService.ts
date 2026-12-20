import { apiClient } from "./apiClient";
import type { DemoLoadResponse } from "../types/quickImport";

/**
 * Loads a genuine fictional sample investigation through the backend /demo/load endpoint
 * (creates/reuses sample case, uploads committed demo-evidence files, runs Quick Import & analysis).
 */
export async function loadOneClickDemo(
  forceNew = false
): Promise<DemoLoadResponse> {
  const { data } = await apiClient.post<DemoLoadResponse>("/demo/load", {
    force_new: forceNew,
  });
  return data;
}
