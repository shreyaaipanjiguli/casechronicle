import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns3,
  CopyCheck,
  Eye,
  FileCheck2,
  Loader2,
  Sparkles,
} from "lucide-react";
import { Card } from "./Card";
import { StatusPill } from "./StatusPill";
import { extractApiError } from "../services/apiClient";
import {
  getEvidenceMappings,
  importEvidence,
  previewEvidence,
  saveEvidenceMappings,
  validateEvidence,
} from "../services/evidenceService";
import type {
  EvidenceFile,
  EvidencePreviewResponse,
  FieldMappingResponse,
  ImportSummaryResponse,
  PreviewRecordItem,
  ValidationRecordDiagnostic,
  ValidationSummaryResponse,
} from "../types/evidence";
import { formatUtcTimestamp } from "../utils/formatters";

interface EvidencePipelinePanelProps {
  evidence: EvidenceFile;
  initialStep?: PipelineStep;
  onEvidenceUpdated: () => Promise<void>;
  onNavigateTab: (tab: "timeline" | "attention") => void;
}

export type PipelineStep = "preview" | "mapping" | "validate";

const FRIENDLY_FIELDS: {
  key: string;
  label: string;
  required?: boolean;
  explanation: string;
}[] = [
  {
    key: "timestamp",
    label: "Date and time",
    required: true,
    explanation: "When the activity happened (required to build a timeline).",
  },
  {
    key: "event_type",
    label: "Activity",
    explanation: "What happened (for example: login, download, or transfer).",
  },
  {
    key: "user",
    label: "User or account",
    explanation: "Who performed the action or which account was used.",
  },
  {
    key: "ip",
    label: "IP address",
    explanation: "The network address recorded for the activity.",
  },
  {
    key: "device",
    label: "Device",
    explanation: "Computer, phone, or device name.",
  },
  {
    key: "transaction",
    label: "Transaction reference",
    explanation: "Payment or transfer ID if this file includes financial activity.",
  },
  {
    key: "event_id",
    label: "Record ID",
    explanation: "Unique ID number from the original file.",
  },
  {
    key: "target",
    label: "File or destination",
    explanation: "Server, file, or destination affected by the activity.",
  },
  {
    key: "summary",
    label: "Description",
    explanation: "Short note or message describing the event.",
  },
];

function explainValidationIssue(diag: ValidationRecordDiagnostic): string {
  const recLabel = `Record #${diag.record_index}`;
  const rawRecordId =
    diag.raw_record?.event_id ??
    diag.raw_record?.id ??
    diag.raw_record?.record_id;
  const prefix = rawRecordId ? `${String(rawRecordId)} (${recLabel})` : recLabel;

  switch (diag.timestamp_status) {
    case "missing":
      return `${prefix} — We could not find a date or time in this record.`;
    case "invalid":
      return diag.parse_status === "invalid_record"
        ? `${prefix} — This row had formatting issues (${diag.error ?? "unreadable row"}).`
        : `${prefix} — The date "${diag.raw_timestamp ?? ""}" is present, but we could not understand its format.`;
    case "timezone_required":
      return `${prefix} — The date "${diag.raw_timestamp ?? ""}" has no timezone offset. Please select which timezone these records came from.`;
    case "ambiguous_dst":
      return `${prefix} — The date "${diag.raw_timestamp ?? ""}" falls during a daylight-saving clock change and could mean two different times.`;
    case "nonexistent_dst":
      return `${prefix} — The date "${diag.raw_timestamp ?? ""}" falls in a skipped daylight-saving hour that did not exist in the selected timezone.`;
    default:
      return `${prefix} — ${diag.error ?? "Needs review."}`;
  }
}

