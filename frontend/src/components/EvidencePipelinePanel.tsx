import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Columns3,
  CopyCheck,
  DatabaseZap,
  Eye,
  FileWarning,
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
  ValidationSummaryResponse,
} from "../types/evidence";
import { formatUtcTimestamp } from "../utils/formatters";

interface EvidencePipelinePanelProps {
  evidence: EvidenceFile;
  onEvidenceUpdated: () => Promise<void>;
}

const TARGET_FIELD_DEFINITIONS: {
  key: string;
  label: string;
  required?: boolean;
  hint: string;
}[] = [
  { key: "timestamp", label: "Timestamp", required: true, hint: "Event date/time column" },
  { key: "event_type", label: "Event Type", hint: "Action, activity, or event name" },
  { key: "user", label: "User / Account", hint: "Actor or account identifier" },
  { key: "ip", label: "IP Address", hint: "Source or client IP" },
  { key: "device", label: "Device", hint: "Device ID or hostname" },
  { key: "transaction", label: "Transaction ID", hint: "Payment or transaction reference" },
  { key: "event_id", label: "Event ID", hint: "Source record or log ID" },
  { key: "target", label: "Target", hint: "Target resource or destination" },
  { key: "summary", label: "Summary / Notes", hint: "Descriptive message" },
];

type PipelineStep = "preview" | "mapping" | "validate";

