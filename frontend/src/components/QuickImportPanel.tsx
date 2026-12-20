import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileUp,
  HelpCircle,
  Loader2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { Card } from "./Card";
import { StatusPill } from "./StatusPill";
import { TimezonePicker } from "./TimezonePicker";
import { extractApiError } from "../services/apiClient";
import { uploadEvidenceFiles } from "../services/evidenceService";
import { runQuickImport } from "../services/quickImportService";
import type { EvidenceFile } from "../types/evidence";
import type {
  QuickImportAnswers,
  QuickImportFileResult,
  QuickImportQuestion,
  QuickImportResponse,
} from "../types/quickImport";
import { formatBytes } from "../utils/formatters";

interface QuickImportPanelProps {
  caseId: string;
  caseDefaultTimezone: string;
  existingFiles: EvidenceFile[];
  onCompleted: () => Promise<void>;
  onCustomizeFile: (evidenceId: string) => void;
  onNavigateTab: (tab: "timeline" | "attention") => void;
}

export function QuickImportPanel({
  caseId,
  caseDefaultTimezone,
  existingFiles,
  onCompleted,
  onCustomizeFile,
  onNavigateTab,
}: QuickImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [phase, setPhase] = useState<
    "idle" | "uploading" | "analyzing" | "done"
  >("idle");
  const [error, setError] = useState<string | null>(null);

  const [result, setResult] = useState<QuickImportResponse | null>(null);
  const [activeFileIds, setActiveFileIds] = useState<string[]>([]);
  const [answersMap, setAnswersMap] = useState<
    Record<string, QuickImportAnswers>
  >({});

  // Single-question state (asks one question at a time cleanly)
  const [questionDraftValue, setQuestionDraftValue] = useState<string>("");

  function queueFiles(incoming: File[]) {
    if (incoming.length === 0) return;
    setPendingFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const next = incoming.filter((f) => !seen.has(`${f.name}:${f.size}`));
      return [...prev, ...next];
    });
    setError(null);
  }

  function handleSelect(e: ChangeEvent<HTMLInputElement>) {
    queueFiles(Array.from(e.target.files ?? []));
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    queueFiles(Array.from(e.dataTransfer.files ?? []));
  }

  function syncFirstQuestionDefault(res: QuickImportResponse) {
    const firstPending = res.files.find(
      (f) => f.status === "needs_input" && f.questions.length > 0
    );
    if (firstPending) {
      const q = firstPending.questions[0];
      setQuestionDraftValue(
        q.recommended_value ?? q.options[0] ?? caseDefaultTimezone ?? "UTC"
      );
    } else {
      setQuestionDraftValue("");
    }
  }

  async function executeQuickImport(
    ids: string[],
    nextAnswers: Record<string, QuickImportAnswers>
  ) {
    setPhase("analyzing");
    setError(null);
    try {
      const quickRes = await runQuickImport(caseId, {
        evidence_ids: ids,
        answers: nextAnswers,
        default_timezone: null,
        auto_accept_high_confidence: true,
      });
      setResult(quickRes);
      syncFirstQuestionDefault(quickRes);
      setPhase(quickRes.status === "done" ? "done" : "idle");
      await onCompleted();
    } catch (err) {
      setError(extractApiError(err).message);
      setPhase("idle");
    }
  }

  async function handleStartQuickImport() {
    if (pendingFiles.length === 0) return;
    setPhase("uploading");
    setError(null);
    setResult(null);
    setAnswersMap({});
    try {
      const uploadRes = await uploadEvidenceFiles(caseId, pendingFiles);
      setPendingFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      const uploadedIds = uploadRes.files.map((f) => f.id);
      setActiveFileIds(uploadedIds);
      await executeQuickImport(uploadedIds, {});
    } catch (err) {
      setError(extractApiError(err).message);
      setPhase("idle");
    }
  }

  async function handleQuickImportExistingUnimported() {
    const readyIds = existingFiles
      .filter((f) => f.upload_status === "preserved" || f.upload_status === "mapped")
      .map((f) => f.id);
    if (readyIds.length === 0) return;
    setActiveFileIds(readyIds);
    setAnswersMap({});
    await executeQuickImport(readyIds, {});
  }

  async function handleAnswerQuestion(
    fileRes: QuickImportFileResult,
    question: QuickImportQuestion
  ) {
    const chosen = questionDraftValue.trim();
    if (!chosen) return;
    const prev = answersMap[fileRes.evidence_id] ?? {};
    const updatedForFile: QuickImportAnswers = { ...prev };
    if (question.question_type === "select_timestamp_column") {
      updatedForFile.timestamp_column = chosen;
    } else if (question.question_type === "select_timezone") {
      updatedForFile.source_timezone = chosen;
    } else if (question.question_type === "confirm_timestamp_unit") {
      updatedForFile.timestamp_format = chosen as
        | "iso_or_text"
        | "unix_seconds"
        | "unix_milliseconds";
    }

    const nextMap = {
      ...answersMap,
      [fileRes.evidence_id]: updatedForFile,
    };
    setAnswersMap(nextMap);
    const ids =
      activeFileIds.length > 0
        ? activeFileIds
        : result?.files.map((f) => f.evidence_id) ?? [fileRes.evidence_id];
    await executeQuickImport(ids, nextMap);
  }

  const pendingFileWithQuestion = result?.files.find(
    (f) => f.status === "needs_input" && f.questions.length > 0
  );
  const currentQuestion = pendingFileWithQuestion?.questions[0] ?? null;

  const totalChecked =
    result?.files.reduce((sum, f) => sum + f.total_records, 0) ?? 0;
  const totalUsable =
    result?.files.reduce((sum, f) => sum + f.usable_records, 0) ?? 0;
  const totalAttention =
    result?.files.reduce((sum, f) => sum + f.attention_records, 0) ?? 0;

  const unimportedCount = existingFiles.filter(
    (f) => f.upload_status === "preserved" || f.upload_status === "mapped"
  ).length;

  return (
    <Card
      title="Quick Import — Add Your Digital Records"
      subtitle="Drop your CSV or JSON files here. CaseChronicle reads columns automatically and asks only the questions genuinely needed."
      headerAction={
        <StatusPill
          label="Originals Stay Untouched"
          tone="success"
          icon={<ShieldCheck className="h-3.5 w-3.5" />}
        />
      }
    >
      <div className="space-y-5">
        {/* Large friendly drag-and-drop zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragActive(false);
          }}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
            dragActive
              ? "border-blue-500 bg-blue-50/80"
              : "border-slate-300 bg-gradient-to-br from-slate-50/80 via-blue-50/30 to-indigo-50/30 hover:border-blue-400"
          }`}
        >
          <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 p-3 text-white shadow-sm">
            <UploadCloud className="h-6 w-6" />
          </div>
          <p className="mt-3 text-base font-bold text-slate-900">
            Drop your digital record files here, or choose files from your computer
          </p>
          <p className="mt-1 max-w-xl text-xs text-slate-600">
            Supports <span className="font-semibold">CSV</span> (comma or semicolon),{" "}
            <span className="font-semibold">TSV</span>,{" "}
            <span className="font-semibold">JSON</span>, and{" "}
            <span className="font-semibold">JSON Lines (.jsonl)</span> (max 10 MB per file, up to 20 files).
            We keep your original bytes safe and explain every step in plain language.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <label className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50">
              Choose Files
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".csv,.tsv,.json,.jsonl,text/csv,text/tab-separated-values,application/json"
                onChange={handleSelect}
                className="sr-only"
              />
            </label>

            {pendingFiles.length > 0 && (
              <button
                type="button"
                onClick={() => void handleStartQuickImport()}
                disabled={phase === "uploading" || phase === "analyzing"}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
              >
                {phase === "uploading" || phase === "analyzing" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {phase === "uploading"
                    ? "Saving original files safely…"
                    : phase === "analyzing"
                      ? "Reading columns & checking dates…"
                      : `Quick Import ${pendingFiles.length} File(s)`}
                </span>
              </button>
            )}

            {pendingFiles.length === 0 && unimportedCount > 0 && (
              <button
                type="button"
                onClick={() => void handleQuickImportExistingUnimported()}
                disabled={phase === "analyzing"}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 transition hover:bg-indigo-100 disabled:opacity-60"
              >
                {phase === "analyzing" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileUp className="h-4 w-4" />
                )}
                <span>Quick Import {unimportedCount} waiting file(s)</span>
              </button>
            )}
          </div>
        </div>

        {/* Selected Queue */}
        {pendingFiles.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Ready to save and check ({pendingFiles.length} file(s)):</span>
              <button
                type="button"
                onClick={() => {
                  setPendingFiles([]);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="text-slate-500 hover:text-slate-800"
              >
                Clear
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {pendingFiles.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-blue-600" />
                  <span className="font-medium">{file.name}</span>
                  <span className="text-slate-500">({formatBytes(file.size)})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-slate-400 hover:text-rose-600"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Active progress status */}
        {(phase === "uploading" || phase === "analyzing") && (
          <div className="flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>
              {phase === "uploading"
                ? "Saving untouched copies and creating file fingerprints…"
                : "Reading column names, validating dates, and organizing your timeline…"}
            </span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            {error}
          </div>
        )}

        {/* One Question At A Time Card */}
        {pendingFileWithQuestion && currentQuestion && (
          <div className="rounded-2xl border border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/50 p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                <HelpCircle className="h-5 w-5" />
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    Quick Question · {pendingFileWithQuestion.filename}
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900">
                    {currentQuestion.prompt}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {currentQuestion.explanation}
                  </p>
                </div>

                {currentQuestion.question_type === "select_timezone" ? (
                  <div className="max-w-md">
                    <TimezonePicker
                      value={questionDraftValue}
                      onChange={setQuestionDraftValue}
                      suggestedValue={
                        currentQuestion.recommended_value ?? caseDefaultTimezone
                      }
                      availableTimezones={currentQuestion.options}
                    />
                  </div>
                ) : currentQuestion.question_type === "confirm_timestamp_unit" ? (
                  <div className="grid max-w-lg gap-2 sm:grid-cols-3">
                    {[
                      {
                        value: "unix_seconds",
                        title: "Unix Seconds (10 digits)",
                        desc: "Seconds since Jan 1, 1970",
                      },
                      {
                        value: "unix_milliseconds",
                        title: "Unix Milliseconds (13 digits)",
                        desc: "Milliseconds since Jan 1, 1970",
                      },
                      {
                        value: "iso_or_text",
                        title: "Normal Date Text",
                        desc: "Not a Unix epoch number",
                      },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setQuestionDraftValue(opt.value)}
                        className={`rounded-xl border p-3 text-left transition ${
                          questionDraftValue === opt.value
                            ? "border-amber-500 bg-white ring-2 ring-amber-200"
                            : "border-slate-200 bg-white/70 hover:bg-white"
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900">
                          {opt.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {opt.desc}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <select
                    value={questionDraftValue}
                    onChange={(e) => setQuestionDraftValue(e.target.value)}
                    className="w-full max-w-md rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-amber-500 focus:outline-none"
                  >
                    {currentQuestion.options.map((col) => {
                      const ex = currentQuestion.sample_values[col]?.[0];
                      return (
                        <option key={col} value={col}>
                          {col}
                          {ex ? ` (e.g. ${ex})` : ""}
                        </option>
                      );
                    })}
                  </select>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      void handleAnswerQuestion(
                        pendingFileWithQuestion,
                        currentQuestion
                      )
                    }
                    disabled={phase === "analyzing" || !questionDraftValue}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                  >
                    <span>Confirm &amp; Continue</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onCustomizeFile(pendingFileWithQuestion.evidence_id)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Customize All Columns</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Clear Completion Card & Per-file Assumptions */}
        {result && result.status === "done" && (
          <div className="space-y-4 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-teal-50/70 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {totalChecked} record{totalChecked === 1 ? "" : "s"} checked.
                  </h3>
                  <p className="mt-0.5 text-sm font-semibold text-emerald-800">
                    {totalUsable} event{totalUsable === 1 ? "" : "s"} ready for your timeline.
                    {totalAttention > 0 && (
                      <span className="ml-1.5 text-amber-800">
                        {totalAttention} record{totalAttention === 1 ? "" : "s"} need a look.
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {totalAttention > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab("attention")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Review records ({totalAttention})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigateTab("timeline")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Open Timeline</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {result.files.map((fileRes) => (
                <div
                  key={fileRes.evidence_id}
                  className="rounded-xl border border-emerald-200/80 bg-white p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-slate-900">
                      {fileRes.filename}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCustomizeFile(fileRes.evidence_id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      <span>Customize</span>
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {fileRes.total_records} checked · {fileRes.usable_records} in timeline ·{" "}
                    {fileRes.attention_records} needing attention
                  </p>
                  {fileRes.assumptions.length > 0 && (
                    <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                      {fileRes.assumptions.slice(0, 4).map((note, idx) => (
                        <li key={idx}>• {note}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
