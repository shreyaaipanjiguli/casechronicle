import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  FileUp,
  GitBranch,
  History,
  LayoutDashboard,
  Loader2,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  X,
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

type WorkspaceTab =
  | "overview"
  | "files"
  | "timeline"
  | "insights"
  | "attention"
  | "history"
  | "reports";

const VALID_TABS: WorkspaceTab[] = [
  "overview",
  "files",
  "timeline",
  "insights",
  "attention",
  "history",
  "reports",
];

const UPLOAD_STATUS_META: Record<
  string,
  { label: string; tone: StatusTone; helper: string }
> = {
  preserved: {
    label: "Ready to check",
    tone: "info",
    helper: "File saved safely. Next, preview records and match your columns.",
  },
  mapped: {
    label: "Columns matched",
    tone: "violet",
    helper: "Columns confirmed. Ready to check dates and add events to timeline.",
  },
  imported: {
    label: "Added to timeline",
    tone: "success",
    helper: "All records with usable dates have been added to your timeline.",
  },
  imported_with_issues: {
    label: "Added with date notes",
    tone: "warning",
    helper:
      "Usable records are in your timeline; a few records need attention separately.",
  },
  invalid: {
    label: "Needs file review",
    tone: "danger",
    helper: "This file could not be read cleanly. Check the file preview details.",
  },
};

const AUDIT_FRIENDLY_META: Record<
  string,
  { title: string; description: string; tone: StatusTone }
> = {
  case_created: {
    title: "Investigation created",
    description: "A new workspace was set up for this investigation.",
    tone: "info",
  },
  case_updated: {
    title: "Investigation details updated",
    description: "The name, description, or status was updated.",
    tone: "neutral",
  },
  case_archived: {
    title: "Investigation archived",
    description: "Moved to archived investigations while keeping all records safe.",
    tone: "neutral",
  },
  evidence_uploaded: {
    title: "File uploaded",
    description: "Original file saved untouched and digital fingerprint recorded.",
    tone: "info",
  },
  field_mapping_saved: {
    title: "Field mappings confirmed",
    description: "Column meanings and timezone settings were confirmed.",
    tone: "violet",
  },
  evidence_imported: {
    title: "Records imported",
    description: "Usable events were added to the timeline and issues separated.",
    tone: "success",
  },
  case_analyzed: {
    title: "Connections analyzed",
    description: "Checked timeline events for shared details and repeated activity.",
    tone: "violet",
  },
  finding_reviewed: {
    title: "Insight reviewed",
    description: "Review status or investigator note saved for an insight.",
    tone: "info",
  },
  report_pdf_generated: {
    title: "Report generated",
    description: "Created a downloadable PDF summary report for this investigation.",
    tone: "success",
  },
};

