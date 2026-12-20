import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  HelpCircle,
  Info,
  Loader2,
  Share2,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Card } from "./Card";
import { ConnectionGraph } from "./ConnectionGraph";
import { EmptyState } from "./EmptyState";
import { RawEventInspectorModal } from "./RawEventInspectorModal";
import { RulesSettingsPanel } from "./RulesSettingsPanel";
import { StatusPill, type StatusTone } from "./StatusPill";
import { extractApiError } from "../services/apiClient";
import {
  analyzeCase,
  getEntityDetail,
  listCaseEntities,
  listCaseFindings,
  reviewFinding,
} from "../services/timelineService";
import { getConnectionGraph } from "../services/visualsService";
import type {
  CaseAnalysisResponse,
  EntityDetailResponse,
  EntitySummaryResponse,
  FindingResponse,
  FindingReviewStatus,
} from "../types/timeline";
import type { ConnectionGraphResponse } from "../types/visuals";
import { formatUtcTimestamp } from "../utils/formatters";

interface CorrelationFindingsPanelProps {
  caseId: string;
  onAnalysisCompleted: () => Promise<void>;
}

const REVIEW_BADGE: Record<FindingReviewStatus, { label: string; tone: StatusTone }> = {
  open: { label: "Needs review", tone: "warning" },
  verified: { label: "Reviewed", tone: "success" },
  needs_follow_up: { label: "Needs more investigation", tone: "danger" },
  dismissed: { label: "Dismissed", tone: "neutral" },
};

const FRIENDLY_ENTITY_TYPE: Record<string, string> = {
  user: "User / Account",
  ip: "IP Address",
  device: "Device",
  transaction: "Transaction Reference",
  target: "Destination / File",
};

function describeFindingGuidance(f: FindingResponse): {
  noticed: string;
  groupedWhy: string;
  nextCheck: string;
} {
  if (f.finding_type === "duplicate_event") {
    return {
      noticed: f.title,
      groupedWhy:
        "These records have the exact same date, time, activity type, and details.",
      nextCheck:
        "Check whether the system logged the same action twice (for example, a network retry) or if two real actions occurred at the same second. No records were deleted.",
    };
  }
  if (f.finding_type === "shared_identifier_cluster") {
    return {
      noticed: f.title,
      groupedWhy:
        "Multiple records contain the exact same identifier value across your uploaded files.",
      nextCheck:
        "Review the linked events to see how they relate in time. Remember: a shared IP address or device is a helpful clue—it does not prove the same person was involved.",
    };
  }
  if (f.finding_type.startsWith("pattern_rule_")) {
    const ruleId = String(f.details_json?.rule_id ?? "Rule");
    return {
      noticed: f.title,
      groupedWhy: `Deterministic rule ${ruleId} checked chronological event timestamps and matching identifiers against configured thresholds.`,
      nextCheck:
        "Inspect the supporting records linked below to verify context. This is a pattern to review, not evidence of wrongdoing.",
    };
  }
  return {
    noticed: f.title,
    groupedWhy:
      "During file checks, one or more records had missing, unreadable, or ambiguous dates.",
    nextCheck:
      "Open 'Records Needing Attention' to inspect the untouched original rows and confirm how they affect your timeline.",
  };
}

