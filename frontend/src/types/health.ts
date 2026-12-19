export interface DatabaseHealth {
  connected: boolean;
  dialect: string;
  error: string | null;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  version: string;
  environment: string;
  timestamp_utc: string;
  database: DatabaseHealth;
}

export type ConnectionState = "loading" | "connected" | "degraded" | "error";
