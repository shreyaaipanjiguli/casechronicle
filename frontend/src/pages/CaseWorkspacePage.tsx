import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  FileDown,
  FileSpreadsheet,
  FileUp,
  GitBranch,
  History,
  Loader2,
  Pencil,
  ShieldCheck,
} from "lucide-react";
import { Card } from "../components/Card";
import { CaseFormModal } from "../components/CaseFormModal";
import { CorrelationFindingsPanel } from "../components/CorrelationFindingsPanel";
import { EmptyState } from "../components/EmptyState";
import { EvidencePipelinePanel } from "../components/EvidencePipelinePanel";
import { InvalidRecordsPanel } from "../components/InvalidRecordsPanel";
import { StatusPill, type StatusTone } from "../components/StatusPill";
import { TimelinePanel } from "../components/TimelinePanel";
import { extractApiError } from "../services/apiClient";
import {
  getCase,
  listCaseAuditLogs,
  updateCase,
} from "../services/caseService";
import {
  listCaseEvidence,
  uploadEvidenceFiles,
} from "../services/evidenceService";
import {
  downloadCasePdfReport,
  getCaseInvalidRecords,
  getCaseTimeline,
  listCaseEntities,
  listCaseFindings,
} from "../services/timelineService";
import type {
  AuditLogEntry,
  CaseUpdatePayload,
  InvestigationCase,
} from "../types/case";
import type { EvidenceFile } from "../types/evidence";
import { formatBytes, formatUtcTimestamp } from "../utils/formatters";

const UPLOAD_STATUS_TONE: Record<string, StatusTone> = {
  preserved: "info",
  mapped: "info",
  imported: "success",
  imported_with_issues: "warning",
  invalid: "danger",
};