export function EvidencePipelinePanel({
  evidence,
  initialStep = "mapping",
  onEvidenceUpdated,
  onNavigateTab,
}: EvidencePipelinePanelProps) {
  const [activeStep, setActiveStep] = useState<PipelineStep>(initialStep);

  // Preview state
  const [preview, setPreview] = useState<EvidencePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [inspectedRecord, setInspectedRecord] =
    useState<PreviewRecordItem | null>(null);

  // Mapping state
  const [mappingInfo, setMappingInfo] = useState<FieldMappingResponse | null>(null);
  const [draftMapping, setDraftMapping] = useState<Record<string, string>>({});
  const [draftTimezone, setDraftTimezone] = useState<string>("");
  const [draftTimestampFormat, setDraftTimestampFormat] = useState<
    "iso_or_text" | "unix_seconds" | "unix_milliseconds" | ""
  >("");
  const [draftClockOffsetSeconds, setDraftClockOffsetSeconds] = useState<number>(0);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [mappingSaving, setMappingSaving] = useState(false);
  const [mappingError, setMappingError] = useState<string | null>(null);
  const [showAdvancedMapping, setShowAdvancedMapping] = useState(false);
  const [prepopulatedFromSuggestions, setPrepopulatedFromSuggestions] =
    useState(false);

  // Validation & import state
  const [validation, setValidation] = useState<ValidationSummaryResponse | null>(
    null
  );
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] =
    useState<ImportSummaryResponse | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);

  useEffect(() => {
    setActiveStep(initialStep);
  }, [initialStep, evidence.id]);

  const loadPreviewAndMappings = useCallback(async () => {
    setPreviewLoading(true);
    setMappingLoading(true);
    setPreviewError(null);
    setMappingError(null);
    setPipelineError(null);
    setValidation(null);
    setImportResult(null);
    setInspectedRecord(null);
    setPrepopulatedFromSuggestions(false);

    try {
      const [prevRes, mapRes] = await Promise.all([
        previewEvidence(evidence.id, 25, 0),
        getEvidenceMappings(evidence.id),
      ]);
      setPreview(prevRes);
      setMappingInfo(mapRes);

      const savedKeys = Object.keys(mapRes.mapping ?? {});
      if (savedKeys.length > 0) {
        setDraftMapping({ ...mapRes.mapping });
      } else {
        // Automatically pre-populate high/medium confidence suggestions into draft,
        // while still requiring explicit user confirmation!
        const suggestedDraft: Record<string, string> = {};
        for (const [field, suggestion] of Object.entries(
          mapRes.suggestions ?? {}
        )) {
          if (suggestion.score >= 0.7) {
            suggestedDraft[field] = suggestion.source_field;
          }
        }
        setDraftMapping(suggestedDraft);
        if (Object.keys(suggestedDraft).length > 0) {
          setPrepopulatedFromSuggestions(true);
        }
      }
      setDraftTimezone(mapRes.source_timezone ?? "");
      setDraftTimestampFormat(mapRes.timestamp_format ?? "");
      setDraftClockOffsetSeconds(mapRes.clock_offset_seconds ?? 0);
    } catch (err) {
      const info = extractApiError(err);
      setPreviewError(info.message);
      setMappingError(info.message);
    } finally {
      setPreviewLoading(false);
      setMappingLoading(false);
    }
  }, [evidence.id]);

  useEffect(() => {
    void loadPreviewAndMappings();
  }, [loadPreviewAndMappings]);

  function handleApplyReusable(
    sourceMapping: Record<string, string>,
    tz: string | null
  ) {
    setDraftMapping({ ...sourceMapping });
    if (tz) setDraftTimezone(tz);
    setMappingError(null);
  }

  async function handleConfirmAndContinue() {
    setMappingSaving(true);
    setMappingError(null);
    setPipelineError(null);
    setImportResult(null);
    try {
      const updated = await saveEvidenceMappings(evidence.id, {
        mapping: draftMapping,
        source_timezone: draftTimezone.trim() || null,
        timestamp_format: draftTimestampFormat || null,
        clock_offset_seconds: draftClockOffsetSeconds,
        confirm: true,
      });
      setMappingInfo(updated);
      setDraftMapping({ ...updated.mapping });
      setDraftTimezone(updated.source_timezone ?? "");
      setDraftTimestampFormat(updated.timestamp_format ?? "");
      setDraftClockOffsetSeconds(updated.clock_offset_seconds ?? 0);
      setPrepopulatedFromSuggestions(false);

      const summary = await validateEvidence(evidence.id);
      setValidation(summary);
      setActiveStep("validate");
      await onEvidenceUpdated();
    } catch (err) {
      setMappingError(extractApiError(err).message);
    } finally {
      setMappingSaving(false);
    }
  }

  async function handleRevalidateSaved() {
    setValidating(true);
    setPipelineError(null);
    setImportResult(null);
    try {
      const summary = await validateEvidence(evidence.id);
      setValidation(summary);
    } catch (err) {
      setPipelineError(extractApiError(err).message);
    } finally {
      setValidating(false);
    }
  }

  async function handleImport() {
    setImporting(true);
    setPipelineError(null);
    try {
      const res = await importEvidence(evidence.id);
      setImportResult(res);
      setValidation(res.validation);
      await onEvidenceUpdated();
    } catch (err) {
      setPipelineError(extractApiError(err).message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card
      title={`Preparing: ${evidence.original_filename}`}
      subtitle="Follow these three quick checks before adding records to your timeline"
      headerAction={
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveStep("preview")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeStep === "preview"
                ? "bg-indigo-600 text-white shadow-xs"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>1. Preview File</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveStep("mapping")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeStep === "mapping"
                ? "bg-indigo-600 text-white shadow-xs"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>2. Check Columns</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveStep("validate");
              if (!validation && mappingInfo?.is_confirmed) {
                void handleRevalidateSaved();
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeStep === "validate"
                ? "bg-indigo-600 text-white shadow-xs"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            <span>3. Check &amp; Import</span>
          </button>
        </div>
      }
    >
      {/* STEP 1: PREVIEW FILE */}
      {activeStep === "preview" && (
        <div className="space-y-5">
          {previewLoading && (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Reading your file safely…</span>
            </div>
          )}

          {previewError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {previewError}
            </div>
          )}

          {preview && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                  <div className="text-xs font-medium text-slate-500">
                    Records found in file
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-slate-900">
                    {preview.total_records}
                  </div>
                </div>
                <div className="rounded-2xl border border-teal-200/80 bg-teal-50/60 p-4">
                  <div className="text-xs font-medium text-teal-800">
                    Readable structure
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-teal-700">
                    {preview.structurally_valid_records}
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 p-4">
                  <div className="text-xs font-medium text-amber-800">
                    Formatting issues
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-amber-700">
                    {preview.structurally_invalid_records}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-500">
                Note: Readable structure means the row could be read from CSV or
                JSON. Dates and times are checked separately in Step 3.
              </p>

              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Row</th>
                      {preview.detected_headers.slice(0, 5).map((header) => (
                        <th key={header} className="px-3.5 py-2.5 font-semibold">
                          {header}
                        </th>
                      ))}
                      <th className="px-3.5 py-2.5 font-semibold">Original</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.records.slice(0, 10).map((rec) => (
                      <tr
                        key={rec.record_index}
                        className={
                          rec.is_structurally_valid ? "bg-white" : "bg-amber-50/40"
                        }
                      >
                        <td className="px-3.5 py-2.5 font-mono text-slate-500">
                          #{rec.record_index}
                        </td>
                        {preview.detected_headers.slice(0, 5).map((header) => (
                          <td
                            key={header}
                            className="max-w-[180px] truncate px-3.5 py-2.5 text-slate-800"
                            title={String(rec.raw_record[header] ?? "")}
                          >
                            {rec.raw_record[header] !== undefined &&
                            rec.raw_record[header] !== null &&
                            String(rec.raw_record[header]) !== ""
                              ? String(rec.raw_record[header])
                              : "—"}
                          </td>
                        ))}
                        <td className="px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setInspectedRecord(
                                inspectedRecord?.record_index ===
                                  rec.record_index
                                  ? null
                                  : rec
                              )
                            }
                            className="font-semibold text-indigo-600 hover:underline"
                          >
                            {inspectedRecord?.record_index === rec.record_index
                              ? "Hide"
                              : "View Raw"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {inspectedRecord && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>
                      Original record #{inspectedRecord.record_index} (untouched)
                    </span>
                    {inspectedRecord.parse_error && (
                      <span className="text-amber-700">
                        {inspectedRecord.parse_error}
                      </span>
                    )}
                  </div>
                  <pre className="overflow-x-auto rounded-xl bg-white p-3 font-mono text-xs text-slate-800 ring-1 ring-slate-200">
                    {JSON.stringify(inspectedRecord.raw_record, null, 2)}
                  </pre>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveStep("mapping")}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:from-blue-700 hover:to-indigo-700"
                >
                  <span>Next: Check Columns</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* STEP 2: FIELD MAPPING & TIMEZONE */}
      {activeStep === "mapping" && (
        <div className="space-y-5">
          {mappingLoading && (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Finding the columns in your file…</span>
            </div>
          )}

          {mappingError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {mappingError}
            </div>
          )}

          {mappingInfo && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      We found these details in your file. Please check that
                      they match before continuing.
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {prepopulatedFromSuggestions && !mappingInfo.is_confirmed
                        ? "We pre-filled our best matches for you—review them and click Confirm and Continue."
                        : mappingInfo.is_confirmed
                          ? "These column matches have been confirmed. You can update them anytime."
                          : "Select the matching column for Date and time, plus any other details your file includes."}
                    </p>
                  </div>
                </div>

                <StatusPill
                  label={
                    mappingInfo.is_confirmed
                      ? "Confirmed"
                      : "Needs your confirmation"
                  }
                  tone={mappingInfo.is_confirmed ? "success" : "warning"}
                />
              </div>

              <div className="grid gap-3">
                {FRIENDLY_FIELDS.map((field) => {
                  const selectedCol = draftMapping[field.key] ?? "";
                  const suggestion = mappingInfo.suggestions[field.key];
                  const examples = selectedCol
                    ? mappingInfo.sample_values?.[selectedCol] ?? []
                    : suggestion
                      ? mappingInfo.sample_values?.[suggestion.source_field] ?? []
                      : [];

                  return (
                    <div
                      key={field.key}
                      className="grid items-start gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-5">
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          What this information means
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {field.label}
                          </span>
                          {field.required && (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                              Required
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {field.explanation}
                        </p>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Column found in your file
                        </label>
                        <select
                          value={selectedCol}
                          onChange={(e) =>
                            setDraftMapping((prev) => ({
                              ...prev,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                        >
                          <option value="">
                            {field.required
                              ? "— Choose date & time column —"
                              : "— Not in this file —"}
                          </option>
                          {mappingInfo.detected_headers.map((header) => (
                            <option key={header} value={header}>
                              {header}
                            </option>
                          ))}
                        </select>
                        {examples.length > 0 && (
                          <p className="mt-1.5 truncate text-xs text-slate-500">
                            Example:{" "}
                            <span className="font-mono text-slate-700">
                              {examples[0]}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Our suggestion
                        </div>
                        {suggestion ? (
                          <div className="mt-1.5 space-y-1">
                            <div className="font-mono text-xs font-semibold text-indigo-700">
                              {suggestion.source_field}
                            </div>
                            <StatusPill
                              label={
                                mappingInfo.is_confirmed
                                  ? "Confirmed"
                                  : "Needs your confirmation"
                              }
                              tone={mappingInfo.is_confirmed ? "success" : "warning"}
                            />
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-slate-400">
                            No automatic match
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Friendly Timezone Question */}
              <div className="rounded-2xl border border-teal-200/80 bg-teal-50/50 p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white">
                    <Clock className="h-4 w-4" />
                  </div>
                  <div className="flex-1 space-y-2">
                    <label className="block text-sm font-bold text-slate-900">
                      Which timezone were these records originally created in?
                    </label>
                    <p className="text-xs leading-relaxed text-slate-600">
                      If a date in your file already includes a timezone offset
                      (such as <code className="font-mono">+05:30</code> or{" "}
                      <code className="font-mono">Z</code>), we use that exact
                      offset automatically. If a date has no timezone written on
                      it, we never guess—choose the source timezone below so
                      every file lines up accurately.
                    </p>
                    <select
                      value={draftTimezone}
                      onChange={(e) => setDraftTimezone(e.target.value)}
                      className="w-full max-w-md rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100"
                    >
                      <option value="">
                        — Select a timezone (required if dates have no offset) —
                      </option>
                      {mappingInfo.available_timezones.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {(mappingInfo.unix_timestamp_hint || draftTimestampFormat) && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                    <div className="flex-1 space-y-2">
                      <label className="block text-sm font-bold text-slate-900">
                        Numeric timestamp detected — confirm how to read these numbers
                      </label>
                      <p className="text-xs leading-relaxed text-slate-700">
                        {mappingInfo.unix_timestamp_hint
                          ? mappingInfo.unix_timestamp_hint.explanation
                          : "Choose whether your numeric timestamps represent seconds or milliseconds since 1970 (Unix epoch). We never guess numeric timestamp units silently."}
                      </p>
                      <select
                        value={draftTimestampFormat}
                        onChange={(e) =>
                          setDraftTimestampFormat(
                            e.target.value as
                              | "iso_or_text"
                              | "unix_seconds"
                              | "unix_milliseconds"
                              | ""
                          )
                        }
                        className="w-full max-w-md rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-100"
                      >
                        <option value="">Standard date/time text (ISO, CSV dates)</option>
                        <option value="unix_seconds">Unix epoch seconds (10 digits, e.g. 1766048400)</option>
                        <option value="unix_milliseconds">Unix epoch milliseconds (13 digits, e.g. 1766048400000)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Collapsible Advanced Settings */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/60">
                <button
                  type="button"
                  onClick={() => setShowAdvancedMapping((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  <span>
                    Advanced Settings (suggestion confidence, match reasons &amp;
                    reuse from other files)
                  </span>
                  {showAdvancedMapping ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>

                {showAdvancedMapping && (
                  <div className="space-y-4 border-t border-slate-200/80 p-4 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                      <label className="block font-semibold text-slate-800">
                        Clock Offset Correction (optional, seconds)
                      </label>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Only change this if you know the recording device&apos;s clock was fast or slow (e.g., enter{" "}
                        <code className="font-mono">-300</code> if the clock ran 5 minutes fast). Original timestamps remain unchanged.
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <input
                          type="number"
                          min={-86400}
                          max={86400}
                          value={draftClockOffsetSeconds}
                          onChange={(e) =>
                            setDraftClockOffsetSeconds(Number(e.target.value) || 0)
                          }
                          className="w-36 rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900"
                        />
                        {draftClockOffsetSeconds !== 0 && (
                          <span className="font-medium text-indigo-700">
                            Will {draftClockOffsetSeconds > 0 ? "add" : "subtract"}{" "}
                            {Math.abs(draftClockOffsetSeconds / 60).toFixed(1)} minute(s) after UTC conversion
                          </span>
                        )}
                      </div>
                    </div>

                    {mappingInfo.reusable_mappings.length > 0 && (
                      <div>
                        <div className="mb-2 font-semibold text-slate-700">
                          Reuse column settings from another file in this
                          investigation:
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {mappingInfo.reusable_mappings.map((hint) => (
                            <button
                              key={hint.source_evidence_id}
                              type="button"
                              onClick={() =>
                                handleApplyReusable(
                                  hint.mapping,
                                  hint.source_timezone
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <CopyCheck className="h-3.5 w-3.5 text-indigo-600" />
                              <span>Copy from {hint.source_filename}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="font-semibold text-slate-700">
                        Suggestion confidence &amp; match details:
                      </div>
                      {Object.entries(mappingInfo.suggestions).length === 0 ? (
                        <p className="text-slate-500">
                          No automatic column matches were detected.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-slate-600">
                          {Object.entries(mappingInfo.suggestions).map(
                            ([fieldKey, s]) => (
                              <li
                                key={fieldKey}
                                className="rounded-xl bg-white p-2.5 ring-1 ring-slate-200/70"
                              >
                                <span className="font-semibold text-slate-800">
                                  {fieldKey}
                                </span>{" "}
                                &rarr;{" "}
                                <span className="font-mono text-indigo-700">
                                  {s.source_field}
                                </span>{" "}
                                (Suggestion confidence:{" "}
                                {Math.round(s.score * 100)}%) — {s.reason}
                              </li>
                            )
                          )}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => void handleConfirmAndContinue()}
                  disabled={mappingSaving}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
                >
                  {mappingSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>
                    {mappingSaving
                      ? "Checking Your File…"
                      : "Confirm and Continue"}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* STEP 3: FRIENDLY VALIDATION & IMPORT */}
      {activeStep === "validate" && (
        <div className="space-y-5">
          {pipelineError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {pipelineError}
            </div>
          )}

          {validating && (
            <div className="flex items-center gap-2 py-6 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Checking every record in your file…</span>
            </div>
          )}

          {!mappingInfo?.is_confirmed && !validating && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Please confirm your columns in Step 2 first so we know which column
              holds the date and time.
              <button
                type="button"
                onClick={() => setActiveStep("mapping")}
                className="ml-3 font-semibold underline"
              >
                Go to Step 2
              </button>
            </div>
          )}

          {importResult && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-teal-200 bg-teal-50 p-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
                <div>
                  <h3 className="text-sm font-bold text-teal-950">
                    Records added to your investigation!
                  </h3>
                  <p className="mt-1 text-xs text-teal-900">
                    <strong>{importResult.valid_events_count}</strong> event(s)
                    added to your timeline and{" "}
                    <strong>{importResult.quarantined_events_count}</strong>{" "}
                    record(s) preserved separately for review.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {importResult.quarantined_events_count > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab("attention")}
                    className="rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                  >
                    View Records Needing Attention
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateTab("timeline")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                >
                  <span>View Timeline</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {validation && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50/70 to-teal-50/60 p-5">
                <h3 className="text-base font-bold text-slate-900">
                  Your file has been checked!
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Records with usable dates can appear in your timeline. Records
                  needing attention will be preserved separately for review.
                </p>
              </div>

              {validation.requires_timezone_selection && (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-bold">Timezone Selection Needed</p>
                    <p className="mt-1 text-xs leading-relaxed">
                      {validation.timezone_required_timestamps} record(s) have
                      dates without a timezone offset. Go back to Step 2 and
                      select which timezone these records were originally
                      created in.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveStep("mapping")}
                      className="mt-2 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                    >
                      Select Timezone in Step 2
                    </button>
                  </div>
                </div>
              )}

              {/* Three Understandable Summary Cards */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="text-xs font-semibold text-slate-500">
                    Records successfully read
                  </div>
                  <div className="mt-1.5 text-3xl font-extrabold text-slate-900">
                    {validation.total_records}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Total rows found in this file
                  </p>
                </div>

                <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5 shadow-xs">
                  <div className="text-xs font-semibold text-teal-800">
                    Records with usable dates
                  </div>
                  <div className="mt-1.5 text-3xl font-extrabold text-teal-700">
                    {validation.valid_records}
                  </div>
                  <p className="mt-1 text-xs text-teal-700">
                    Ready to appear in your timeline
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-xs">
                  <div className="text-xs font-semibold text-amber-800">
                    Records needing attention
                  </div>
                  <div className="mt-1.5 text-3xl font-extrabold text-amber-700">
                    {validation.invalid_records}
                  </div>
                  <p className="mt-1 text-xs text-amber-800">
                    Preserved separately so nothing is lost
                  </p>
                </div>
              </div>

              {/* Plain-English Issue Explanations */}
              {validation.issues.length > 0 && (
                <div className="rounded-2xl border border-amber-200/80 bg-white p-5">
                  <h4 className="text-sm font-bold text-slate-900">
                    Why {validation.invalid_records} record
                    {validation.invalid_records === 1 ? "" : "s"} need
                    attention
                  </h4>
                  <ul className="mt-3 space-y-2 text-sm text-slate-700">
                    {validation.issues.map((diag) => (
                      <li
                        key={diag.record_index}
                        className="flex items-start gap-2 rounded-xl bg-amber-50/60 px-3.5 py-2.5 text-xs"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <span>{explainValidationIssue(diag)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Sample Aligned Dates */}
              {validation.sample_normalized.length > 0 && (
                <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Preview of Aligned Dates (UTC)
                  </h4>
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {validation.sample_normalized.slice(0, 4).map((item) => (
                      <div
                        key={item.record_index}
                        className="rounded-xl bg-white p-3 text-xs ring-1 ring-slate-200/70"
                      >
                        <div className="font-semibold text-teal-700">
                          {formatUtcTimestamp(item.normalized_timestamp_utc)}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          Original (#{item.record_index}):{" "}
                          {item.raw_timestamp ?? "—"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {validation.invalid_records > 0 ? (
                  <button
                    type="button"
                    onClick={() => onNavigateTab("attention")}
                    className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    View Records Needing Attention
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={() => void handleImport()}
                  disabled={
                    importing ||
                    !mappingInfo?.is_confirmed ||
                    validation.requires_timezone_selection
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {importing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>
                    {importing ? "Importing Records…" : "Import Ready Records"}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
