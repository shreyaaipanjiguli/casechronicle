import { useEffect, useState } from "react";
import { FileCode2, Loader2, ShieldCheck, X } from "lucide-react";
import { StatusPill } from "./StatusPill";
import { extractApiError } from "../services/apiClient";
import { getEventDetail, getEventRaw } from "../services/timelineService";
import type { EventDetailResponse, RawEventInspectionResponse } from "../types/timeline";
import { formatUtcTimestamp } from "../utils/formatters";

interface RawEventInspectorModalProps {
  eventId: string | null;
  caseId: string;
  onClose: () => void;
}

export function RawEventInspectorModal({
  eventId,
  caseId,
  onClose,
}: RawEventInspectorModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<EventDetailResponse | null>(null);
  const [raw, setRaw] = useState<RawEventInspectionResponse | null>(null);

  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [d, r] = await Promise.all([
          getEventDetail(eventId!, caseId),
          getEventRaw(eventId!, caseId),
        ]);
        if (!cancelled) {
          setDetail(d);
          setRaw(r);
        }
      } catch (err) {
        if (!cancelled) {
          setError(extractApiError(err).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [eventId, caseId]);

  if (!eventId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-forensic-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-forensic-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FileCode2 className="h-4 w-4 text-navy-800" />
            <div>
              <h2 className="text-sm font-semibold text-navy-950">
                Event & Original Source Record Inspector
              </h2>
              <p className="text-[11px] text-slate-500">
                Direct traceability from normalized timeline event back to untouched evidence bytes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-forensic-50 hover:text-slate-700"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading && (
            <div className="flex items-center gap-2 py-10 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>Verifying preserved source file and loading original record…</span>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}

          {!loading && detail && raw && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3 text-xs">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Evidence Provenance
                  </div>
                  <p className="mt-1 font-medium text-navy-950">
                    {raw.original_filename} (Row #{raw.record_index})
                  </p>
                  <p className="mt-1 break-all font-mono text-[11px] text-slate-600">
                    SHA-256: {raw.evidence_sha256}
                  </p>
                  <div className="mt-2">
                    <StatusPill
                      label={raw.source_verification.replace(/_/g, " ")}
                      tone="success"
                      icon={<ShieldCheck className="h-3 w-3" />}
                    />
                  </div>
                </div>

                <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3 text-xs">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Timestamp Traceability
                  </div>
                  <p className="mt-1">
                    <span className="text-slate-500">Normalized UTC:</span>{" "}
                    <span className="font-mono font-semibold text-emerald-800">
                      {formatUtcTimestamp(detail.normalized_timestamp_utc)}
                    </span>
                  </p>
                  <p className="mt-1">
                    <span className="text-slate-500">Raw Timestamp:</span>{" "}
                    <span className="font-mono text-navy-950">
                      {detail.raw_timestamp ?? "—"}
                    </span>
                  </p>
                  <p className="mt-1">
                    <span className="text-slate-500">Timezone Basis:</span>{" "}
                    <span className="font-mono text-slate-700">
                      {detail.source_timezone_used ?? "—"}
                    </span>
                  </p>
                </div>
              </div>

              <div className="rounded-md border border-forensic-200 p-3 text-xs">
                <div className="text-[11px] font-semibold uppercase text-slate-500">
                  Extracted Identifiers
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500">User:</span>{" "}
                    <span className="font-mono">{detail.extracted_identifiers.user ?? "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">IP:</span>{" "}
                    <span className="font-mono">{detail.extracted_identifiers.ip ?? "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Device:</span>{" "}
                    <span className="font-mono">{detail.extracted_identifiers.device ?? "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Transaction:</span>{" "}
                    <span className="font-mono">
                      {detail.extracted_identifiers.transaction ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Target:</span>{" "}
                    <span className="font-mono">{detail.extracted_identifiers.target ?? "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Source Event ID:</span>{" "}
                    <span className="font-mono">
                      {detail.extracted_identifiers.event_id ?? "—"}
                    </span>
                  </div>
                </div>
              </div>

              {detail.linked_entities.length > 0 && (
                <div className="rounded-md border border-forensic-200 p-3 text-xs">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Correlated Exact Identifiers ({detail.linked_entities.length})
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {detail.linked_entities.map((ent) => (
                      <StatusPill
                        key={`${ent.entity_id}-${ent.role}`}
                        label={`${ent.entity_type}: ${ent.identifier_value} (${ent.event_count} events)`}
                        tone="info"
                      />
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase text-slate-500">
                  Original Source Record (Untouched Field Names & Values)
                </div>
                <pre className="max-h-72 overflow-auto rounded-md border border-navy-800 bg-navy-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
                  {JSON.stringify(raw.raw_record, null, 2)}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