export function CaseWorkspacePage() {
  const { caseId } = useParams<{ caseId: string }>();

  const [caseDetail, setCaseDetail] = useState<InvestigationCase | null>(null);
  const [evidenceFiles, setEvidenceFiles] = useState<EvidenceFile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Edit case modal
  const [editOpen, setEditOpen] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // PDF Report export state
  const [exportingPdf, setExportingPdf] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  // Workspace view toggle & live tab counts
  const [activeTab, setActiveTab] = useState<
    "evidence" | "timeline" | "invalid" | "analysis" | "audit"
  >("evidence");
  const [timelineCount, setTimelineCount] = useState(0);
  const [invalidCount, setInvalidCount] = useState(0);
  const [entityCount, setEntityCount] = useState(0);
  const [findingCount, setFindingCount] = useState(0);

  const loadWorkspace = useCallback(async () => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    try {
      const [c, files, logs, timelineSummary, invalidSummary, entities, findings] =
        await Promise.all([
          getCase(caseId),
          listCaseEvidence(caseId),
          listCaseAuditLogs(caseId),
          getCaseTimeline(caseId, { page: 1, page_size: 1 }),
          getCaseInvalidRecords(caseId, { page: 1, page_size: 1 }),
          listCaseEntities(caseId),
          listCaseFindings(caseId),
        ]);
      setCaseDetail(c);
      setEvidenceFiles(files);
      setAuditLogs(logs);
      setTimelineCount(timelineSummary.total);
      setInvalidCount(invalidSummary.total);
      setEntityCount(entities.length);
      setFindingCount(findings.length);
      setSelectedEvidenceId((prev) =>
        prev && files.some((f) => f.id === prev) ? prev : files[0]?.id ?? null
      );
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  function handleFileSelection(e: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    setPendingFiles(selected);
    setUploadError(null);
    setUploadSuccess(null);
  }

  async function handleUpload() {
    if (!caseId || pendingFiles.length === 0) return;
    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);
    try {
      const res = await uploadEvidenceFiles(caseId, pendingFiles);
      setPendingFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setUploadSuccess(
        `Preserved ${res.uploaded_count} evidence file(s) with SHA-256 verification.`
      );
      await loadWorkspace();
      if (res.files[0]) {
        setSelectedEvidenceId(res.files[0].id);
      }
    } catch (err) {
      setUploadError(extractApiError(err).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleEditCase(id: string, payload: CaseUpdatePayload) {
    setEditSubmitting(true);
    setEditError(null);
    try {
      await updateCase(id, payload);
      setEditOpen(false);
      await loadWorkspace();
    } catch (err) {
      setEditError(extractApiError(err).message);
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleExportPdf() {
    if (!caseId) return;
    setExportingPdf(true);
    setReportNotice(null);
    setReportError(null);
    try {
      const result = await downloadCasePdfReport(caseId, 200);
      setReportNotice(
        `Generated and downloaded ${result.filename}${result.reportId ? ` (${result.reportId})` : ""}.`
      );
      await loadWorkspace();
    } catch (err) {
      setReportError(extractApiError(err).message);
    } finally {
      setExportingPdf(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center gap-2 text-xs text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
        <span>Loading investigation case workspace…</span>
      </div>
    );
  }

  if (error || !caseDetail) {
    return (
      <div className="space-y-4">
        <Link
          to="/cases"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Cases</span>
        </Link>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-5 text-xs text-rose-900">
          {error ?? "Case could not be loaded."}
        </div>
      </div>
    );
  }

  const selectedEvidence =
    evidenceFiles.find((item) => item.id === selectedEvidenceId) ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/cases"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-navy-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Cases Directory</span>
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <span className="rounded bg-navy-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
              {caseDetail.case_number}
            </span>
            <h1 className="text-xl font-bold tracking-tight text-navy-950">
              {caseDetail.title}
            </h1>
            <StatusPill
              label={caseDetail.status.replace("_", " ")}
              tone={caseDetail.status === "archived" ? "neutral" : "info"}
            />
          </div>
          {caseDetail.description && (
            <p className="mt-1.5 max-w-3xl text-xs text-slate-600">
              {caseDetail.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf}
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-60"
          >
            {exportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>{exportingPdf ? "Generating PDF…" : "Export PDF Report"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditError(null);
              setEditOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-forensic-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-forensic-50"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit Case</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("evidence")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium ${
              activeTab === "evidence"
                ? "bg-navy-900 text-white"
                : "border border-forensic-200 bg-white text-slate-700 hover:bg-forensic-50"
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Evidence ({evidenceFiles.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("timeline")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium ${
              activeTab === "timeline"
                ? "bg-navy-900 text-white"
                : "border border-forensic-200 bg-white text-slate-700 hover:bg-forensic-50"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Timeline ({timelineCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("invalid")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium ${
              activeTab === "invalid"
                ? "bg-navy-900 text-white"
                : "border border-forensic-200 bg-white text-slate-700 hover:bg-forensic-50"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Invalid Records ({invalidCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("analysis")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium ${
              activeTab === "analysis"
                ? "bg-navy-900 text-white"
                : "border border-forensic-200 bg-white text-slate-700 hover:bg-forensic-50"
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span>
              Correlations & Findings ({entityCount} / {findingCount})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("audit")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium ${
              activeTab === "audit"
                ? "bg-navy-900 text-white"
                : "border border-forensic-200 bg-white text-slate-700 hover:bg-forensic-50"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Audit Log ({auditLogs.length})</span>
          </button>
        </div>
      </div>

      {reportNotice && (
        <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <span>{reportNotice}</span>
          <button
            type="button"
            onClick={() => setReportNotice(null)}
            className="ml-4 font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {reportError && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {reportError}
        </div>
      )}

      {activeTab === "evidence" && (
        <div className="space-y-6">
          {/* Evidence Upload Card */}
          <Card
            title="Upload Evidence Artifacts"
            subtitle="CSV and JSON only · Max 10 MB per file · Up to 20 files per case · Original bytes preserved untouched"
            headerAction={
              <StatusPill
                label="SHA-256 Verified"
                tone="info"
                icon={<ShieldCheck className="h-3.5 w-3.5" />}
              />
            }
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".csv,.json,text/csv,application/json"
                  onChange={handleFileSelection}
                  className="block w-full max-w-md cursor-pointer rounded-md border border-forensic-200 bg-forensic-50 px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded file:border-0 file:bg-navy-900 file:px-3 file:py-1 file:text-xs file:font-medium file:text-white hover:file:bg-navy-800"
                />
                <button
                  type="button"
                  onClick={() => void handleUpload()}
                  disabled={uploading || pendingFiles.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {uploading
                      ? "Uploading & Hashing…"
                      : `Upload ${pendingFiles.length || ""} File(s)`}
                  </span>
                </button>
              </div>

              {pendingFiles.length > 0 && (
                <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3 text-xs text-slate-700">
                  <span className="font-medium">Selected for intake:</span>{" "}
                  {pendingFiles.map((f) => `${f.name} (${formatBytes(f.size)})`).join(", ")}
                </div>
              )}

              {uploadError && (
                <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  {uploadError}
                </div>
              )}

              {uploadSuccess && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  {uploadSuccess}
                </div>
              )}

              <p className="text-[11px] text-slate-500">
                Note: SHA-256 digests are calculated from exact uploaded bytes inside
                CaseChronicle; hashing confirms internal byte integrity and does not
                by itself establish external legal authenticity.
              </p>
            </div>
          </Card>

          {/* Preserved Evidence Table */}
          <Card
            title="Preserved Evidence Manifest"
            subtitle="Select an evidence file below to preview records, map fields, select timezone, and import events"
          >
            {evidenceFiles.length === 0 ? (
              <EmptyState
                icon={<FileSpreadsheet className="h-5 w-5" />}
                title="No evidence files uploaded yet"
                description="Upload one or more CSV or JSON digital record exports above to compute SHA-256 hashes and start the field mapping workflow."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-forensic-200 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 pr-4 font-semibold">Filename</th>
                      <th className="py-2.5 pr-4 font-semibold">Format / Size</th>
                      <th className="py-2.5 pr-4 font-semibold">SHA-256</th>
                      <th className="py-2.5 pr-4 font-semibold">Records</th>
                      <th className="py-2.5 pr-4 font-semibold">Status</th>
                      <th className="py-2.5 text-right font-semibold">Pipeline</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-forensic-100">
                    {evidenceFiles.map((file) => {
                      const isSelected = file.id === selectedEvidence?.id;
                      return (
                        <tr
                          key={file.id}
                          className={isSelected ? "bg-blue-50/50" : "hover:bg-forensic-50/50"}
                        >
                          <td className="py-3 pr-4 font-medium text-navy-950">
                            {file.original_filename}
                          </td>
                          <td className="py-3 pr-4 font-mono text-[11px] text-slate-600">
                            {file.file_format.toUpperCase()} · {formatBytes(file.file_size_bytes)}
                          </td>
                          <td
                            className="py-3 pr-4 font-mono text-[11px] text-slate-600"
                            title={file.sha256_hash}
                          >
                            {file.sha256_hash.slice(0, 14)}…
                          </td>
                          <td className="py-3 pr-4 text-[11px] text-slate-700">
                            {file.total_records} total
                            {(file.valid_records > 0 || file.invalid_records > 0) && (
                              <span className="ml-1 text-slate-500">
                                ({file.valid_records} valid / {file.invalid_records} flagged)
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4">
                            <StatusPill
                              label={file.upload_status.replace(/_/g, " ")}
                              tone={UPLOAD_STATUS_TONE[file.upload_status] ?? "neutral"}
                            />
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedEvidenceId(file.id)}
                              className={`rounded-md px-3 py-1.5 text-[11px] font-medium transition ${
                                isSelected
                                  ? "bg-navy-900 text-white"
                                  : "border border-forensic-200 bg-white text-navy-900 hover:bg-forensic-50"
                              }`}
                            >
                              {isSelected ? "Inspecting" : "Inspect & Map"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {selectedEvidence && (
            <EvidencePipelinePanel
              evidence={selectedEvidence}
              onEvidenceUpdated={loadWorkspace}
            />
          )}
        </div>
      )}

      {activeTab === "timeline" && <TimelinePanel caseId={caseDetail.id} />}

      {activeTab === "invalid" && <InvalidRecordsPanel caseId={caseDetail.id} />}

      {activeTab === "analysis" && (
        <CorrelationFindingsPanel
          caseId={caseDetail.id}
          onAnalysisCompleted={loadWorkspace}
        />
      )}

      {activeTab === "audit" && (
        <Card
          title="Case Audit Log"
          subtitle="Append-only record of case updates, evidence uploads, mapping confirmations, and imports"
        >
          {auditLogs.length === 0 ? (
            <EmptyState
              icon={<History className="h-5 w-5" />}
              title="No audit entries recorded"
              description="Operational actions performed in this case will appear chronologically here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-forensic-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 pr-4 font-semibold">Timestamp (UTC)</th>
                    <th className="py-2.5 pr-4 font-semibold">Action</th>
                    <th className="py-2.5 pr-4 font-semibold">Actor</th>
                    <th className="py-2.5 font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-forensic-100">
                  {auditLogs.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-500">
                        {formatUtcTimestamp(entry.created_at)}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusPill label={entry.action} tone="neutral" />
                      </td>
                      <td className="py-2.5 pr-4 text-slate-700">{entry.actor}</td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-600">
                        {entry.details_json ? JSON.stringify(entry.details_json) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <CaseFormModal
        open={editOpen}
        mode="edit"
        initialCase={caseDetail}
        submitting={editSubmitting}
        error={editError}
        onClose={() => setEditOpen(false)}
        onSubmitCreate={async () => {}}
        onSubmitEdit={handleEditCase}
      />
    </div>
  );
}
