import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Database,
  FileWarning,
  FolderOpen,
  Loader2,
  RefreshCw,
  Server,
} from "lucide-react";
import { Card } from "../components/Card";
import { ConnectionStatusBadge } from "../components/ConnectionStatusBadge";
import { EmptyState } from "../components/EmptyState";
import { StatusPill } from "../components/StatusPill";
import type { BackendHealthResult } from "../hooks/useBackendHealth";
import { apiBaseUrl, extractApiError } from "../services/apiClient";
import { listCases } from "../services/caseService";
import type { InvestigationCase } from "../types/case";
import { formatUtcTimestamp } from "../utils/formatters";

export function DashboardPage() {
  const health = useOutletContext<BackendHealthResult>();
  const [cases, setCases] = useState<InvestigationCase[]>([]);
  const [casesLoading, setCasesLoading] = useState(true);
  const [casesError, setCasesError] = useState<string | null>(null);

  const loadCases = useCallback(async () => {
    setCasesLoading(true);
    setCasesError(null);
    try {
      const data = await listCases(false);
      setCases(data);
    } catch (err) {
      setCasesError(extractApiError(err).message);
    } finally {
      setCasesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  const totalEvidenceCount = cases.reduce((sum, c) => sum + c.evidence_count, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-navy-950">
            Investigation Workspace Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Live backend telemetry and real database-backed investigation
            case summaries.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void health.refresh();
            void loadCases();
          }}
          disabled={health.state === "loading" || casesLoading}
          className="inline-flex items-center gap-2 rounded-md border border-forensic-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-forensic-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${
              health.state === "loading" || casesLoading ? "animate-spin" : ""
            }`}
          />
          <span>Refresh Workspace</span>
        </button>
      </div>

      {/* Real Backend Health Status Panel */}
      <Card
        title="Backend Service & Database Connectivity"
        subtitle={`Live probe against ${apiBaseUrl}/health`}
        headerAction={<ConnectionStatusBadge state={health.state} compact />}
      >
        {health.state === "loading" && !health.data && (
          <div className="flex items-center gap-3 rounded-md border border-blue-100 bg-blue-50/70 px-4 py-3 text-xs text-blue-900">
            <Activity className="h-4 w-4 animate-pulse text-blue-600" />
            <span>Querying FastAPI health endpoint…</span>
          </div>
        )}

        {health.state === "error" && health.error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Backend Connection Failed ({health.error.code})
                </p>
                <p className="text-rose-800">{health.error.message}</p>
                <p className="pt-1 font-mono text-[11px] text-rose-700">
                  Target: {apiBaseUrl}/health
                </p>
              </div>
            </div>
          </div>
        )}

        {health.data && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-md border border-forensic-200 bg-forensic-50/60 p-3.5">
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                <Server className="h-3.5 w-3.5 text-navy-700" />
                <span>Service</span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-navy-950">
                {health.data.service}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                v{health.data.version} · {health.data.environment}
              </p>
            </div>

            <div className="rounded-md border border-forensic-200 bg-forensic-50/60 p-3.5">
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                <Database className="h-3.5 w-3.5 text-navy-700" />
                <span>Database</span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-navy-950">
                {health.data.database.connected ? "Connected" : "Disconnected"}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                Dialect: {health.data.database.dialect}
              </p>
            </div>

            <div className="rounded-md border border-forensic-200 bg-forensic-50/60 p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Active Cases / Evidence
              </div>
              <p className="mt-1.5 text-sm font-semibold text-navy-950">
                {cases.length} case(s) · {totalEvidenceCount} file(s)
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Derived directly from SQLite
              </p>
            </div>

            <div className="rounded-md border border-forensic-200 bg-forensic-50/60 p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Server Timestamp
              </div>
              <p className="mt-1.5 font-mono text-xs font-medium text-navy-950">
                {formatUtcTimestamp(health.data.timestamp_utc)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Checked: {formatUtcTimestamp(health.lastCheckedAt)}
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* Real Active Cases & Timeline Readiness */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Active Investigation Cases"
          subtitle="Live records from GET /api/v1/cases"
          headerAction={
            <Link
              to="/cases"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              <span>Manage Cases</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        >
          {casesLoading ? (
            <div className="flex items-center gap-2 py-8 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>Loading active cases…</span>
            </div>
          ) : casesError ? (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {casesError}
            </div>
          ) : cases.length === 0 ? (
            <EmptyState
              icon={<FolderOpen className="h-5 w-5" />}
              title="No active investigation cases yet"
              description="Create your first case on the Cases page to upload CSV/JSON digital records, map fields, and validate timestamps."
              action={
                <Link
                  to="/cases"
                  className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-800"
                >
                  <span>Go to Cases</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-forensic-100">
              {cases.slice(0, 5).map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/cases/${item.id}`}
                      className="block truncate text-xs font-semibold text-navy-950 hover:text-blue-700 hover:underline"
                    >
                      {item.case_number} · {item.title}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {item.evidence_count} evidence file(s) · Default TZ:{" "}
                      {item.default_timezone}
                    </p>
                  </div>
                  <StatusPill label={item.status} tone="info" />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Investigation Pipeline & Forensic Readiness"
          subtitle="Phases 1–5 active inside each Case Workspace"
        >
          <EmptyState
            icon={<FileWarning className="h-5 w-5" />}
            badge="Timeline, Correlation & Findings Active"
            title="Open a case to inspect timelines and findings"
            description="Upload CSV/JSON records, map fields and timezones, inspect the unified UTC timeline with raw source drilldown, review quarantined records, and run deterministic duplicate & shared-identifier correlation inside any Case Workspace."
            action={
              <Link
                to="/cases"
                className="inline-flex items-center gap-1.5 rounded-md border border-forensic-200 bg-white px-3.5 py-2 text-xs font-medium text-navy-900 hover:bg-forensic-50"
              >
                <span>Open Cases Directory</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
        </Card>
      </div>
    </div>
  );
}