export function EvidencePipelinePanel({
  evidence,
  onEvidenceUpdated,
}: EvidencePipelinePanelProps) {
  const [activeStep, setActiveStep] = useState<PipelineStep>("preview");

  // Preview state
  const [preview, setPreview] = useState<EvidencePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [inspectedRecord, setInspectedRecord] = useState<PreviewRecordItem | null>(null);

  // Mapping state
  const [mappingInfo, setMappingInfo] = useState<FieldMappingResponse | null>(null);
  const [draftMapping, setDraftMapping] = useState<Record<string, string>>({});
  const [draftTimezone, setDraftTimezone] = useState<string>("");
  const [mappingLoading, setMappingLoading] = useState(false);
  const [mappingSaving, setMappingSaving] = useState(false);
  const [mappingError, setMappingError] = useState<string | null>(null);
  const [mappingSuccess, setMappingSuccess] = useState<string | null>(null);

  // Validation & import state
  const [validation, setValidation] = useState<ValidationSummaryResponse | null>(null);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportSummaryResponse | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);

  const loadPreviewAndMappings = useCallback(async () => {
    setPreviewLoading(true);
    setMappingLoading(true);
    setPreviewError(null);
    setMappingError(null);
    setPipelineError(null);
    setValidation(null);
    setImportResult(null);
    setInspectedRecord(null);
    setMappingSuccess(null);

    try {
      const [prevRes, mapRes] = await Promise.all([
        previewEvidence(evidence.id, 25, 0),
        getEvidenceMappings(evidence.id),
      ]);
      setPreview(prevRes);
      setMappingInfo(mapRes);
      setDraftMapping({ ...mapRes.mapping });
      setDraftTimezone(mapRes.source_timezone ?? "");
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

  function handleApplySuggestions() {
    if (!mappingInfo) return;
    const next: Record<string, string> = {};
    for (const [field, suggestion] of Object.entries(mappingInfo.suggestions)) {
      next[field] = suggestion.source_field;
    }
    setDraftMapping(next);
    setMappingSuccess(
      "Advisory suggestions applied to draft. Review and click Save & Confirm Mapping."
    );
    setMappingError(null);
  }

  function handleApplyReusable(sourceMapping: Record<string, string>, tz: string | null) {
    setDraftMapping({ ...sourceMapping });
    if (tz) setDraftTimezone(tz);
    setMappingSuccess(
      "Reused column mapping loaded into draft. Review and click Save & Confirm Mapping."
    );
    setMappingError(null);
  }

  async function handleSaveMapping(confirm: boolean) {
    setMappingSaving(true);
    setMappingError(null);
    setMappingSuccess(null);
    try {
      const updated = await saveEvidenceMappings(evidence.id, {
        mapping: draftMapping,
        source_timezone: draftTimezone.trim() || null,
        confirm,
      });
      setMappingInfo(updated);
      setDraftMapping({ ...updated.mapping });
      setDraftTimezone(updated.source_timezone ?? "");
      setMappingSuccess(
        confirm
          ? "Field mapping and timezone confirmed and saved."
          : "Draft mapping saved (unconfirmed)."
      );
      await onEvidenceUpdated();
    } catch (err) {
      setMappingError(extractApiError(err).message);
    } finally {
      setMappingSaving(false);
    }
  }

  async function handleValidate(useDraft: boolean) {
    setValidating(true);
    setPipelineError(null);
    setImportResult(null);
    try {
      const summary = await validateEvidence(
        evidence.id,
        useDraft
          ? {
              mapping: draftMapping,
              source_timezone: draftTimezone.trim() || null,
            }
          : undefined
      );
      setValidation(summary);
      setActiveStep("validate");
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
      title={`Evidence Processing Pipeline — ${evidence.original_filename}`}
      subtitle={`SHA-256: ${evidence.sha256_hash}`}
      headerAction={
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveStep("preview")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              activeStep === "preview"
                ? "bg-navy-900 text-white"
                : "border border-forensic-200 bg-white text-slate-700 hover:bg-forensic-50"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>1. Preview Records</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveStep("mapping")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              activeStep === "mapping"
                ? "bg-navy-900 text-white"
                : "border border-forensic-200 bg-white text-slate-700 hover:bg-forensic-50"
            }`}
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>2. Map Fields & Timezone</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveStep("validate")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              activeStep === "validate"
                ? "bg-navy-900 text-white"
                : "border border-forensic-200 bg-white text-slate-700 hover:bg-forensic-50"
            }`}
          >
            <DatabaseZap className="h-3.5 w-3.5" />
            <span>3. Validate & Import</span>
          </button>
        </div>
      }
    >
      {/* Step 1: Preview Records */}
      {activeStep === "preview" && (
        <div className="space-y-4">
          {previewLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>Reading preserved evidence bytes from disk…</span>
            </div>
          )}

          {previewError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {previewError}
            </div>
          )}

          {preview && (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3">
                  <div className="text-[11px] font-medium uppercase text-slate-500">
                    Total Records
                  </div>
                  <div className="mt-1 text-lg font-bold text-navy-950">
                    {preview.total_records}
                  </div>
                </div>
                <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3">
                  <div className="text-[11px] font-medium uppercase text-slate-500">
                    Structurally Valid
                  </div>
                  <div className="mt-1 text-lg font-bold text-emerald-700">
                    {preview.structurally_valid_records}
                  </div>
                </div>
                <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3">
                  <div className="text-[11px] font-medium uppercase text-slate-500">
                    Structural Issues
                  </div>
                  <div className="mt-1 text-lg font-bold text-amber-700">
                    {preview.structurally_invalid_records}
                  </div>
                </div>
                <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3">
                  <div className="text-[11px] font-medium uppercase text-slate-500">
                    Detected Keys
                  </div>
                  <div className="mt-1 text-lg font-bold text-navy-950">
                    {preview.detected_headers.length}
                  </div>
                </div>
              </div>

              {preview.invalid_records.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <div className="flex items-center gap-2 font-semibold">
                    <FileWarning className="h-4 w-4 text-amber-700" />
                    <span>
                      {preview.structurally_invalid_records} structurally invalid record(s)
                      preserved without silent discard
                    </span>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {preview.invalid_records.slice(0, 5).map((item) => (
                      <li key={item.record_index}>
                        Record #{item.record_index}: {item.parse_error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="overflow-x-auto rounded-md border border-forensic-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-forensic-200 bg-forensic-50 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">#</th>
                      {preview.detected_headers.slice(0, 6).map((header) => (
                        <th key={header} className="px-3 py-2 font-semibold">
                          {header}
                        </th>
                      ))}
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-forensic-100">
                    {preview.records.map((rec) => (
                      <tr
                        key={rec.record_index}
                        className={rec.is_structurally_valid ? "bg-white" : "bg-amber-50/40"}
                      >
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                          {rec.record_index}
                        </td>
                        {preview.detected_headers.slice(0, 6).map((header) => (
                          <td
                            key={header}
                            className="max-w-[180px] truncate px-3 py-2 text-slate-800"
                            title={String(rec.raw_record[header] ?? "")}
                          >
                            {rec.raw_record[header] !== undefined &&
                            rec.raw_record[header] !== null &&
                            String(rec.raw_record[header]) !== ""
                              ? String(rec.raw_record[header])
                              : "—"}
                          </td>
                        ))}
                        <td className="px-3 py-2">
                          <StatusPill
                            label={rec.is_structurally_valid ? "Valid" : "Invalid"}
                            tone={rec.is_structurally_valid ? "success" : "warning"}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              setInspectedRecord(
                                inspectedRecord?.record_index === rec.record_index ? null : rec
                              )
                            }
                            className="text-xs font-medium text-blue-700 hover:underline"
                          >
                            {inspectedRecord?.record_index === rec.record_index
                              ? "Hide JSON"
                              : "Raw JSON"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {inspectedRecord && (
                <div className="rounded-md border border-navy-200 bg-navy-950 p-4 text-xs text-slate-100">
                  <div className="mb-2 flex items-center justify-between text-[11px] text-slate-300">
                    <span>
                      Original Source Record #{inspectedRecord.record_index} (Untouched)
                    </span>
                    {inspectedRecord.parse_error && (
                      <span className="text-amber-300">{inspectedRecord.parse_error}</span>
                    )}
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed">
                    {JSON.stringify(inspectedRecord.raw_record, null, 2)}
                  </pre>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveStep("mapping")}
                  className="rounded-md bg-navy-900 px-4 py-2 text-xs font-medium text-white hover:bg-navy-800"
                >
                  Continue to Field Mapping &rarr;
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Step 2: Field Mapping & Timezone */}
      {activeStep === "mapping" && (
        <div className="space-y-5">
          {mappingLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>Loading detected headers and deterministic field suggestions…</span>
            </div>
          )}

          {mappingError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {mappingError}
            </div>
          )}

          {mappingSuccess && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              {mappingSuccess}
            </div>
          )}

          {mappingInfo && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-forensic-200 bg-forensic-50/70 p-3.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <StatusPill
                    label={
                      mappingInfo.is_confirmed
                        ? "Mapping Confirmed"
                        : "Unconfirmed — Review Required"
                    }
                    tone={mappingInfo.is_confirmed ? "success" : "warning"}
                  />
                  <span className="text-slate-600">
                    Suggestions are deterministic and advisory until confirmed by an investigator.
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleApplySuggestions}
                    className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Apply Auto-Suggestions</span>
                  </button>

                  {mappingInfo.reusable_mappings.map((hint) => (
                    <button
                      key={hint.source_evidence_id}
                      type="button"
                      onClick={() =>
                        handleApplyReusable(hint.mapping, hint.source_timezone)
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-forensic-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-forensic-50"
                    >
                      <CopyCheck className="h-3.5 w-3.5 text-navy-700" />
                      <span>Reuse from {hint.source_filename}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-md border border-forensic-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-forensic-200 bg-forensic-50 text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Canonical Field</th>
                      <th className="px-4 py-2.5 font-semibold">Mapped Source Column</th>
                      <th className="px-4 py-2.5 font-semibold">Auto-Detection Suggestion</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-forensic-100">
                    {TARGET_FIELD_DEFINITIONS.map((field) => {
                      const suggestion = mappingInfo.suggestions[field.key];
                      return (
                        <tr key={field.key} className="bg-white">
                          <td className="px-4 py-3 align-top">
                            <div className="font-medium text-navy-950">
                              {field.label}{" "}
                              {field.required && (
                                <span className="text-rose-600">*</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">{field.hint}</div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <select
                              value={draftMapping[field.key] ?? ""}
                              onChange={(e) =>
                                setDraftMapping((prev) => ({
                                  ...prev,
                                  [field.key]: e.target.value,
                                }))
                              }
                              className="w-full min-w-[200px] rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                            >
                              <option value="">
                                {field.required ? "— Select required column —" : "— Not mapped —"}
                              </option>
                              {mappingInfo.detected_headers.map((header) => (
                                <option key={header} value={header}>
                                  {header}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3 align-top">
                            {suggestion ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-[11px] font-semibold text-navy-900">
                                    {suggestion.source_field}
                                  </span>
                                  <StatusPill
                                    label={`${suggestion.confidence} (${Math.round(
                                      suggestion.score * 100
                                    )}%)`}
                                    tone={
                                      suggestion.confidence === "high" ? "info" : "neutral"
                                    }
                                  />
                                  <StatusPill label="Unverified" tone="warning" />
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  {suggestion.reason}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                No automatic match
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Explicit Source Timezone Selector */}
              <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-4">
                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-navy-700" />
                  <div className="flex-1 space-y-2">
                    <div>
                      <label className="block text-xs font-semibold text-navy-950">
                        Source Timezone for Naive Timestamps
                      </label>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        Timestamps with explicit UTC offsets (e.g.{" "}
                        <code className="font-mono">Z</code> or{" "}
                        <code className="font-mono">+05:30</code>) preserve their offset.
                        Naive timestamps never assume a timezone silently.
                      </p>
                    </div>
                    <select
                      value={draftTimezone}
                      onChange={(e) => setDraftTimezone(e.target.value)}
                      className="w-full max-w-sm rounded-md border border-forensic-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                    >
                      <option value="">
                        — No timezone selected (required if naive timestamps exist) —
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

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void handleValidate(true)}
                  disabled={validating}
                  className="inline-flex items-center gap-1.5 rounded-md border border-forensic-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-forensic-50 disabled:opacity-60"
                >
                  {validating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Dry-Run Validate Current Draft</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveMapping(true)}
                    disabled={mappingSaving}
                    className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-navy-800 disabled:opacity-60"
                  >
                    {mappingSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Save & Confirm Mapping</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Step 3: Validate & Import */}
      {activeStep === "validate" && (
        <div className="space-y-5">
          {pipelineError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {pipelineError}
            </div>
          )}

          {importResult && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                <span>{importResult.message}</span>
              </div>
              <p className="mt-1 text-emerald-800">
                Imported {importResult.valid_events_count} valid event(s) and preserved{" "}
                {importResult.quarantined_events_count} quarantined record(s) with untouched
                raw JSON payloads.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-forensic-200 bg-forensic-50/70 p-4">
            <div className="text-xs text-slate-700">
              Run deterministic timestamp validation before committing events into the case
              database.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleValidate(false)}
                disabled={validating}
                className="inline-flex items-center gap-1.5 rounded-md border border-forensic-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-forensic-50 disabled:opacity-60"
              >
                {validating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Validate Saved Mapping</span>
              </button>

              <button
                type="button"
                onClick={() => void handleImport()}
                disabled={
                  importing ||
                  !mappingInfo?.is_confirmed ||
                  Boolean(validation?.requires_timezone_selection)
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Import Validated & Quarantined Records</span>
              </button>
            </div>
          </div>

          {!mappingInfo?.is_confirmed && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Confirm your field mapping in Step 2 before importing events.
            </div>
          )}

          {validation && (
            <div className="space-y-4">
              {validation.requires_timezone_selection && (
                <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-semibold">Source Timezone Selection Required</p>
                    <p className="mt-0.5">
                      {validation.timezone_required_timestamps} record(s) contain naive
                      timestamps without a UTC offset. Return to Step 2 and select the
                      appropriate source timezone.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-forensic-200 bg-white p-3">
                  <div className="text-[11px] uppercase text-slate-500">Total Records</div>
                  <div className="mt-1 text-lg font-bold text-navy-950">
                    {validation.total_records}
                  </div>
                </div>
                <div className="rounded-md border border-forensic-200 bg-white p-3">
                  <div className="text-[11px] uppercase text-slate-500">Valid Events</div>
                  <div className="mt-1 text-lg font-bold text-emerald-700">
                    {validation.valid_records}
                  </div>
                </div>
                <div className="rounded-md border border-forensic-200 bg-white p-3">
                  <div className="text-[11px] uppercase text-slate-500">
                    Quarantined / Invalid
                  </div>
                  <div className="mt-1 text-lg font-bold text-rose-700">
                    {validation.invalid_records}
                  </div>
                </div>
                <div className="rounded-md border border-forensic-200 bg-white p-3">
                  <div className="text-[11px] uppercase text-slate-500">Source Timezone</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-navy-950">
                    {validation.source_timezone ?? "None selected"}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-5">
                <div className="rounded-md border border-forensic-100 bg-forensic-50/70 p-2.5 text-xs">
                  <span className="text-slate-500">Missing TS:</span>{" "}
                  <strong className="text-navy-950">{validation.missing_timestamps}</strong>
                </div>
                <div className="rounded-md border border-forensic-100 bg-forensic-50/70 p-2.5 text-xs">
                  <span className="text-slate-500">Invalid TS:</span>{" "}
                  <strong className="text-navy-950">{validation.invalid_timestamps}</strong>
                </div>
                <div className="rounded-md border border-forensic-100 bg-forensic-50/70 p-2.5 text-xs">
                  <span className="text-slate-500">Ambiguous DST:</span>{" "}
                  <strong className="text-navy-950">{validation.ambiguous_timestamps}</strong>
                </div>
                <div className="rounded-md border border-forensic-100 bg-forensic-50/70 p-2.5 text-xs">
                  <span className="text-slate-500">Nonexistent DST:</span>{" "}
                  <strong className="text-navy-950">{validation.nonexistent_timestamps}</strong>
                </div>
                <div className="rounded-md border border-forensic-100 bg-forensic-50/70 p-2.5 text-xs">
                  <span className="text-slate-500">TZ Required:</span>{" "}
                  <strong className="text-navy-950">
                    {validation.timezone_required_timestamps}
                  </strong>
                </div>
              </div>

              {validation.sample_normalized.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-navy-950">
                    Sample Normalized UTC Timestamps
                  </h3>
                  <div className="overflow-x-auto rounded-md border border-forensic-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-forensic-200 bg-forensic-50 text-[11px] uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Raw Timestamp (Preserved)</th>
                          <th className="px-3 py-2">Normalized UTC</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-forensic-100">
                        {validation.sample_normalized.slice(0, 8).map((item) => (
                          <tr key={item.record_index} className="bg-white">
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                              {item.record_index}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px]">
                              {item.raw_timestamp ?? "—"}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-emerald-800">
                              {formatUtcTimestamp(item.normalized_timestamp_utc)}
                            </td>
                            <td className="px-3 py-2">
                              <StatusPill label={item.timestamp_status} tone="success" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {validation.issues.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-rose-800">
                    Flagged & Quarantined Records ({validation.issues.length})
                  </h3>
                  <div className="overflow-x-auto rounded-md border border-rose-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-rose-200 bg-rose-50 text-[11px] uppercase text-rose-700">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Raw Timestamp</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Diagnostic Error</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rose-100">
                        {validation.issues.map((item) => (
                          <tr key={item.record_index} className="bg-white">
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                              {item.record_index}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px]">
                              {item.raw_timestamp ?? "—"}
                            </td>
                            <td className="px-3 py-2">
                              <StatusPill label={item.parse_status} tone="danger" />
                            </td>
                            <td className="px-3 py-2 text-slate-700">{item.error}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