export function CorrelationFindingsPanel({
  caseId,
  onAnalysisCompleted,
}: CorrelationFindingsPanelProps) {
  const [entities, setEntities] = useState<EntitySummaryResponse[]>([]);
  const [findings, setFindings] = useState<FindingResponse[]>([]);
  const [selectedEntity, setSelectedEntity] =
    useState<EntityDetailResponse | null>(null);
  const [inspectingEventId, setInspectingEventId] = useState<string | null>(
    null
  );

  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisSummary, setAnalysisSummary] =
    useState<CaseAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingFindingId, setSavingFindingId] = useState<string | null>(null);
  const [graph, setGraph] = useState<ConnectionGraphResponse | null>(null);
  const [graphLimit, setGraphLimit] = useState(60);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ents, fnds, graphRes] = await Promise.all([
        listCaseEntities(caseId),
        listCaseFindings(caseId),
        getConnectionGraph(caseId, graphLimit),
      ]);
      setEntities(ents);
      setFindings(fnds);
      setGraph(graphRes);
      const nextNotes: Record<string, string> = {};
      for (const f of fnds) {
        nextNotes[f.id] = f.reviewer_notes ?? "";
      }
      setNotesDraft(nextNotes);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [caseId, graphLimit]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleRunAnalysis() {
    setAnalyzing(true);
    setError(null);
    try {
      const summary = await analyzeCase(caseId);
      setAnalysisSummary(summary);
      setSelectedEntity(null);
      await loadData();
      await onAnalysisCompleted();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSelectEntity(entityId: string) {
    setError(null);
    try {
      const detail = await getEntityDetail(entityId, caseId);
      setSelectedEntity(detail);
    } catch (err) {
      setError(extractApiError(err).message);
    }
  }

  async function handleReviewAction(
    findingId: string,
    reviewStatus: FindingReviewStatus
  ) {
    setSavingFindingId(findingId);
    setError(null);
    try {
      await reviewFinding(findingId, {
        review_status: reviewStatus,
        reviewer_notes: notesDraft[findingId] ?? "",
      });
      await loadData();
      await onAnalysisCompleted();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSavingFindingId(null);
    }
  }

  const sharedDetailFindings = findings.filter(
    (f) => f.finding_type === "shared_identifier_cluster"
  );
  const repeatedActivityFindings = findings.filter(
    (f) => f.finding_type === "duplicate_event"
  );
  const patternFindings = findings.filter((f) =>
    f.finding_type.startsWith("pattern_rule_")
  );
  const dateIssueFindings = findings.filter(
    (f) =>
      f.finding_type !== "shared_identifier_cluster" &&
      f.finding_type !== "duplicate_event" &&
      !f.finding_type.startsWith("pattern_rule_")
  );

  function renderFindingCard(f: FindingResponse) {
    const guidance = describeFindingGuidance(f);
    const badge = REVIEW_BADGE[f.review_status] ?? {
      label: f.review_status,
      tone: "neutral" as StatusTone,
    };
    const isSaving = savingFindingId === f.id;

    return (
      <div
        key={f.id}
        className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill label={badge.label} tone={badge.tone} />
              <span className="text-xs font-medium text-slate-500">
                System observation
              </span>
            </div>
            <h4 className="text-sm font-bold text-slate-900">
              {guidance.noticed}
            </h4>
          </div>
        </div>

        <div className="mt-3 grid gap-3 rounded-xl bg-slate-50/80 p-3.5 text-xs sm:grid-cols-3">
          <div>
            <div className="font-semibold text-slate-800">
              What did the system notice?
            </div>
            <p className="mt-1 leading-relaxed text-slate-600">{f.description}</p>
          </div>
          <div>
            <div className="font-semibold text-slate-800">
              Why were they grouped?
            </div>
            <p className="mt-1 leading-relaxed text-slate-600">
              {guidance.groupedWhy}
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-800">
              What should you review?
            </div>
            <p className="mt-1 leading-relaxed text-slate-600">
              {guidance.nextCheck}
            </p>
          </div>
        </div>

        {Array.isArray(f.details_json?.event_ids) &&
          (f.details_json?.event_ids as string[]).length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                Supporting records:
              </span>
              {(f.details_json.event_ids as string[]).slice(0, 6).map((evId, idx) => (
                <button
                  key={evId}
                  type="button"
                  onClick={() => setInspectingEventId(evId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"
                >
                  <Eye className="h-3 w-3" />
                  <span>Record {idx + 1}</span>
                </button>
              ))}
              {(f.details_json.event_ids as string[]).length > 6 && (
                <span className="text-[11px] text-slate-500">
                  +{(f.details_json.event_ids as string[]).length - 6} more
                </span>
              )}
            </div>
          )}

        {/* Review Controls & Investigator Notes */}
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Your Note (optional)
            </label>
            <input
              type="text"
              value={notesDraft[f.id] ?? ""}
              onChange={(e) =>
                setNotesDraft((prev) => ({ ...prev, [f.id]: e.target.value }))
              }
              placeholder="Write your own explanation or decision here…"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleReviewAction(f.id, "verified")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>Mark as Reviewed</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleReviewAction(f.id, "needs_follow_up")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Needs More Investigation</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleReviewAction(f.id, "dismissed")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Dismiss</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card
        title="Connections & Insights"
        subtitle="Discover shared details, repeated activity, and date or time issues across your records"
        headerAction={
          <button
            type="button"
            onClick={() => void handleRunAnalysis()}
            disabled={analyzing}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
          >
            {analyzing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>
              {analyzing
                ? "Looking for Connections…"
                : "Find Connections & Insights"}
            </span>
          </button>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-xs text-blue-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            <p className="leading-relaxed">
              <strong>How to read these insights:</strong> Shared details (like
              the same IP address or device) show where records overlap—they do
              not prove the same person was involved. Your review notes stay
              saved even if you add more files and re-run checks later.
            </p>
          </div>

          {analysisSummary && (
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="text-xs text-slate-500">Records checked</div>
                <div className="mt-1 text-2xl font-extrabold text-slate-900">
                  {analysisSummary.analyzed_events_count}
                </div>
              </div>
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4">
                <div className="text-xs text-indigo-700">
                  Shared details found
                </div>
                <div className="mt-1 text-2xl font-extrabold text-indigo-900">
                  {analysisSummary.entities_count}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                <div className="text-xs text-amber-800">Repeated activity</div>
                <div className="mt-1 text-2xl font-extrabold text-amber-900">
                  {analysisSummary.duplicate_groups_count} group(s)
                </div>
              </div>
              <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4">
                <div className="text-xs text-teal-800">Total insights</div>
                <div className="mt-1 text-2xl font-extrabold text-teal-900">
                  {analysisSummary.findings_total}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </div>
          )}
        </div>
      </Card>

      {/* Visual Connection Map */}
      <ConnectionGraph
        graph={graph}
        loading={loading}
        onSelectEntity={(id) => void handleSelectEntity(id)}
        onShowMore={() => setGraphLimit((prev) => prev + 60)}
      />

      {loading ? (
        <Card>
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            <span>Loading connections and insights…</span>
          </div>
        </Card>
      ) : entities.length === 0 && findings.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Share2 className="h-6 w-6" />}
            title="No connections analyzed yet"
            description="After importing at least one file into your timeline, click 'Find Connections & Insights' above to spot shared details, repeated records, and date issues."
          />
        </Card>
      ) : (
        <>
          {/* A. Shared Details (Interactive Entities + Clusters) */}
          <Card
            title="A. Shared Details"
            subtitle="These records contain the same IP address, device, account, or transaction reference."
          >
            <div className="space-y-5">
              {entities.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {entities.map((ent) => (
                    <button
                      key={ent.id}
                      type="button"
                      onClick={() => void handleSelectEntity(ent.id)}
                      className={`min-w-0 rounded-2xl border p-4 text-left transition hover:border-indigo-300 hover:shadow-sm ${
                        selectedEntity?.entity.id === ent.id
                          ? "border-indigo-400 bg-indigo-50/50"
                          : "border-slate-200/80 bg-slate-50/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusPill
                          label={
                            FRIENDLY_ENTITY_TYPE[ent.entity_type] ??
                            ent.entity_type
                          }
                          tone="violet"
                        />
                        <span className="text-xs font-bold text-slate-700">
                          {ent.event_count} event{ent.event_count === 1 ? "" : "s"}
                        </span>
                      </div>
                      <div className="mt-2.5 truncate font-mono text-sm font-bold text-slate-900">
                        {ent.display_label || ent.identifier_value}
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        Appears in: {ent.source_filenames.join(", ")}
                      </p>
                      <div className="mt-2 text-xs font-semibold text-indigo-600">
                        Click to see involved records &rarr;
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {selectedEntity && (
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Records sharing{" "}
                        {FRIENDLY_ENTITY_TYPE[
                          selectedEntity.entity.entity_type
                        ] ?? selectedEntity.entity.entity_type}
                        :{" "}
                        <span className="font-mono text-indigo-700">
                          {selectedEntity.entity.display_label ||
                            selectedEntity.entity.identifier_value}
                        </span>
                      </h4>
                      <p className="text-xs text-slate-600">
                        These records were grouped because they contain this
                        exact same detail. This does not prove the same person
                        was involved.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedEntity(null)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Close
                    </button>
                  </div>

                  <div className="space-y-2">
                    {selectedEntity.events.map((ev) => (
                      <div
                        key={`${ev.event_id}-${ev.role}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 text-xs ring-1 ring-slate-200/70"
                      >
                        <div>
                          <span className="font-mono font-semibold text-indigo-700">
                            {formatUtcTimestamp(ev.normalized_timestamp_utc)}
                          </span>{" "}
                          &middot;{" "}
                          <strong className="capitalize text-slate-900">
                            {ev.event_type?.replace(/_/g, " ") || "Activity"}
                          </strong>{" "}
                          <span className="text-slate-500">
                            ({ev.source_filename} · Row #{ev.record_index})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectingEventId(ev.event_id)}
                          className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Original Record</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {sharedDetailFindings.length > 0 && (
                <div className="space-y-3">
                  {sharedDetailFindings.map(renderFindingCard)}
                </div>
              )}
            </div>
          </Card>

          {/* B. Repeated Activity */}
          <Card
            title="B. Repeated Activity"
            subtitle="These records share the same event details and timestamp. They may represent duplicate records."
          >
            {repeatedActivityFindings.length === 0 ? (
              <p className="text-sm text-slate-500">
                No repeated activity groups were found in this investigation.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 rounded-xl bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
                  <Copy className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    All repeated records remain preserved in your timeline and
                    original files—nothing is ever automatically deleted.
                  </span>
                </div>
                {repeatedActivityFindings.map(renderFindingCard)}
              </div>
            )}
          </Card>

          {/* C. Date and Time Issues */}
          <Card
            title="C. Date and Time Issues"
            subtitle="Some records contain missing, invalid, or ambiguous dates."
          >
            {dateIssueFindings.length === 0 ? (
              <p className="text-sm text-slate-500">
                No date or time quality issues were flagged in this
                investigation.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 rounded-xl bg-rose-50/70 px-4 py-2.5 text-xs text-rose-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    Records with date issues are preserved separately in Records
                    Needing Attention.
                  </span>
                </div>
                {dateIssueFindings.map(renderFindingCard)}
              </div>
            )}
          </Card>

          {/* D. Explainable Pattern Alerts (R1-R8) */}
          <Card
            title="D. Patterns to Review (Rules R1–R8)"
            subtitle="Deterministic rules checking timing patterns, bursts, quiet gaps, shared devices, and off-hours activity"
          >
            {patternFindings.length === 0 ? (
              <p className="text-sm text-slate-500">
                No pattern alerts triggered under the current rule thresholds.
              </p>
            ) : (
              <div className="space-y-3">
                {patternFindings.map(renderFindingCard)}
              </div>
            )}
          </Card>
        </>
      )}

      <RulesSettingsPanel
        caseId={caseId}
        onSettingsUpdated={onAnalysisCompleted}
      />

      <RawEventInspectorModal
        eventId={inspectingEventId}
        caseId={caseId}
        onClose={() => setInspectingEventId(null)}
      />
    </div>
  );
}
