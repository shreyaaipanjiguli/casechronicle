import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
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
  GitBranch,
  History,
  LayoutDashboard,
  Loader2,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { ActivityHeatmap } from "../components/ActivityHeatmap";
import { Card } from "../components/Card";
import { CaseFormModal } from "../components/CaseFormModal";
import { CorrelationFindingsPanel } from "../components/CorrelationFindingsPanel";
import { EmptyState } from "../components/EmptyState";
import { EvidencePipelinePanel } from "../components/EvidencePipelinePanel";
import { InvalidRecordsPanel } from "../components/InvalidRecordsPanel";
import { KeyEventsPanel } from "../components/KeyEventsPanel";
import { QuickImportPanel } from "../components/QuickImportPanel";
import { RawEventInspectorModal } from "../components/RawEventInspectorModal";
import { StatusPill, type StatusTone } from "../components/StatusPill";
import { StoryView } from "../components/StoryView";
import { SwimlaneTimeline } from "../components/SwimlaneTimeline";
import { TimelinePanel } from "../components/TimelinePanel";
import { WhatAmILookingAt } from "../components/WhatAmILookingAt";
import { useExpertMode } from "../hooks/useExpertMode";
import { extractApiError } from "../services/apiClient";
import { toFriendlyError } from "../utils/friendlyErrors";
import {
  getCaseStory,
  getTimelineOverview,
} from "../services/visualsService";
import type {
  CaseStoryResponse,
  GroupByMode,
  TimelineOverviewResponse,
} from "../types/visuals";
import {
  getCase,
  listCaseAuditLogs,
  updateCase,
} from "../services/caseService";
import { listCaseEvidence } from "../services/evidenceService";
import {
  downloadCasePdfReport,
  getCaseInvalidRecords,
  getCaseTimeline,
  listCaseEntities,
  listCaseFindings,
} from "../services/timelineService";
import {
  deleteBookmark,
  listBookmarks,
  upsertBookmark,
  verifyCaseEvidence,
  type BookmarkItem,
  type EvidenceVerifyResponse,
} from "../services/toolsService";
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
  | "key_events"
  | "history"
  | "reports";

