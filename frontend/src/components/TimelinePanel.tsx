import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpDown,
  Clock,
  Eye,
  Filter,
  Loader2,
  Search,
} from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { RawEventInspectorModal } from "./RawEventInspectorModal";
import { StatusPill } from "./StatusPill";
import { extractApiError } from "../services/apiClient";
import { getCaseTimeline } from "../services/timelineService";
import type { TimelineQueryParams, TimelineResponse } from "../types/timeline";
import { formatUtcTimestamp } from "../utils/formatters";

interface TimelinePanelProps {
  caseId: string;
}

export function TimelinePanel({ caseId }: TimelinePanelProps) {
  const [query, setQuery] = useState<TimelineQueryParams>({
    order: "asc",
    page: 1,
    page_size: 25,
    timestamp_status: "valid",
    duplicate_only: false,
  });
  const [data, setData] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inspectingEventId, setInspectingEventId] = useState<string | null>(null);

  const loadTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getCaseTimeline(caseId, query);
      setData(res);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [caseId, query]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  function updateFilter(patch: Partial<TimelineQueryParams>) {
    setQuery((prev) => ({ ...prev, ...patch, page: 1 }));
  }

  return (
    <div className="space-y-4">
      <Card
        title="Unified Chronological Investigation Timeline"
        subtitle="Successfully normalized events ordered in UTC across all imported case evidence files"
        headerAction={
          <button
            type="button"
            onClick={() =>
              setQuery((prev) => ({
                ...prev,
                order: prev.order === "asc" ? "desc" : "asc",
                page: 1,
              }))
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-forensic-200 bg-white px-3 py-1.5 text-xs font-medium text-navy-900 hover:bg-forensic-50"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            <span>{query.order === "asc" ? "Oldest First (ASC)" : "Newest First (DESC)"}</span>
          </button>
        }
      >
        {/* Filter Bar */}
        <div className="mb-4 space-y-3 rounded-md border border-forensic-200 bg-forensic-50/70 p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={query.search ?? ""}
                onChange={(e) => updateFilter({ search: e.target.value })}
                placeholder="Search event type, user, IP, device, transaction, summary…"
                className="w-full rounded-md border border-forensic-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <select
              value={query.evidence_file_id ?? ""}
              onChange={(e) => updateFilter({ evidence_file_id: e.target.value })}
              className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              <option value="">All Evidence Sources</option>
              {(data?.available_filters.evidence_files ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.original_filename}
                </option>
              ))}
            </select>

            <select
              value={query.event_type ?? ""}
              onChange={(e) => updateFilter({ event_type: e.target.value })}
              className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              <option value="">All Event Types</option>
              {(data?.available_filters.event_types ?? []).map((et) => (
                <option key={et} value={et}>
                  {et}
                </option>
              ))}
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(query.duplicate_only)}
                onChange={(e) => updateFilter({ duplicate_only: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>Duplicates only</span>
            </label>
          </div>

          <div className="grid gap-2 sm:grid-cols-4">
            <input
              type="text"
              value={query.user ?? ""}
              onChange={(e) => updateFilter({ user: e.target.value })}
              placeholder="Filter User / Account"
              className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={query.ip ?? ""}
              onChange={(e) => updateFilter({ ip: e.target.value })}
              placeholder="Filter IP Address"
              className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={query.device ?? ""}
              onChange={(e) => updateFilter({ device: e.target.value })}
              placeholder="Filter Device"
              className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              value={query.transaction ?? ""}
              onChange={(e) => updateFilter({ transaction: e.target.value })}
              placeholder="Filter Transaction ID"
              className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="grid gap-2 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase text-slate-500">
                Start UTC (inclusive)
              </label>
              <input
                type="datetime-local"
                value={query.start_utc ? query.start_utc.slice(0, 16) : ""}
                onChange={(e) =>
                  updateFilter({
                    start_utc: e.target.value ? `${e.target.value}:00Z` : undefined,
                  })
                }
                className="w-full rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase text-slate-500">
                End UTC (inclusive)
              </label>
              <input
                type="datetime-local"
                value={query.end_utc ? query.end_utc.slice(0, 16) : ""}
                onChange={(e) =>
                  updateFilter({
                    end_utc: e.target.value ? `${e.target.value}:59Z` : undefined,
                  })
                }
                className="w-full rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase text-slate-500">
                Timestamp Status
              </label>
              <select
                value={query.timestamp_status ?? "valid"}
                onChange={(e) => updateFilter({ timestamp_status: e.target.value })}
                className="w-full rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="valid">Valid Normalized Only</option>
                <option value="all">All Statuses</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-medium uppercase text-slate-500">
                Page Size
              </label>
              <select
                value={query.page_size ?? 25}
                onChange={(e) =>
                  updateFilter({ page_size: Number(e.target.value) || 25 })
                }
                className="w-full rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value={10}>10 per page</option>
                <option value={25}>25 per page</option>
                <option value={50}>50 per page</option>
                <option value={100}>100 per page</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div className="flex items-center gap-1.5">
              <Filter className="h-3 w-3" />
              <span>
                Showing {data?.items.length ?? 0} of {data?.total ?? 0} normalized timeline
                event(s). Quarantined records appear in the Invalid Records tab.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                setQuery({
                  order: "asc",
                  page: 1,
                  page_size: 25,
                  timestamp_status: "valid",
                  duplicate_only: false,
                })
              }
              className="font-medium text-blue-700 hover:underline"
            >
              Reset Filters
            </button>
          </div>
        </div>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>Loading unified chronological timeline…</span>
          </div>
        )}

        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {error}
          </div>
        )}

        {!loading && data && data.items.length === 0 && (
          <EmptyState
            icon={<Clock className="h-5 w-5" />}
            title="No normalized timeline events match"
            description="Import mapped evidence files from the Evidence Intake tab or clear active filters to inspect chronological events."
          />
        )}

        {!loading && data && data.items.length > 0 && (
          <>
            <div className="overflow-x-auto rounded-md border border-forensic-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-forensic-200 bg-forensic-50 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Timestamp (UTC)</th>
                    <th className="px-3 py-2.5 font-semibold">Source</th>
                    <th className="px-3 py-2.5 font-semibold">Event Type</th>
                    <th className="px-3 py-2.5 font-semibold">Identifiers</th>
                    <th className="px-3 py-2.5 font-semibold">Flags</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Traceability</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-forensic-100">
                  {data.items.map((ev) => (
                    <tr key={ev.id} className="bg-white hover:bg-forensic-50/50">
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-mono text-[11px] font-semibold text-navy-950">
                          {formatUtcTimestamp(ev.normalized_timestamp_utc)}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                          Raw: {ev.raw_timestamp ?? "—"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-medium text-slate-800">{ev.source_filename}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          Record #{ev.record_index}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="font-medium text-navy-900">
                          {ev.event_type ?? "—"}
                        </span>
                        {ev.summary && (
                          <p className="mt-0.5 line-clamp-1 max-w-xs text-[11px] text-slate-500">
                            {ev.summary}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top font-mono text-[11px] text-slate-700">
                        {ev.actor_identifier && <div>user: {ev.actor_identifier}</div>}
                        {ev.source_ip && <div>ip: {ev.source_ip}</div>}
                        {ev.device_identifier && <div>dev: {ev.device_identifier}</div>}
                        {ev.transaction_id && <div>txn: {ev.transaction_id}</div>}
                        {!ev.actor_identifier &&
                          !ev.source_ip &&
                          !ev.device_identifier &&
                          !ev.transaction_id && <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        {ev.duplicate_group_id ? (
                          <StatusPill label={ev.duplicate_group_id} tone="warning" />
                        ) : (
                          <StatusPill label="Normalized" tone="success" />
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right align-top">
                        <button
                          type="button"
                          onClick={() => setInspectingEventId(ev.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-forensic-200 bg-white px-2.5 py-1 text-[11px] font-medium text-navy-900 hover:bg-forensic-50"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Inspect Source</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {data.page} of {data.total_pages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() =>
                    setQuery((prev) => ({ ...prev, page: (prev.page ?? 1) - 1 }))
                  }
                  className="rounded-md border border-forensic-200 bg-white px-3 py-1.5 font-medium hover:bg-forensic-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.total_pages}
                  onClick={() =>
                    setQuery((prev) => ({ ...prev, page: (prev.page ?? 1) + 1 }))
                  }
                  className="rounded-md border border-forensic-200 bg-white px-3 py-1.5 font-medium hover:bg-forensic-50 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </Card>

      <RawEventInspectorModal
        eventId={inspectingEventId}
        caseId={caseId}
        onClose={() => setInspectingEventId(null)}
      />
    </div>
  );
}
