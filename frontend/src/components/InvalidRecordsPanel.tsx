import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { StatusPill } from "./StatusPill";
import { extractApiError } from "../services/apiClient";
import { getCaseInvalidRecords } from "../services/timelineService";
import type { InvalidRecordItem, InvalidRecordsResponse } from "../types/timeline";

interface InvalidRecordsPanelProps {
  caseId: string;
}

export function InvalidRecordsPanel({ caseId }: InvalidRecordsPanelProps) {
  const [parseStatus, setParseStatus] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InvalidRecordsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedRecord, setExpandedRecord] = useState<InvalidRecordItem | null>(null);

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
      title="Quarantined & Invalid Evidence Records"
      subtitle="Records with missing, invalid, DST-ambiguous, DST-nonexistent, or structurally malformed data preserved without silent discard"
      headerAction={
        <select
          value={parseStatus}
          onChange={(e) => {
            setParseStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
        >
          <option value="all">All Quarantined Statuses</option>
          <option value="missing_timestamp">Missing Timestamp</option>
          <option value="invalid_timestamp">Invalid Timestamp</option>
          <option value="timezone_required">Timezone Required</option>
          <option value="ambiguous_dst">Ambiguous DST</option>
          <option value="nonexistent_dst">Nonexistent DST</option>
          <option value="invalid_record">Structural Anomaly</option>
        </select>
      }
    >
      {data && (
        <div className="mb-4 grid gap-2.5 sm:grid-cols-6">
          <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-2.5 text-xs">
            <div className="text-[10px] uppercase text-slate-500">Missing TS</div>
            <div className="mt-0.5 font-bold text-navy-950">
              {data.breakdown.missing_timestamps}
            </div>
          </div>
          <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-2.5 text-xs">
            <div className="text-[10px] uppercase text-slate-500">Invalid TS</div>
            <div className="mt-0.5 font-bold text-navy-950">
              {data.breakdown.invalid_timestamps}
            </div>
          </div>
          <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-2.5 text-xs">
            <div className="text-[10px] uppercase text-slate-500">TZ Required</div>
            <div className="mt-0.5 font-bold text-navy-950">
              {data.breakdown.timezone_required}
            </div>
          </div>
          <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-2.5 text-xs">
            <div className="text-[10px] uppercase text-slate-500">Ambiguous DST</div>
            <div className="mt-0.5 font-bold text-navy-950">
              {data.breakdown.ambiguous_dst}
            </div>
          </div>
          <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-2.5 text-xs">
            <div className="text-[10px] uppercase text-slate-500">Nonexistent DST</div>
            <div className="mt-0.5 font-bold text-navy-950">
              {data.breakdown.nonexistent_dst}
            </div>
          </div>
          <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-2.5 text-xs">
            <div className="text-[10px] uppercase text-slate-500">Structural</div>
            <div className="mt-0.5 font-bold text-navy-950">
              {data.breakdown.structural_errors}
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          <span>Loading quarantined records…</span>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {!loading && data && data.items.length === 0 && (
        <EmptyState
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-700" />}
          title="No quarantined records found"
          description="All imported records in this case normalized cleanly, or no evidence files have been imported yet."
        />
      )}

      {!loading && data && data.items.length > 0 && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-md border border-rose-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-rose-200 bg-rose-50 text-[11px] uppercase text-rose-800">
                <tr>
                  <th className="px-3 py-2 font-semibold">Source & Row</th>
                  <th className="px-3 py-2 font-semibold">Original Timestamp</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Processing Explanation</th>
                  <th className="px-3 py-2 text-right font-semibold">Raw Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rose-100">
                {data.items.map((item) => (
                  <tr key={item.event_id} className="bg-white">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-navy-950">{item.source_filename}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        Record #{item.record_index}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">
                      {item.raw_timestamp ?? "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill
                        label={item.parse_status.replace(/_/g, " ")}
                        tone="danger"
                        icon={<AlertTriangle className="h-3 w-3" />}
                      />
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{item.parse_error ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRecord(
                            expandedRecord?.event_id === item.event_id ? null : item
                          )
                        }
                        className="text-xs font-medium text-blue-700 hover:underline"
                      >
                        {expandedRecord?.event_id === item.event_id ? "Hide JSON" : "Raw JSON"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {expandedRecord && (
            <div className="rounded-md border border-navy-800 bg-navy-950 p-4 text-xs text-slate-100">
              <div className="mb-2 text-[11px] text-slate-300">
                Quarantined Source Record #{expandedRecord.record_index} from{" "}
                {expandedRecord.source_filename}
              </div>
              <pre className="overflow-x-auto font-mono text-[11px]">
                {JSON.stringify(expandedRecord.raw_record, null, 2)}
              </pre>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {data.page} of {data.total_pages} ({data.total} quarantined record(s))
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-forensic-200 bg-white px-3 py-1.5 font-medium hover:bg-forensic-50 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-forensic-200 bg-white px-3 py-1.5 font-medium hover:bg-forensic-50 disabled:opacity-50"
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
