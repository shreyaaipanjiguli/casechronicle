import { useCallback, useEffect, useState } from "react";
import { extractApiError, type ApiErrorInfo } from "../services/apiClient";
import { fetchBackendHealth } from "../services/healthService";
import type { ConnectionState, HealthResponse } from "../types/health";

export interface BackendHealthResult {
  state: ConnectionState;
  data: HealthResponse | null;
  error: ApiErrorInfo | null;
  lastCheckedAt: string | null;
  refresh: () => Promise<void>;
}

export function useBackendHealth(): BackendHealthResult {
  const [state, setState] = useState<ConnectionState>("loading");
  const [data, setData] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<ApiErrorInfo | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setState("loading");
    setError(null);
    try {
      const health = await fetchBackendHealth();
      setData(health);
      setState(health.status === "ok" && health.database.connected ? "connected" : "degraded");
      setLastCheckedAt(new Date().toISOString());
    } catch (err) {
      setData(null);
      setError(extractApiError(err));
      setState("error");
      setLastCheckedAt(new Date().toISOString());
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { state, data, error, lastCheckedAt, refresh };
}
