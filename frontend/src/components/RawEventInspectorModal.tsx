import { useEffect, useState } from "react";
import { Clock, FileCode2, Loader2, ShieldCheck, X } from "lucide-react";
import { StatusPill } from "./StatusPill";
import { useExpertMode } from "../hooks/useExpertMode";
import { InfoTip } from "./InfoTip";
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
  const { isExpert } = useExpertMode();
  const [showRawJson, setShowRawJson] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<EventDetailResponse | null>(null);
  const [raw, setRaw] = useState<RawEventInspectionResponse | null>(null);

  useEffect(() => {
    setShowRawJson(isExpert);
  }, [isExpert, eventId]);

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

  useEffect(() => {
    if (!eventId) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [eventId, onClose]);

  if (!eventId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="raw-record-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-blue-50/70 via-indigo-50/60 to-teal-50/60 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <FileCode2 className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="raw-record-modal-title"
                className="text-base font-bold text-slate-900"
              >
                Original Record Details
              </h2>
              <p className="text-xs text-slate-600">
                Exact untouched information from your uploaded file
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
            aria-label="Close original record details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {loading && (
            <div className="flex items-center gap-2 py-10 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Checking saved file and loading original record…</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </div>
          )}

          {!loading && detail && raw && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-teal-200/80 bg-teal-50/50 p-4 text-xs">
                  <div className="font-semibold uppercase tracking-wider text-teal-800">
                    Where This Came From
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-slate-900">
                    {raw.original_filename} · Row #{raw.record_index}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Digital fingerprint verified against the preserved file copy.
                  </p>
                  <div className="mt-2.5">
                    <StatusPill
                      label={
                        raw.source_verification === "preserved_file_sha256_verified"
                          ? "Original file unchanged"
                          : "Saved snapshot"
                      }
                      tone="success"
                      icon={<ShieldCheck className="h-3.5 w-3.5" />}
                    />
                  </div>
                  <p className="mt-2 break-all font-mono text-[10px] text-slate-500">
                    SHA-256: {raw.evidence_sha256}
                  </p>
                </div>

                <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-indigo-800">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Original vs. Timeline Time</span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    <div>
                      <span className="text-slate-500">Aligned Timeline Time (UTC):</span>
                      <div className="font-mono text-sm font-bold text-teal-700">
                        {formatUtcTimestamp(detail.normalized_timestamp_utc)}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Original Timestamp in File:</span>
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {detail.raw_timestamp ?? "—"}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Timezone Used:</span>{" "}
                      <span className="font-mono text-slate-700">
                        {detail.source_timezone_used === "explicit_offset"
                          ? "Offset written in the record"
                          : detail.source_timezone_used ?? "—"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
                <div className="font-semibold uppercase tracking-wider text-slate-500">
                  Details Found in This Event
                </div>
                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500">User or account:</span>{" "}
                    <span className="font-semibold text-slate-900">
                      {detail.extracted_identifiers.user ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">IP address:</span>{" "}
                    <span className="font-mono font-semibold text-slate-900">
                      {detail.extracted_identifiers.ip ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Device:</span>{" "}
                    <span className="font-semibold text-slate-900">
                      {detail.extracted_identifiers.device ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Transaction:</span>{" "}
                    <span className="font-mono text-slate-900">
                      {detail.extracted_identifiers.transaction ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Destination:</span>{" "}
                    <span className="text-slate-900">
                      {detail.extracted_identifiers.target ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Record ID:</span>{" "}
                    <span className="font-mono text-slate-900">
                      {detail.extracted_identifiers.event_id ?? "—"}
                    </span>
                  </div>
                </div>
              </div>

              {detail.linked_entities.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                  <div className="font-semibold uppercase tracking-wider text-slate-500">
                    Shared Details Linked to This Event
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {detail.linked_entities.map((ent) => (
                      <StatusPill
                        key={`${ent.entity_id}-${ent.role}`}
                        label={`${ent.entity_type}: ${ent.identifier_value} (${ent.event_count} events)`}
                        tone="violet"
                      />
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <span>Untouched Original Fields &amp; Values</span>
                    <InfoTip glossaryKey="sha256" />
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRawJson((v) => !v)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    {showRawJson ? "Show Simple Table" : "View Raw JSON"}
                  </button>
                </div>

                {showRawJson ? (
                  <pre className="max-h-72 overflow-auto rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800">
                    {JSON.stringify(raw.raw_record, null, 2)}
                  </pre>
                ) : (
                  <div className="grid gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
                    {Object.entries(raw.raw_record).map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-white p-2.5 ring-1 ring-slate-100">
                        <div className="font-semibold text-slate-500">{k}</div>
                        <div className="mt-0.5 break-all font-medium text-slate-900">
                          {v === null || v === undefined || v === "" ? "—" : String(v)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
