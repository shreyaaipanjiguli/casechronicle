import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Download,
  Eye,
  FileText,
  Globe,
  Laptop,
  Loader2,
  LogIn,
  Search,
  Star,
  User,
} from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { RawEventInspectorModal } from "./RawEventInspectorModal";
import { StatusPill } from "./StatusPill";
import { extractApiError } from "../services/apiClient";
import { getCaseTimeline } from "../services/timelineService";
import {
  deleteBookmark,
  downloadFilteredTimeline,
  upsertBookmark,
} from "../services/toolsService";
import type {
  TimelineEventItem,
  TimelineQueryParams,
  TimelineResponse,
} from "../types/timeline";
import { formatUtcTimestamp } from "../utils/formatters";

interface TimelinePanelProps {
  caseId: string;
  onBookmarksChanged?: () => Promise<void>;
}

const ACTIVITY_CATEGORIES: { id: string; label: string }[] = [
  { id: "all", label: "All activity" },
  { id: "login", label: "Login activity" },
  { id: "network", label: "Network activity" },
  { id: "file", label: "File activity" },
  { id: "download", label: "Downloads" },
  { id: "transaction", label: "Transactions" },
  { id: "other", label: "Other activity" },
];

function getActivityMeta(eventType: string | null) {
  const lower = (eventType ?? "").toLowerCase();
  if (
    lower.includes("login") ||
    lower.includes("logout") ||
    lower.includes("signin") ||
    lower.includes("auth")
  ) {
    return {
      icon: LogIn,
      badge: "bg-blue-50 text-blue-600 ring-blue-100",
      dot: "bg-blue-500",
      friendlyLabel: lower.includes("logout")
        ? "Signed out"
        : lower.includes("login")
          ? "Signed in"
          : eventType ?? "Account activity",
    };
  }
  if (
    lower.includes("network") ||
    lower.includes("http") ||
    lower.includes("connection") ||
    lower.includes("token")
  ) {
    return {
      icon: Globe,
      badge: "bg-indigo-50 text-indigo-600 ring-indigo-100",
      dot: "bg-indigo-500",
      friendlyLabel: eventType?.replace(/_/g, " ") || "Network activity",
    };
  }
  if (lower.includes("download") || lower.includes("export")) {
    return {
      icon: Download,
      badge: "bg-rose-50 text-rose-600 ring-rose-100",
      dot: "bg-rose-500",
      friendlyLabel: eventType?.replace(/_/g, " ") || "Download",
    };
  }
  if (
    lower.includes("transaction") ||
    lower.includes("payment") ||
    lower.includes("wire") ||
    lower.includes("transfer")
  ) {
    return {
      icon: CreditCard,
      badge: "bg-teal-50 text-teal-600 ring-teal-100",
      dot: "bg-teal-500",
      friendlyLabel: eventType?.replace(/_/g, " ") || "Transaction",
    };
  }
  if (lower.includes("file") || lower.includes("document") || lower.includes("access")) {
    return {
      icon: FileText,
      badge: "bg-amber-50 text-amber-600 ring-amber-100",
      dot: "bg-amber-500",
      friendlyLabel: eventType?.replace(/_/g, " ") || "File activity",
    };
  }
  return {
    icon: Activity,
    badge: "bg-slate-100 text-slate-600 ring-slate-200",
    dot: "bg-slate-400",
    friendlyLabel: eventType?.replace(/_/g, " ") || "Activity recorded",
  };
}

function buildShortExplanation(ev: TimelineEventItem): string {
  if (ev.summary) return ev.summary;
  const parts: string[] = [];
  if (ev.actor_identifier) parts.push(`${ev.actor_identifier}`);
  if (ev.event_type) parts.push(`recorded "${ev.event_type.replace(/_/g, " ")}"`);
  if (ev.target_identifier) parts.push(`involving ${ev.target_identifier}`);
  return parts.length > 0
    ? parts.join(" ")
    : `Recorded in ${ev.source_filename} (Row #${ev.record_index}).`;
}

