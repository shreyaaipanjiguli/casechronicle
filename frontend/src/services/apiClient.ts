import axios from "axios";

const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000/api/v1";

export const apiBaseUrl =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  DEFAULT_API_BASE_URL;

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  timeout: 8000,
  headers: {
    Accept: "application/json",
  },
});

export interface ApiErrorInfo {
  message: string;
  code: string;
  statusCode?: number;
  isNetworkError: boolean;
}

export function extractApiError(error: unknown): ApiErrorInfo {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return {
        message:
          error.code === "ECONNABORTED"
            ? "Backend request timed out. Verify the FastAPI server is responsive."
            : "Cannot reach the backend API. Ensure FastAPI is running at " +
              apiBaseUrl +
              ".",
        code: error.code || "NETWORK_ERROR",
        isNetworkError: true,
      };
    }

    const payload = error.response.data as
      | { error?: { code?: string; message?: string }; detail?: string }
      | undefined;

    const message =
      payload?.error?.message ||
      payload?.detail ||
      `Backend returned HTTP ${error.response.status}.`;

    return {
      message,
      code: payload?.error?.code || `HTTP_${error.response.status}`,
      statusCode: error.response.status,
      isNetworkError: false,
    };
  }

  return {
    message:
      error instanceof Error ? error.message : "An unexpected client error occurred.",
    code: "UNKNOWN_ERROR",
    isNetworkError: false,
  };
}
