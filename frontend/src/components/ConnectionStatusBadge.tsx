import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, WifiOff } from "lucide-react";
import type { ConnectionState } from "../types/health";
import { StatusPill, type StatusTone } from "./StatusPill";

interface ConnectionStatusBadgeProps {
  state: ConnectionState;
  onRefresh?: () => void;
  compact?: boolean;
}

const STATE_CONFIG: Record<
  ConnectionState,
  { label: string; tone: StatusTone }
> = {
  loading: { label: "Checking API…", tone: "info" },
  connected: { label: "API Connected", tone: "success" },
  degraded: { label: "API Degraded", tone: "warning" },
  error: { label: "API Unreachable", tone: "danger" },
};

export function ConnectionStatusBadge({
  state,
  onRefresh,
  compact = false,
}: ConnectionStatusBadgeProps) {
  const cfg = STATE_CONFIG[state];

  const icon =
    state === "loading" ? (
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
    ) : state === "connected" ? (
      <CheckCircle2 className="h-3.5 w-3.5" />
    ) : state === "degraded" ? (
      <AlertTriangle className="h-3.5 w-3.5" />
    ) : (
      <WifiOff className="h-3.5 w-3.5" />
    );

  return (
    <div className="inline-flex items-center gap-2">
      <StatusPill label={cfg.label} tone={cfg.tone} icon={icon} />
      {onRefresh && !compact && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={state === "loading"}
          title="Re-check backend health"
          className="inline-flex items-center gap-1 rounded-md border border-forensic-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-forensic-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${state === "loading" ? "animate-spin" : ""}`} />
          <span>Verify</span>
        </button>
      )}
    </div>
  );
}