export function TimelinePanel({ caseId, onBookmarksChanged }: TimelinePanelProps) {
  const [query, setQuery] = useState<TimelineQueryParams>({
    order: "asc",
    page: 1,
    page_size: 25,
    timestamp_status: "valid",
    activity_category: "all",
    duplicate_only: false,
    cross_source_only: false,
    flagged_by_rule_only: false,
    bookmarked_only: false,
  });
  const [data, setData] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [inspectingEventId, setInspectingEventId] = useState<string | null>(
    null
  );
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<"csv" | "json" | null>(
    null
  );
  const [togglingBookmarkId, setTogglingBookmarkId] = useState<string | null>(
    null
  );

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

  async function handleToggleBookmark(ev: TimelineEventItem) {
    setTogglingBookmarkId(ev.id);
    setError(null);
    try {
      if (ev.is_bookmarked) {
        await deleteBookmark(caseId, ev.id);
      } else {
        await upsertBookmark(caseId, ev.id);
      }
      await loadTimeline();
      if (onBookmarksChanged) await onBookmarksChanged();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setTogglingBookmarkId(null);
    }
  }

  async function handleExport(format: "csv" | "json") {
    setExportingFormat(format);
    setError(null);
    try {
      await downloadFilteredTimeline(caseId, format, query);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="space-y-5">
      <Card
        title="Your Chronological Timeline"
        subtitle="All valid events arranged in exact time order (UTC) across your uploaded files"
        headerAction={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingFormat !== null || (data?.total ?? 0) === 0}
              onClick={() => void handleExport("csv")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-teal-600" />
              <span>{exportingFormat === "csv" ? "Exporting…" : "Export CSV"}</span>
            </button>

            <button
              type="button"
              disabled={exportingFormat !== null || (data?.total ?? 0) === 0}
              onClick={() => void handleExport("json")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-indigo-600" />
              <span>{exportingFormat === "json" ? "Exporting…" : "Export JSON"}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setQuery((prev) => ({
                  ...prev,
                  order: prev.order === "asc" ? "desc" : "asc",
                  page: 1,
                }))
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-indigo-600" />
              <span>
                {query.order === "asc" ? "Oldest First" : "Newest First"}
              </span>
            </button>
          </div>
        }
      >
        {/* Friendly Activity Filter Pills & Search */}
        <div className="mb-6 space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
          <div className="flex flex-wrap gap-2">
            {ACTIVITY_CATEGORIES.map((cat) => {
              const active = (query.activity_category ?? "all") === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => updateFilter({ activity_category: cat.id })}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:text-indigo-700"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={query.search ?? ""}
                onChange={(e) => updateFilter({ search: e.target.value })}
                placeholder="Search by user, IP address, device, or description…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <select
              value={query.evidence_file_id ?? ""}
              onChange={(e) => updateFilter({ evidence_file_id: e.target.value })}
              aria-label="Filter by source file"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">All uploaded files</option>
              {(data?.available_filters.evidence_files ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.original_filename}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowMoreFilters((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <span>Date &amp; Detail Filters</span>
              {showMoreFilters ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {showMoreFilters && (
            <div className="grid gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  From Date (UTC)
                </label>
                <input
                  type="datetime-local"
                  value={query.start_utc ? query.start_utc.slice(0, 16) : ""}
                  onChange={(e) =>
                    updateFilter({
                      start_utc: e.target.value
                        ? `${e.target.value}:00Z`
                        : undefined,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  To Date (UTC)
                </label>
                <input
                  type="datetime-local"
                  value={query.end_utc ? query.end_utc.slice(0, 16) : ""}
                  onChange={(e) =>
                    updateFilter({
                      end_utc: e.target.value
                        ? `${e.target.value}:59Z`
                        : undefined,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>

              <div className="flex flex-col justify-end gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(query.duplicate_only)}
                    onChange={(e) =>
                      updateFilter({ duplicate_only: e.target.checked })
                    }
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Show repeated activity only</span>
                </label>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/60 pt-3">
            <span className="text-[11px] font-semibold text-slate-500">
              Quick filters:
            </span>
            <button
              type="button"
              onClick={() =>
                updateFilter({
                  activity_category:
                    query.activity_category === "login" ? "all" : "login",
                })
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                query.activity_category === "login"
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
              }`}
            >
              Only logins
            </button>
            <button
              type="button"
              onClick={() =>
                updateFilter({
                  activity_category:
                    query.activity_category === "transaction"
                      ? "all"
                      : "transaction",
                })
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                query.activity_category === "transaction"
                  ? "bg-teal-600 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
              }`}
            >
              Only transactions
            </button>
            <button
              type="button"
              onClick={() =>
                updateFilter({ cross_source_only: !query.cross_source_only })
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                query.cross_source_only
                  ? "bg-indigo-600 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
              }`}
            >
              Cross-source
            </button>
            <button
              type="button"
              onClick={() =>
                updateFilter({ duplicate_only: !query.duplicate_only })
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                query.duplicate_only
                  ? "bg-amber-600 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
              }`}
            >
              Duplicates
            </button>
            <button
              type="button"
              onClick={() =>
                updateFilter({
                  flagged_by_rule_only: !query.flagged_by_rule_only,
                })
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                query.flagged_by_rule_only
                  ? "bg-rose-600 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
              }`}
            >
              Flagged by a rule
            </button>
            <button
              type="button"
              onClick={() =>
                updateFilter({ bookmarked_only: !query.bookmarked_only })
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                query.bookmarked_only
                  ? "bg-amber-500 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
              }`}
            >
              ★ Key events
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Showing <strong>{data?.items.length ?? 0}</strong> of{" "}
              <strong>{data?.total ?? 0}</strong> organized timeline event(s)
            </span>
            <button
              type="button"
              onClick={() =>
                setQuery({
                  order: "asc",
                  page: 1,
                  page_size: 25,
                  timestamp_status: "valid",
                  activity_category: "all",
                  duplicate_only: false,
                  cross_source_only: false,
                  flagged_by_rule_only: false,
                  bookmarked_only: false,
                })
              }
              className="font-semibold text-indigo-600 hover:underline"
            >
              Reset all filters
            </button>
          </div>
        </div>

        {loading && (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            <span>Building your timeline…</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        {!loading && data && data.items.length === 0 && (
          <EmptyState
            icon={<Clock className="h-6 w-6" />}
            title="No timeline events match yet"
            description="Upload and import your files in Uploaded Files, or clear your current filters to see all events."
          />
        )}

        {/* Visual Chronological Event Cards */}
        {!loading && data && data.items.length > 0 && (
          <>
            <div className="relative space-y-4 before:absolute before:bottom-4 before:left-5 before:top-4 before:w-0.5 before:bg-slate-200 sm:before:left-6">
              {data.items.map((ev) => {
                const meta = getActivityMeta(ev.event_type);
                const Icon = meta.icon;
                const isExpanded = expandedId === ev.id;

                return (
                  <div key={ev.id} className="relative pl-12 sm:pl-14">
                    {/* Timeline Node */}
                    <div
                      className={`absolute left-2.5 top-4 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white sm:left-3.5 ${meta.badge}`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </div>

                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition hover:border-indigo-200 hover:shadow-md sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-indigo-700">
                              {formatUtcTimestamp(ev.normalized_timestamp_utc)}
                            </span>
                            {ev.duplicate_group_id && (
                              <StatusPill
                                label="Repeated activity"
                                tone="warning"
                              />
                            )}
                          </div>
                          <h3 className="mt-1 text-base font-bold capitalize text-slate-900">
                            {meta.friendlyLabel}
                          </h3>
                          <p className="mt-1 text-sm text-slate-600">
                            {buildShortExplanation(ev)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={togglingBookmarkId === ev.id}
                            onClick={() => void handleToggleBookmark(ev)}
                            title={
                              ev.is_bookmarked
                                ? "Remove from Key Events"
                                : "Star as Key Event"
                            }
                            aria-label={
                              ev.is_bookmarked
                                ? "Remove from Key Events"
                                : "Star as Key Event"
                            }
                            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                              ev.is_bookmarked
                                ? "border-amber-300 bg-amber-50 text-amber-700"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                ev.is_bookmarked
                                  ? "fill-amber-400 text-amber-500"
                                  : ""
                              }`}
                            />
                            <span>{ev.is_bookmarked ? "Key Event" : "Star"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(isExpanded ? null : ev.id)
                            }
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <span>{isExpanded ? "Less" : "Details"}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setInspectingEventId(ev.id)}
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Original Record</span>
                          </button>
                        </div>
                      </div>

                      {/* Key Detail Chips */}
                      <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs">
                        {ev.actor_identifier && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 font-medium text-blue-800">
                            <User className="h-3 w-3" />
                            <span>{ev.actor_identifier}</span>
                          </span>
                        )}
                        {ev.source_ip && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 font-mono font-medium text-indigo-800">
                            <Globe className="h-3 w-3" />
                            <span>{ev.source_ip}</span>
                          </span>
                        )}
                        {ev.device_identifier && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 font-medium text-teal-800">
                            <Laptop className="h-3 w-3" />
                            <span>{ev.device_identifier}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-slate-600">
                          <FileText className="h-3 w-3" />
                          <span>
                            {ev.source_filename} (Row #{ev.record_index})
                          </span>
                        </span>
                      </div>

                      {/* Expandable Details */}
                      {isExpanded && (
                        <div className="mt-4 grid gap-3 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 text-xs sm:grid-cols-2">
                          <div>
                            <span className="text-slate-500">
                              Original timestamp in file:
                            </span>{" "}
                            <span className="font-mono font-semibold text-slate-800">
                              {ev.raw_timestamp ?? "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">
                              Aligned timeline time (UTC):
                            </span>{" "}
                            <span className="font-mono font-semibold text-teal-700">
                              {formatUtcTimestamp(ev.normalized_timestamp_utc)}
                            </span>
                          </div>
                          {ev.target_identifier && (
                            <div>
                              <span className="text-slate-500">
                                Destination / File:
                              </span>{" "}
                              <span className="font-semibold text-slate-800">
                                {ev.target_identifier}
                              </span>
                            </div>
                          )}
                          {ev.transaction_id && (
                            <div>
                              <span className="text-slate-500">
                                Transaction reference:
                              </span>{" "}
                              <span className="font-mono font-semibold text-slate-800">
                                {ev.transaction_id}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {data.page} of {data.total_pages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() =>
                    setQuery((prev) => ({
                      ...prev,
                      page: (prev.page ?? 1) - 1,
                    }))
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.total_pages}
                  onClick={() =>
                    setQuery((prev) => ({
                      ...prev,
                      page: (prev.page ?? 1) + 1,
                    }))
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50"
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