const VALID_TABS: WorkspaceTab[] = [
  "overview",
  "files",
  "timeline",
  "insights",
  "attention",
  "key_events",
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
  quick_import_completed: {
    title: "Quick Import finished",
    description: "Automatic column detection, date validation, and recorded assumptions completed.",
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
  const { isExpert } = useExpertMode();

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

  const pipelineRef = useRef<HTMLDivElement | null>(null);
  const [expandedHashes, setExpandedHashes] = useState<Record<string, boolean>>(
    {}
  );

  // Edit case modal
  const [editOpen, setEditOpen] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // PDF Report export state
  const [exportingPdf, setExportingPdf] = useState(false);
  const [reportMode, setReportMode] = useState<"full" | "short">("full");
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  // Evidence Integrity Bulk Verify & Bookmarks
  const [verifyingFiles, setVerifyingFiles] = useState(false);
  const [verifyResult, setVerifyResult] =
    useState<EvidenceVerifyResponse | null>(null);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);

  // Audit expandable technical JSON details
  const [expandedAudits, setExpandedAudits] = useState<Record<string, boolean>>(
    {}
  );

  // Dismissable demo banner
  const [showDemoBanner, setShowDemoBanner] = useState(isDemoMode);

  // Workspace tab & live counts + Visual Overview state
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>(initialTab);
  const [timelineCount, setTimelineCount] = useState(0);
  const [invalidCount, setInvalidCount] = useState(0);
  const [entityCount, setEntityCount] = useState(0);
  const [findingCount, setFindingCount] = useState(0);
  const [swimlaneGroupBy, setSwimlaneGroupBy] = useState<GroupByMode>("user");
  const [overviewData, setOverviewData] =
    useState<TimelineOverviewResponse | null>(null);
  const [storyData, setStoryData] = useState<CaseStoryResponse | null>(null);
  const [inspectingEventId, setInspectingEventId] = useState<string | null>(
    null
  );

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
        tlOverview,
        storyRes,
        bookmarkList,
      ] = await Promise.all([
        getCase(caseId),
        listCaseEvidence(caseId),
        listCaseAuditLogs(caseId),
        getCaseTimeline(caseId, { page: 1, page_size: 1 }),
        getCaseInvalidRecords(caseId, { page: 1, page_size: 1 }),
        listCaseEntities(caseId),
        listCaseFindings(caseId),
        getTimelineOverview(caseId, swimlaneGroupBy),
        getCaseStory(caseId),
        listBookmarks(caseId),
      ]);
      setCaseDetail(c);
      setEvidenceFiles(files);
      setAuditLogs(logs);
      setTimelineCount(timelineSummary.total);
      setInvalidCount(invalidSummary.total);
      setEntityCount(entities.length);
      setFindingCount(findings.length);
      setOverviewData(tlOverview);
      setStoryData(storyRes);
      setBookmarks(bookmarkList);
      setSelectedEvidenceId((prev) =>
        prev && files.some((f) => f.id === prev) ? prev : files[0]?.id ?? null
      );
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [caseId, swimlaneGroupBy]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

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

  async function handleExportPdf(modeOverride?: "full" | "short") {
    if (!caseId) return;
    const chosenMode = modeOverride ?? reportMode;
    setExportingPdf(true);
    setReportNotice(null);
    setReportError(null);
    try {
      const result = await downloadCasePdfReport(caseId, 200, chosenMode);
      setReportNotice(
        `Your report "${result.filename}" (${chosenMode}) is ready and has been downloaded.`
      );
      await loadWorkspace();
    } catch (err) {
      setReportError(extractApiError(err).message);
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleVerifyAllFiles() {
    if (!caseId) return;
    setVerifyingFiles(true);
    setError(null);
    try {
      const res = await verifyCaseEvidence(caseId);
      setVerifyResult(res);
      await loadWorkspace();
    } catch (err) {
      setReportError(extractApiError(err).message);
    } finally {
      setVerifyingFiles(false);
    }
  }

  async function handleToggleSwimlaneBookmark(eventId: string) {
    if (!caseId) return;
    const exists = bookmarks.some((b) => b.event_id === eventId);
    if (exists) {
      await deleteBookmark(caseId, eventId);
    } else {
      await upsertBookmark(caseId, eventId);
    }
    await loadWorkspace();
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
    const friendly = toFriendlyError(error ?? "Investigation could not be loaded.");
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
          <div className="font-bold">{friendly.headline}</div>
          <p className="mt-1 text-xs text-rose-800">{friendly.explanation}</p>
          <p className="mt-2 text-xs font-medium text-rose-700">
            How to fix: {friendly.suggestedFix}
          </p>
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
      label: isExpert ? "Connections & Insights" : "Insights",
      count: findingCount,
      icon: <GitBranch className="h-4 w-4" />,
    },
    {
      id: "attention",
      label: isExpert ? "Records Needing Attention" : "Records to Double-check",
      count: invalidCount,
      icon: <AlertTriangle className="h-4 w-4" />,
    },
    {
      id: "key_events",
      label: "Key Events",
      count: bookmarks.length,
      icon: <Star className="h-4 w-4" />,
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

  const hasFiles = evidenceFiles.length > 0;
  const hasTimeline = timelineCount > 0;
  const hasExplored = hasTimeline && auditLogs.some((a) => a.action === "case_analyzed");
  const hasReviewed = auditLogs.some((a) => a.action === "finding_reviewed");
  const hasExported = auditLogs.some((a) => a.action === "report_pdf_generated");

  const persistentWorkflow = [
    {
      key: "upload",
      label: "Upload",
      done: hasFiles,
      tab: "files" as WorkspaceTab,
    },
    {
      key: "timeline",
      label: "Build timeline",
      done: hasTimeline,
      tab: hasFiles ? ("files" as WorkspaceTab) : ("files" as WorkspaceTab),
    },
    {
      key: "explore",
      label: "Explore",
      done: hasExplored,
      tab: hasTimeline ? ("insights" as WorkspaceTab) : ("timeline" as WorkspaceTab),
    },
    {
      key: "review",
      label: "Review",
      done: hasReviewed,
      tab: "insights" as WorkspaceTab,
    },
    {
      key: "export",
      label: "Export",
      done: hasExported,
      tab: "reports" as WorkspaceTab,
    },
  ];
  const currentWorkflowIndex = persistentWorkflow.findIndex((w) => !w.done);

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
        <div
          role="tablist"
          aria-label="Investigation sections"
          className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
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

        {/* Persistent Guided Progress Banner */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {persistentWorkflow.map((item, idx) => {
              const isCurrent =
                currentWorkflowIndex === -1
                  ? idx === persistentWorkflow.length - 1
                  : idx === currentWorkflowIndex;
              return (
                <div key={item.key} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab(item.tab)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
                      item.done
                        ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : isCurrent
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-white text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {item.done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-current/15 text-[10px]">
                        {idx + 1}
                      </span>
                    )}
                    <span>{item.label}</span>
                  </button>
                  {idx < persistentWorkflow.length - 1 && (
                    <ArrowRight className="h-3 w-3 text-slate-300" />
                  )}
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={nextAction.action}
            className="text-xs font-semibold text-indigo-700 hover:underline"
          >
            Next: {nextAction.buttonLabel} →
          </button>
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
                We uploaded {evidenceFiles.length} sample digital record file
                {evidenceFiles.length === 1 ? "" : "s"}
                {evidenceFiles.length > 0
                  ? ` (${evidenceFiles.map((f) => f.original_filename).join(", ")})`
                  : ""}
                . Explore the Overview, Timeline, Connections &amp; Insights,
                Key Events, and Reports tabs using real database records.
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
          <WhatAmILookingAt
            summary="Your investigation overview summarizes how many files, timeline events, shared connections, and date issues have been processed so far—and highlights your best next step."
            bullets={[
              "Counts come directly from your saved database records, never estimates.",
              "Click any summary card to jump straight to that part of the workspace.",
            ]}
          />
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
                  className={`min-w-0 rounded-2xl border p-4 transition ${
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

          {/* Visual Story, Swimlane, & Activity Heatmap */}
          <StoryView
            story={storyData}
            onInspectEvent={(evId) => setInspectingEventId(evId)}
          />

          <SwimlaneTimeline
            overview={overviewData}
            groupBy={swimlaneGroupBy}
            bookmarkedEventIds={new Set(bookmarks.map((b) => b.event_id))}
            onChangeGroupBy={(next) => setSwimlaneGroupBy(next)}
            onInspectEvent={(evId) => setInspectingEventId(evId)}
            onToggleBookmark={(evId) => void handleToggleSwimlaneBookmark(evId)}
            onOpenFiles={() => setActiveTab("files")}
          />

          <ActivityHeatmap cells={overviewData?.heatmap ?? []} />
        </div>
      )}

      {/* TAB 2: UPLOADED FILES */}
      {activeTab === "files" && (
        <div className="space-y-6">
          <WhatAmILookingAt
            summary="Add CSV or JSON digital record files here. Quick Import automatically detects columns and asks only the questions genuinely needed before building your timeline."
            bullets={[
              "Your original uploaded bytes are preserved untouched with a SHA-256 file fingerprint.",
              isExpert
                ? "Expert Mode: Click 'Open Steps' or 'Customize' on any file for manual field mapping, timezone overrides, and raw diagnostic validation."
                : "Need full control over column matching? Click 'Customize' on any file.",
            ]}
          />
          <QuickImportPanel
            caseId={caseDetail.id}
            caseDefaultTimezone={caseDetail.default_timezone}
            existingFiles={evidenceFiles}
            onCompleted={loadWorkspace}
            onCustomizeFile={(evidenceId) =>
              openFileInPipeline(evidenceId, "mapping")
            }
            onNavigateTab={(tab) => setActiveTab(tab)}
          />

          {/* Uploaded Files List + Verify Integrity */}
          <Card
            title="Your Uploaded Files"
            subtitle="Pick any file below to preview its contents, customize column meanings, or check file fingerprints"
            headerAction={
              evidenceFiles.length > 0 ? (
                <button
                  type="button"
                  disabled={verifyingFiles}
                  onClick={() => void handleVerifyAllFiles()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                >
                  {verifyingFiles ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {verifyingFiles ? "Checking fingerprints…" : "Verify all files"}
                  </span>
                </button>
              ) : undefined
            }
          >
            {verifyResult && (
              <div
                className={`mb-4 rounded-2xl border p-4 text-xs ${
                  verifyResult.all_ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-rose-300 bg-rose-50 text-rose-900"
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {verifyResult.all_ok ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-rose-600" />
                  )}
                  <span>
                    {verifyResult.all_ok
                      ? `All ${verifyResult.ok_count} file(s) verified OK — stored copies match original upload fingerprints.`
                      : `Integrity warning: ${verifyResult.mismatch_count} file(s) changed and ${verifyResult.missing_count} missing on disk!`}
                  </span>
                </div>
                <div className="mt-2 space-y-1">
                  {verifyResult.files.map((vf) => (
                    <div key={vf.evidence_id} className="flex flex-wrap items-center gap-2">
                      <StatusPill
                        label={vf.status}
                        tone={vf.status === "OK" ? "success" : "danger"}
                      />
                      <span className="font-semibold">{vf.original_filename}:</span>
                      <span>{vf.detail}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
                      className={`min-w-0 rounded-2xl border p-4 transition ${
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

                      {Boolean(file.clock_offset_seconds) && (
                        <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-900">
                          This system&apos;s clock ran{" "}
                          {Math.abs((file.clock_offset_seconds ?? 0) / 60).toFixed(1)}{" "}
                          minute(s){" "}
                          {(file.clock_offset_seconds ?? 0) < 0 ? "fast" : "slow"}. The
                          displayed time has been corrected.
                        </div>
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
      {activeTab === "timeline" && (
        <div className="space-y-4">
          <WhatAmILookingAt
            summary="Every event with a usable timestamp appears here in chronological UTC order—making it easy to trace what happened before and after key actions."
            bullets={[
              "Use the activity pills or search bar to focus on logins, network activity, downloads, or transactions.",
              "Click 'Original Record' on any event card to view the untouched row from the source file.",
            ]}
          />
          <TimelinePanel
            caseId={caseDetail.id}
            onBookmarksChanged={loadWorkspace}
          />
        </div>
      )}

      {/* TAB 4: CONNECTIONS & INSIGHTS */}
      {activeTab === "insights" && (
        <div className="space-y-4">
          <WhatAmILookingAt
            summary="CaseChronicle looks for exact shared accounts, IP addresses, devices, transaction IDs, and repeated identical records across your timeline."
            bullets={[
              "Shared details represent investigative leads—they never prove that two events belong to the same person.",
              "Use Mark as Reviewed, Needs More Investigation, Dismiss, and Notes to keep track of your conclusions.",
            ]}
          />
          <CorrelationFindingsPanel
            caseId={caseDetail.id}
            onAnalysisCompleted={loadWorkspace}
          />
        </div>
      )}

      {/* TAB 5: RECORDS NEEDING ATTENTION */}
      {activeTab === "attention" && (
        <div className="space-y-4">
          <WhatAmILookingAt
            summary="Records without a readable or unambiguous date/time cannot be placed reliably on the timeline, so CaseChronicle preserves them separately for your review instead of silently discarding them."
            bullets={[
              "Each record explains the exact reason (missing date, unreadable format, DST ambiguity, or skipped hour).",
              "The untouched source row remains accessible alongside its file reference.",
            ]}
          />
          <InvalidRecordsPanel caseId={caseDetail.id} />
        </div>
      )}

      {/* TAB 6: KEY EVENTS */}
      {activeTab === "key_events" && (
        <div className="space-y-4">
          <WhatAmILookingAt
            summary="Important events you starred on the timeline or swimlane appear here so you can write notes and highlight them in your exported PDF report."
          />
          <KeyEventsPanel
            caseId={caseDetail.id}
            onBookmarksChanged={loadWorkspace}
            onOpenTimeline={() => setActiveTab("timeline")}
          />
        </div>
      )}

      {/* TAB 6: ACTIVITY HISTORY */}
      {activeTab === "history" && (
        <div className="space-y-4">
          <WhatAmILookingAt
            summary="A chronological audit record of actions taken inside this investigation—including file uploads, column confirmations, imports, analyses, and PDF report exports."
          />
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

                      {entry.details_json && (isExpert || isOpen) && (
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
        </div>
      )}

      {/* TAB 7: REPORTS */}
      {activeTab === "reports" && (
        <div className="space-y-4">
          <WhatAmILookingAt
            summary="Download a formatted PDF summary report generated strictly from your current database records, including uploaded file fingerprints, timeline events, assumptions, insights, and limitations."
          />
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

              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReportMode("short")}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                      reportMode === "short"
                        ? "border-indigo-500 bg-white font-bold text-indigo-900 ring-2 ring-indigo-200"
                        : "border-slate-200 bg-white/70 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <div>Short Summary</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      ~3 pages · key timeline &amp; insights
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportMode("full")}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                      reportMode === "full"
                        ? "border-indigo-500 bg-white font-bold text-indigo-900 ring-2 ring-indigo-200"
                        : "border-slate-200 bg-white/70 text-slate-700 hover:bg-white"
                    }`}
                  >
                    <div>Full Report</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      Complete inventory, audit &amp; glossary
                    </div>
                  </button>
                </div>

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
                      : `Download ${reportMode === "short" ? "Short Summary" : "Full Report"} (PDF)`}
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
        </div>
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

      <RawEventInspectorModal
        eventId={inspectingEventId}
        caseId={caseDetail.id}
        onClose={() => setInspectingEventId(null)}
      />
    </div>
  );
}