export function CaseWorkspacePage() {
  const { caseId } = useParams<{ caseId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTabParam = searchParams.get("tab") as WorkspaceTab | null;
  const initialTab: WorkspaceTab =
    initialTabParam && VALID_TABS.includes(initialTabParam)
      ? initialTabParam
      : "overview";
  const isDemoMode = searchParams.get("demo") === "1";

  const [caseDetail, setCaseDetail] = useState<InvestigationCase | null>(null);
  const [evidenceFiles, setEvidenceFiles] = useState<EvidenceFile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(
    null
  );
  const [pipelineInitialStep, setPipelineInitialStep] = useState<
    "preview" | "mapping" | "validate"
  >("preview");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pipelineRef = useRef<HTMLDivElement | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [expandedHashes, setExpandedHashes] = useState<Record<string, boolean>>(
    {}
  );

  // Edit case modal
  const [editOpen, setEditOpen] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // PDF Report export state
  const [exportingPdf, setExportingPdf] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  // Audit expandable technical JSON details
  const [expandedAudits, setExpandedAudits] = useState<Record<string, boolean>>(
    {}
  );

  // Dismissable demo banner
  const [showDemoBanner, setShowDemoBanner] = useState(isDemoMode);

  // Workspace tab & live counts
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>(initialTab);
  const [timelineCount, setTimelineCount] = useState(0);
  const [invalidCount, setInvalidCount] = useState(0);
  const [entityCount, setEntityCount] = useState(0);
  const [findingCount, setFindingCount] = useState(0);

  const setActiveTab = useCallback(
    (tab: WorkspaceTab) => {
      setActiveTabState(tab);
      const next = new URLSearchParams(searchParams);
      next.set("tab", tab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  useEffect(() => {
    const param = searchParams.get("tab") as WorkspaceTab | null;
    if (param && VALID_TABS.includes(param) && param !== activeTab) {
      setActiveTabState(param);
    }
  }, [searchParams, activeTab]);

  const loadWorkspace = useCallback(async () => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    try {
      const [
        c,
        files,
        logs,
        timelineSummary,
        invalidSummary,
        entities,
        findings,
      ] = await Promise.all([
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

  function addFilesToQueue(incoming: File[]) {
    if (incoming.length === 0) return;
    setPendingFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const unique = incoming.filter((f) => !seen.has(`${f.name}:${f.size}`));
      return [...prev, ...unique];
    });
    setUploadError(null);
    setUploadSuccess(null);
  }

  function handleFileSelection(e: ChangeEvent<HTMLInputElement>) {
    addFilesToQueue(Array.from(e.target.files ?? []));
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    addFilesToQueue(dropped);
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
        `Saved ${res.uploaded_count} file(s) safely! Select any file below to preview records and confirm your columns.`
      );
      await loadWorkspace();
      if (res.files[0]) {
        setSelectedEvidenceId(res.files[0].id);
        setPipelineInitialStep("preview");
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
        `Your report "${result.filename}" is ready and has been downloaded.`
      );
      await loadWorkspace();
    } catch (err) {
      setReportError(extractApiError(err).message);
    } finally {
      setExportingPdf(false);
    }
  }

  function openFileInPipeline(
    fileId: string,
    step: "preview" | "mapping" | "validate"
  ) {
    setSelectedEvidenceId(fileId);
    setPipelineInitialStep(step);
    setActiveTab("files");
    setTimeout(() => {
      pipelineRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  const progressSteps = useMemo(() => {
    const hasFiles = evidenceFiles.length > 0;
    const hasCheckedInfo =
      hasFiles && evidenceFiles.some((f) => f.upload_status !== "preserved");
    const hasTimeline = timelineCount > 0;
    const hasAnalysis = auditLogs.some((a) => a.action === "case_analyzed");
    const hasReport = auditLogs.some(
      (a) => a.action === "report_pdf_generated"
    );

    return [
      {
        number: 1,
        title: "Add your files",
        description: "Upload CSV or JSON digital activity files.",
        done: hasFiles,
      },
      {
        number: 2,
        title: "Check the information",
        description: "Confirm columns, timezone, and date formats.",
        done: hasCheckedInfo,
      },
      {
        number: 3,
        title: "Build your timeline",
        description: "Bring usable records into chronological order.",
        done: hasTimeline,
      },
      {
        number: 4,
        title: "Review connections",
        description: "Look for shared accounts, IPs, and repeated activity.",
        done: hasAnalysis,
      },
      {
        number: 5,
        title: "Generate your report",
        description: "Download an organized PDF summary.",
        done: hasReport,
      },
    ];
  }, [evidenceFiles, timelineCount, auditLogs]);

  const nextAction = useMemo(() => {
    if (evidenceFiles.length === 0) {
      return {
        badge: "Step 1 of 5",
        title: "Add your first digital record file",
        description:
          "Upload a CSV or JSON file with login logs, network activity, file access, or transactions to begin.",
        buttonLabel: "Upload Files",
        action: () => setActiveTab("files"),
      };
    }

    const unmapped = evidenceFiles.find((f) => f.upload_status === "preserved");
    if (unmapped) {
      return {
        badge: "Step 2 of 5",
        title: `Check columns in "${unmapped.original_filename}"`,
        description:
          "Preview the file, check which columns hold dates and activities, and choose the timezone.",
        buttonLabel: "Check & Map Columns",
        action: () => openFileInPipeline(unmapped.id, "mapping"),
      };
    }

    const readyToImport = evidenceFiles.find(
      (f) => f.upload_status === "mapped"
    );
    if (readyToImport || timelineCount === 0) {
      const target = readyToImport ?? evidenceFiles[0];
      return {
        badge: "Step 3 of 5",
        title: `Add "${target.original_filename}" to your timeline`,
        description:
          "Validate dates and import ready records so you can see everything in chronological order.",
        buttonLabel: "Check & Import Records",
        action: () => openFileInPipeline(target.id, "validate"),
      };
    }

    const analyzed = auditLogs.some((a) => a.action === "case_analyzed");
    if (!analyzed) {
      return {
        badge: "Step 4 of 5",
        title: "Discover shared details & insights",
        description:
          "Let CaseChronicle scan your timeline for shared accounts, IP addresses, devices, and repeated events.",
        buttonLabel: "Go to Connections & Insights",
        action: () => setActiveTab("insights"),
      };
    }

    const reported = auditLogs.some(
      (a) => a.action === "report_pdf_generated"
    );
    if (!reported) {
      return {
        badge: "Step 5 of 5",
        title: "Create your PDF investigation report",
        description:
          "Everything is organized! Download a clean PDF report containing your timeline, insights, and notes.",
        buttonLabel: "Go to Reports",
        action: () => setActiveTab("reports"),
      };
    }

    return {
      badge: "All steps complete",
      title: "Explore your timeline or export an updated report",
      description:
        "You can add more files at any time, inspect original records, or add review notes to findings.",
      buttonLabel: "Open Timeline",
      action: () => setActiveTab("timeline"),
    };
  }, [evidenceFiles, timelineCount, auditLogs, setActiveTab]);

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center gap-2.5 text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
        <span>Loading your investigation…</span>
      </div>
    );
  }

  if (error || !caseDetail) {
    return (
      <div className="space-y-4">
        <Link
          to="/cases"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to My Investigations</span>
        </Link>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
          {error ?? "This investigation could not be loaded."}
        </div>
      </div>
    );
  }

  const selectedEvidence =
    evidenceFiles.find((item) => item.id === selectedEvidenceId) ?? null;

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    count?: number;
    icon: JSX.Element;
  }> = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: "files",
      label: "Uploaded Files",
      count: evidenceFiles.length,
      icon: <FileSpreadsheet className="h-4 w-4" />,
    },
    {
      id: "timeline",
      label: "Timeline",
      count: timelineCount,
      icon: <Clock className="h-4 w-4" />,
    },
    {
      id: "insights",
      label: "Connections & Insights",
      count: findingCount,
      icon: <GitBranch className="h-4 w-4" />,
    },
    {
      id: "attention",
      label: "Records Needing Attention",
      count: invalidCount,
      icon: <AlertTriangle className="h-4 w-4" />,
    },
    {
      id: "history",
      label: "Activity History",
      count: auditLogs.length,
      icon: <History className="h-4 w-4" />,
    },
    {
      id: "reports",
      label: "Reports",
      icon: <FileText className="h-4 w-4" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Link
              to="/cases"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-blue-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>My Investigations</span>
            </Link>

            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {caseDetail.title}
              </h1>
              <StatusPill
                label={caseDetail.status === "archived" ? "Archived" : "Active"}
                tone={caseDetail.status === "archived" ? "neutral" : "info"}
              />
              {caseDetail.case_number && (
                <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  Ref: {caseDetail.case_number}
                </span>
              )}
            </div>

            {caseDetail.description && (
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
                {caseDetail.description}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Created {formatUtcTimestamp(caseDetail.created_at)}
              </span>
              <span>·</span>
              <span>{evidenceFiles.length} file(s) uploaded</span>
              <span>·</span>
              <span>{timelineCount} event(s) organized</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={exportingPdf}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
            >
              {exportingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" />
              )}
              <span>
                {exportingPdf ? "Creating PDF…" : "Download PDF Report"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditError(null);
                setEditOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit Details</span>
            </button>
          </div>
        </div>

        {/* Workspace Tab Bar */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-slate-100/80 text-slate-700 hover:bg-slate-200/70"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Demo onboarding banner */}
      {showDemoBanner && (
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-violet-200 bg-gradient-to-r from-violet-50 via-blue-50 to-teal-50 p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Sample files are loaded and ready to explore!
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
                We uploaded three sample digital record files (
                <span className="font-semibold">login_activity.csv</span>,{" "}
                <span className="font-semibold">network_activity.json</span>,
                and <span className="font-semibold">quality_test.csv</span>).
                Follow the steps below to preview each file, confirm its
                columns, import usable records into your timeline, and see
                shared connections!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDemoBanner(false)}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/70 hover:text-slate-800"
            aria-label="Dismiss demo guide"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {reportNotice && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>{reportNotice}</span>
          <button
            type="button"
            onClick={() => setReportNotice(null)}
            className="ml-4 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {reportError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {reportError}
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Next Recommended Action Banner */}
          <div className="rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 p-6 text-white shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-2xl">
                <span className="inline-flex items-center rounded-full bg-white/20 px-3 py-1 text-xs font-semibold text-white">
                  Recommended Next Step · {nextAction.badge}
                </span>
                <h2 className="mt-2.5 text-xl font-bold">{nextAction.title}</h2>
                <p className="mt-1.5 text-sm text-blue-100">
                  {nextAction.description}
                </p>
              </div>
              <button
                type="button"
                onClick={nextAction.action}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-indigo-700 shadow-sm transition hover:bg-blue-50"
              >
                <span>{nextAction.buttonLabel}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Real Live Summary Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setActiveTab("files")}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Uploaded Files
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <FileSpreadsheet className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {evidenceFiles.length}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {evidenceFiles.length === 0
                  ? "Add CSV or JSON files to begin"
                  : "Original copies safely preserved"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("timeline")}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Events Found
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                  <Clock className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {timelineCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {timelineCount === 0
                  ? "Appears after checking & importing files"
                  : "Organized in chronological order"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("attention")}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Records Needing Attention
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <AlertTriangle className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {invalidCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {invalidCount === 0
                  ? "No missing or unreadable dates found"
                  : "Kept safely for separate review"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("insights")}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Important Findings
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                  <GitBranch className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {findingCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {entityCount > 0
                  ? `${entityCount} shared detail group(s) detected`
                  : "Run Connections & Insights to inspect"}
              </p>
            </button>
          </div>

          {/* 5-Step Progress Workflow */}
          <Card
            title="Investigation Progress"
            subtitle="Follow these five simple steps from raw files to a clear report"
          >
            <div className="grid gap-3 md:grid-cols-5">
              {progressSteps.map((step) => (
                <div
                  key={step.number}
                  className={`rounded-2xl border p-4 transition ${
                    step.done
                      ? "border-emerald-200 bg-emerald-50/70"
                      : "border-slate-200 bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                        step.done
                          ? "bg-emerald-600 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200"
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        step.number
                      )}
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        step.done ? "text-emerald-700" : "text-slate-400"
                      }`}
                    >
                      {step.done ? "Done" : "To do"}
                    </span>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-slate-900">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 2: UPLOADED FILES */}
      {activeTab === "files" && (
        <div className="space-y-6">
          {/* Drag-and-Drop Upload Card */}
          <Card
            title="Add Your Digital Records"
            subtitle="Upload CSV or JSON files containing login activity, network activity, file access, transactions, or other digital records."
            headerAction={
              <StatusPill
                label="Originals Stay Untouched"
                tone="success"
                icon={<ShieldCheck className="h-3.5 w-3.5" />}
              />
            }
          >
            <div className="space-y-4">
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
                  dragActive
                    ? "border-blue-500 bg-blue-50/70"
                    : "border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/30"
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  Drag and drop your files here, or browse from your computer
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Supported formats: <span className="font-semibold">CSV</span>{" "}
                  and <span className="font-semibold">JSON</span> · Maximum size:{" "}
                  <span className="font-semibold">10 MB per file</span> · Up to{" "}
                  <span className="font-semibold">20 files</span> per
                  investigation
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <label className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50">
                    Choose Files
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".csv,.json,text/csv,application/json"
                      onChange={handleFileSelection}
                      className="sr-only"
                    />
                  </label>

                  {pendingFiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleUpload()}
                      disabled={uploading}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
                    >
                      {uploading ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <FileUp className="h-4 w-4" />
                      )}
                      <span>
                        {uploading
                          ? "Saving Files Safely…"
                          : `Upload ${pendingFiles.length} File(s)`}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {pendingFiles.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Selected files ready to upload:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingFiles([]);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      className="text-slate-500 hover:text-slate-800"
                    >
                      Clear all
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {pendingFiles.map((f, idx) => (
                      <span
                        key={`${f.name}-${idx}`}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-700"
                      >
                        <span className="font-medium">{f.name}</span>
                        <span className="text-slate-500">
                          ({formatBytes(f.size)})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingFiles((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          aria-label={`Remove ${f.name}`}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {uploadError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
                  {uploadError}
                </div>
              )}

              {uploadSuccess && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                  {uploadSuccess}
                </div>
              )}

              <p className="text-xs text-slate-500">
                Your original file is safely preserved. A digital fingerprint
                helps us check whether the stored file has changed.
              </p>
            </div>
          </Card>

          {/* Uploaded Files List */}
          <Card
            title="Your Uploaded Files"
            subtitle="Pick any file below to preview its contents, confirm column meanings, and import usable records"
          >
            {evidenceFiles.length === 0 ? (
              <EmptyState
                icon={<FileSpreadsheet className="h-6 w-6" />}
                title="No files uploaded yet"
                description="Upload one or more CSV or JSON files above. Once uploaded, you can preview the records and turn them into a timeline."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {evidenceFiles.map((file) => {
                  const isSelected = file.id === selectedEvidence?.id;
                  const statusMeta = UPLOAD_STATUS_META[file.upload_status] ?? {
                    label: file.upload_status.replace(/_/g, " "),
                    tone: "neutral" as StatusTone,
                    helper: "",
                  };
                  const hashOpen = Boolean(expandedHashes[file.id]);

                  return (
                    <div
                      key={file.id}
                      className={`rounded-2xl border p-4 transition ${
                        isSelected
                          ? "border-blue-400 bg-blue-50/40 shadow-sm"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-700">
                              {file.file_format}
                            </span>
                            <h3 className="truncate text-sm font-bold text-slate-900">
                              {file.original_filename}
                            </h3>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {formatBytes(file.file_size_bytes)} ·{" "}
                            <span className="font-medium text-slate-700">
                              {file.total_records} record(s)
                            </span>
                            {(file.valid_records > 0 ||
                              file.invalid_records > 0) && (
                              <span>
                                {" "}
                                ({file.valid_records} ready ·{" "}
                                {file.invalid_records} need attention)
                              </span>
                            )}
                          </p>
                        </div>

                        <StatusPill
                          label={statusMeta.label}
                          tone={statusMeta.tone}
                        />
                      </div>

                      {statusMeta.helper && (
                        <p className="mt-2.5 text-xs text-slate-600">
                          {statusMeta.helper}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHashes((prev) => ({
                              ...prev,
                              [file.id]: !prev[file.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Digital fingerprint</span>
                          {hashOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              openFileInPipeline(file.id, "preview")
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Preview</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              openFileInPipeline(
                                file.id,
                                file.upload_status === "mapped"
                                  ? "validate"
                                  : "mapping"
                              )
                            }
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                              isSelected
                                ? "bg-slate-900 text-white"
                                : "bg-blue-600 text-white hover:bg-blue-700"
                            }`}
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>
                              {file.upload_status === "preserved"
                                ? "Check & Map"
                                : "Open Steps"}
                            </span>
                          </button>
                        </div>
                      </div>

                      {hashOpen && (
                        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
                          <p className="font-medium text-slate-700">
                            Your original file is safely preserved. This
                            SHA-256 digital fingerprint helps verify whether the
                            stored copy has changed:
                          </p>
                          <p className="mt-1 break-all font-mono text-slate-800">
                            {file.sha256_hash}
                          </p>
                          <p className="mt-1 text-slate-500">
                            Uploaded {formatUtcTimestamp(file.uploaded_at)}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {selectedEvidence && (
            <div ref={pipelineRef}>
              <EvidencePipelinePanel
                evidence={selectedEvidence}
                initialStep={pipelineInitialStep}
                onEvidenceUpdated={loadWorkspace}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TIMELINE */}
      {activeTab === "timeline" && <TimelinePanel caseId={caseDetail.id} />}

      {/* TAB 4: CONNECTIONS & INSIGHTS */}
      {activeTab === "insights" && (
        <CorrelationFindingsPanel
          caseId={caseDetail.id}
          onAnalysisCompleted={loadWorkspace}
        />
      )}

      {/* TAB 5: RECORDS NEEDING ATTENTION */}
      {activeTab === "attention" && (
        <InvalidRecordsPanel caseId={caseDetail.id} />
      )}

      {/* TAB 6: ACTIVITY HISTORY */}
      {activeTab === "history" && (
        <Card
          title="Activity History"
          subtitle="A step-by-step log of everything done in this investigation"
        >
          {auditLogs.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title="No activity recorded yet"
              description="Uploads, column confirmations, timeline imports, insight reviews, and PDF exports will appear here."
            />
          ) : (
            <div className="space-y-3">
              {auditLogs.map((entry) => {
                const meta = AUDIT_FRIENDLY_META[entry.action] ?? {
                  title: entry.action.replace(/_/g, " "),
                  description: "Recorded workspace activity.",
                  tone: "neutral" as StatusTone,
                };
                const isOpen = Boolean(expandedAudits[entry.id]);

                return (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill label={meta.title} tone={meta.tone} />
                          <span className="text-xs text-slate-500">
                            {formatUtcTimestamp(entry.created_at)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-700">
                          {meta.description}
                        </p>
                      </div>

                      {entry.details_json && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAudits((prev) => ({
                              ...prev,
                              [entry.id]: !prev[entry.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          <span>
                            {isOpen ? "Hide details" : "Technical details"}
                          </span>
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>

                    {isOpen && entry.details_json && (
                      <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-50 p-3 font-mono text-xs text-slate-700">
                        {JSON.stringify(entry.details_json, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* TAB 7: REPORTS */}
      {activeTab === "reports" && (
        <Card
          title="Export Investigation Report (PDF)"
          subtitle="Create a clean, readable report containing everything you have organized and reviewed"
        >
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-slate-600">
                Your exported PDF organizes your actual investigation data into
                clear, beginner-friendly sections while retaining full source
                references and digital fingerprints for verification.
              </p>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {[
                  "1. Investigation summary",
                  "2. Uploaded files & fingerprints",
                  "3. Events organized",
                  "4. Chronological timeline",
                  "5. Shared details",
                  "6. Repeated activity",
                  "7. Records needing attention",
                  "8. Your review notes",
                  "9. Methodology & evidence integrity",
                  "10. Limitations & disclaimer",
                ].map((section) => (
                  <div
                    key={section}
                    className="flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{section}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 via-indigo-50 to-violet-50 p-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Ready to download
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Currently includes {evidenceFiles.length} uploaded file(s),{" "}
                  {timelineCount} timeline event(s), {findingCount} insight(s),
                  and {invalidCount} record(s) needing attention.
                </p>
              </div>

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  disabled={exportingPdf}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
                >
                  {exportingPdf ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileDown className="h-4 w-4" />
                  )}
                  <span>
                    {exportingPdf
                      ? "Generating PDF Report…"
                      : "Download Investigation Report (PDF)"}
                  </span>
                </button>
                <p className="text-center text-[11px] text-slate-500">
                  Reports are generated directly from your saved database
                  records.
                </p>
              </div>
            </div>
          </div>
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
