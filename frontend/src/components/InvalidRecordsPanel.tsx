import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, FileCode2, Loader2 } from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { StatusPill } from "./StatusPill";
import { extractApiError } from "../services/apiClient";
import { getCaseInvalidRecords } from "../services/timelineService";
import type { InvalidRecordItem, InvalidRecordsResponse } from "../types/timeline";

interface InvalidRecordsPanelProps {
  caseId: string;
}

function getFriendlyReason(item: InvalidRecordItem): {
  badge: string;
  explanation: string;
} {
  switch (item.parse_status) {
    case "missing_timestamp":
      return {
        badge: "Missing date",
        explanation: "This record does not contain a date or time.",
      };
    case "invalid_timestamp":
      return {
        badge: "Unreadable date",
        explanation:
          "We found a date, but its format could not be understood.",
      };
    case "ambiguous_dst":
      return {
        badge: "Ambiguous date",
        explanation:
          "This date could represent more than one possible time due to a daylight-saving clock change.",
      };
    case "nonexistent_dst":
      return {
        badge: "Skipped clock hour",
        explanation:
          "This time fell during a skipped daylight-saving hour and did not occur in that timezone.",
      };
    case "timezone_required":
      return {
        badge: "Timezone needed",
        explanation:
          "This date has no timezone offset, so we could not safely guess when it occurred.",
      };
    default:
      return {
        badge: "Formatting issue",
        explanation:
          item.parse_error ?? "This record could not be read cleanly.",
      };
  }
}

export function InvalidRecordsPanel({ caseId }: InvalidRecordsPanelProps) {
  const [parseStatus, setParseStatus] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InvalidRecordsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedRecord, setExpandedRecord] =
    useState<InvalidRecordItem | null>(null);

  const loadInvalid = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getCaseInvalidRecords(caseId, {
        page,
        page_size: 25,
        parse_status: parseStatus === "all" ? undefined : parseStatus,
      });
      setData(res);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [caseId, page, parseStatus]);

  useEffect(() => {
    void loadInvalid();
  }, [loadInvalid]);

  return (
    <Card
      title="Records Needing Attention"
      subtitle="Records with missing, unreadable, or ambiguous dates are safely kept here so nothing is ever lost or silently deleted"
      headerAction={
        <select
          value={parseStatus}
          onChange={(e) => {
            setParseStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter records needing attention"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
        >
          <option value="all">All issues</option>
          <option value="missing_timestamp">Missing date</option>
          <option value="invalid_timestamp">Unreadable date</option>
          <option value="ambiguous_dst">Ambiguous date</option>
          <option value="nonexistent_dst">Skipped clock hour</option>
          <option value="timezone_required">Timezone needed</option>
          <option value="invalid_record">Formatting issue</option>
        </select>
      }
    >
      {data && data.total > 0 && (
        <div className="mb-5 grid gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4">
            <div className="text-xs font-medium text-amber-800">
              Missing date
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-900">
              {data.breakdown.missing_timestamps}
            </div>
          </div>
          <div className="rounded-2xl border border-rose-200/80 bg-rose-50/60 p-4">
            <div className="text-xs font-medium text-rose-800">
              Unreadable date
            </div>
            <div className="mt-1 text-2xl font-extrabold text-rose-900">
              {data.breakdown.invalid_timestamps}
            </div>
          </div>
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/60 p-4">
            <div className="text-xs font-medium text-indigo-800">
              Ambiguous / DST
            </div>
            <div className="mt-1 text-2xl font-extrabold text-indigo-900">
              {data.breakdown.ambiguous_dst + data.breakdown.nonexistent_dst}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs font-medium text-slate-600">
              Formatting issues
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">
              {data.breakdown.structural_errors +
                data.breakdown.timezone_required}
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          <span>Loading records needing attention…</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {!loading && data && data.items.length === 0 && (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6 text-teal-600" />}
          title="No records need attention"
          description="Every imported record had a clear, usable date—or you haven't imported any files yet."
        />
      )}

      {!loading && data && data.items.length > 0 && (
        <div className="space-y-4">
          {data.items.map((item) => {
            const friendly = getFriendlyReason(item);
            const isExpanded = expandedRecord?.event_id === item.event_id;

            return (
              <div
                key={item.event_id}
                className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill
                        label={friendly.badge}
                        tone="warning"
                        icon={<AlertTriangle className="h-3.5 w-3.5" />}
                      />
                      <span className="text-xs font-medium text-slate-500">
                        From <strong>{item.source_filename}</strong> · Record #
                        {item.record_index}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      {friendly.explanation}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Value found in date column:{" "}
                      <span className="font-mono font-semibold text-slate-700">
                        {item.raw_timestamp ? `"${item.raw_timestamp}"` : "Empty / blank"}
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRecord(isExpanded ? null : item)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-indigo-600" />
                    <span>
                      {isExpanded ? "Hide Original Record" : "View Original Record"}
                    </span>
                  </button>
                </div>

                {isExpanded && (
                  <pre className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800">
                    {JSON.stringify(item.raw_record, null, 2)}
                  </pre>
                )}
              </div>
            );
          })}

          <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
            <span>
              Page {data.page} of {data.total_pages} ({data.total} record(s))
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
