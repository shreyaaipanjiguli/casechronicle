import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  GitBranch,
  Info,
  Loader2,
  Play,
  ShieldAlert,
} from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { RawEventInspectorModal } from "./RawEventInspectorModal";
import { StatusPill, type StatusTone } from "./StatusPill";
import { extractApiError } from "../services/apiClient";
import {
  analyzeCase,
  getEntityDetail,
  listCaseEntities,
  listCaseFindings,
  reviewFinding,
} from "../services/timelineService";
import type {
  CaseAnalysisResponse,
  EntityDetailResponse,
  EntitySummaryResponse,
  FindingResponse,
  FindingReviewStatus,
} from "../types/timeline";
import { formatUtcTimestamp } from "../utils/formatters";

interface CorrelationFindingsPanelProps {
  caseId: string;
  onAnalysisCompleted: () => Promise<void>;
}

const SEVERITY_TONE: Record<string, StatusTone> = {
  high: "danger",
  medium: "warning",
  low: "info",
  info: "neutral",
};

const REVIEW_TONE: Record<string, StatusTone> = {
  open: "warning",
  verified: "success",
  dismissed: "neutral",
  needs_follow_up: "danger",
};

export function CorrelationFindingsPanel({
  caseId,
  onAnalysisCompleted,
}: CorrelationFindingsPanelProps) {
  const [entities, setEntities] = useState<EntitySummaryResponse[]>([]);
  const [findings, setFindings] = useState<FindingResponse[]>([]);
  const [selectedEntity, setSelectedEntity] = useState<EntityDetailResponse | null>(null);
  const [inspectingEventId, setInspectingEventId] = useState<string | null>(null);

  const [crossSourceOnly, setCrossSourceOnly] = useState(false);
  const [findingTypeFilter, setFindingTypeFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState<CaseAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Per-finding review edit buffer
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [statusDraft, setStatusDraft] = useState<Record<string, FindingReviewStatus>>({});
  const [savingFindingId, setSavingFindingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ents, fnds] = await Promise.all([
        listCaseEntities(caseId, { cross_source_only: crossSourceOnly }),
        listCaseFindings(caseId, {
          finding_type: findingTypeFilter === "all" ? undefined : findingTypeFilter,
          review_status: reviewFilter === "all" ? undefined : reviewFilter,
        }),
      ]);
      setEntities(ents);
      setFindings(fnds);
      const nextNotes: Record<string, string> = {};
      const nextStatus: Record<string, FindingReviewStatus> = {};
      for (const f of fnds) {
        nextNotes[f.id] = f.reviewer_notes ?? "";
        nextStatus[f.id] = f.review_status;
      }
      setNotesDraft(nextNotes);
      setStatusDraft(nextStatus);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [caseId, crossSourceOnly, findingTypeFilter, reviewFilter]);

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

  async function handleSaveReview(findingId: string) {
    setSavingFindingId(findingId);
    setError(null);
    try {
      await reviewFinding(findingId, {
        review_status: statusDraft[findingId] ?? "open",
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

  return (
    <div className="space-y-6">
      <Card
        title="Deterministic Correlation, Duplicate Detection & Findings"
        subtitle="Exact identifier linking and data-quality analysis without probabilistic identity claims"
        headerAction={
          <button
            type="button"
            onClick={() => void handleRunAnalysis()}
            disabled={analyzing}
            className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-navy-800 disabled:opacity-60"
          >
            {analyzing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>{analyzing ? "Analyzing Case…" : "Run Correlation & Findings"}</span>
          </button>
        }
      >
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 rounded-md border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
            <span>
              <strong>Forensic Integrity Notice:</strong> Shared identifiers (such as IP
              addresses, accounts, or devices) indicate exact value matches across records
              only—never proof of real-world identity. Duplicate events are flagged with a{" "}
              <code className="font-mono">DUP-*</code> group ID and are never deleted.
            </span>
          </div>

          {analysisSummary && (
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3 text-xs">
                <div className="text-[11px] uppercase text-slate-500">Analyzed Events</div>
                <div className="mt-1 text-lg font-bold text-navy-950">
                  {analysisSummary.analyzed_events_count}
                </div>
              </div>
              <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3 text-xs">
                <div className="text-[11px] uppercase text-slate-500">
                  Entities (Cross-Source)
                </div>
                <div className="mt-1 text-lg font-bold text-navy-950">
                  {analysisSummary.entities_count} ({analysisSummary.cross_source_entities_count})
                </div>
              </div>
              <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3 text-xs">
                <div className="text-[11px] uppercase text-slate-500">Duplicate Groups</div>
                <div className="mt-1 text-lg font-bold text-amber-700">
                  {analysisSummary.duplicate_groups_count} (
                  {analysisSummary.flagged_duplicate_events_count} events)
                </div>
              </div>
              <div className="rounded-md border border-forensic-200 bg-forensic-50/70 p-3 text-xs">
                <div className="text-[11px] uppercase text-slate-500">Total Findings</div>
                <div className="mt-1 text-lg font-bold text-navy-950">
                  {analysisSummary.findings_total}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}
        </div>
      </Card>

      {/* Entities & Correlations */}
      <Card
        title={`Exact Identifier Entities (${entities.length})`}
        subtitle="Click an identifier to inspect all linked chronological events across sources"
        headerAction={
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={crossSourceOnly}
              onChange={(e) => setCrossSourceOnly(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Cross-source only (2+ files)</span>
          </label>
        }
      >
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-xs text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>Loading entities…</span>
          </div>
        ) : entities.length === 0 ? (
          <EmptyState
            icon={<GitBranch className="h-5 w-5" />}
            title="No correlated entities generated yet"
            description="Import evidence events and click 'Run Correlation & Findings' above to extract exact shared identifiers."
          />
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-md border border-forensic-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-forensic-200 bg-forensic-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Type</th>
                    <th className="px-3 py-2 font-semibold">Exact Identifier</th>
                    <th className="px-3 py-2 font-semibold">Events</th>
                    <th className="px-3 py-2 font-semibold">Source Files</th>
                    <th className="px-3 py-2 font-semibold">Observed Window (UTC)</th>
                    <th className="px-3 py-2 text-right font-semibold">Drilldown</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-forensic-100">
                  {entities.map((ent) => (
                    <tr key={ent.id} className="bg-white hover:bg-forensic-50/50">
                      <td className="px-3 py-2.5">
                        <StatusPill label={ent.entity_type} tone="info" />
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-navy-950">
                        {ent.display_label || ent.identifier_value}
                      </td>
                      <td className="px-3 py-2.5 font-mono">{ent.event_count}</td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {ent.source_filenames.join(", ")}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                        {formatUtcTimestamp(ent.first_seen_utc)} &rarr;{" "}
                        {formatUtcTimestamp(ent.last_seen_utc)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleSelectEntity(ent.id)}
                          className="rounded-md border border-forensic-200 bg-white px-2.5 py-1 text-[11px] font-medium text-navy-900 hover:bg-forensic-50"
                        >
                          View Linked Events
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedEntity && (
              <div className="rounded-md border border-blue-200 bg-blue-50/40 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-xs font-semibold text-navy-950">
                    Linked Events for {selectedEntity.entity.entity_type}:{" "}
                    <span className="font-mono">
                      {selectedEntity.entity.display_label ||
                        selectedEntity.entity.identifier_value}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedEntity(null)}
                    className="text-xs font-medium text-slate-600 hover:underline"
                  >
                    Close
                  </button>
                </div>
                <div className="overflow-x-auto rounded border border-forensic-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-forensic-200 bg-forensic-50 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Timestamp (UTC)</th>
                        <th className="px-3 py-2">Source</th>
                        <th className="px-3 py-2">Role</th>
                        <th className="px-3 py-2">Event Type</th>
                        <th className="px-3 py-2 text-right">Source Record</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-forensic-100">
                      {selectedEntity.events.map((ev) => (
                        <tr key={`${ev.event_id}-${ev.role}`}>
                          <td className="px-3 py-2 font-mono text-[11px]">
                            {formatUtcTimestamp(ev.normalized_timestamp_utc)}
                          </td>
                          <td className="px-3 py-2">
                            {ev.source_filename} (#{ev.record_index})
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px]">{ev.role}</td>
                          <td className="px-3 py-2">{ev.event_type ?? "—"}</td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setInspectingEventId(ev.event_id)}
                              className="text-xs font-medium text-blue-700 hover:underline"
                            >
                              Inspect Raw
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Findings & Investigator Review Workflow */}
      <Card
        title={`Investigation Findings & Review (${findings.length})`}
        subtitle="Deterministic data-quality issues, flagged duplicate groups, and shared-identifier leads"
        headerAction={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={findingTypeFilter}
              onChange={(e) => setFindingTypeFilter(e.target.value)}
              className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Finding Types</option>
              <option value="duplicate_event">Duplicate Events</option>
              <option value="shared_identifier_cluster">Shared Identifier Clusters</option>
              <option value="invalid_timestamp">Invalid Timestamps</option>
              <option value="missing_field">Missing Fields</option>
              <option value="timezone_assumption">Timezone / DST</option>
            </select>

            <select
              value={reviewFilter}
              onChange={(e) => setReviewFilter(e.target.value)}
              className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Review Statuses</option>
              <option value="open">Open</option>
              <option value="verified">Verified</option>
              <option value="needs_follow_up">Needs Follow-Up</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </div>
        }
      >
        {findings.length === 0 ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="No findings match current filters"
            description="Run 'Correlation & Findings' after importing evidence to generate data-quality, duplicate, and correlation findings."
          />
        ) : (
          <div className="space-y-3">
            {findings.map((f) => (
              <div
                key={f.id}
                className="rounded-lg border border-forensic-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill
                        label={f.severity.toUpperCase()}
                        tone={SEVERITY_TONE[f.severity] ?? "neutral"}
                      />
                      <StatusPill
                        label={f.finding_type.replace(/_/g, " ")}
                        tone="neutral"
                      />
                      <StatusPill
                        label={f.review_status.replace(/_/g, " ")}
                        tone={REVIEW_TONE[f.review_status] ?? "neutral"}
                      />
                    </div>
                    <h3 className="mt-2 text-xs font-semibold text-navy-950">{f.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {f.description}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-forensic-100 pt-3">
                  <select
                    value={statusDraft[f.id] ?? f.review_status}
                    onChange={(e) =>
                      setStatusDraft((prev) => ({
                        ...prev,
                        [f.id]: e.target.value as FindingReviewStatus,
                      }))
                    }
                    className="rounded-md border border-forensic-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="open">Open</option>
                    <option value="verified">Verified</option>
                    <option value="needs_follow_up">Needs Follow-Up</option>
                    <option value="dismissed">Dismissed</option>
                  </select>

                  <input
                    type="text"
                    value={notesDraft[f.id] ?? ""}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [f.id]: e.target.value }))
                    }
                    placeholder="Add investigator review notes…"
                    className="min-w-[220px] flex-1 rounded-md border border-forensic-200 px-3 py-1.5 text-xs"
                  />

                  <button
                    type="button"
                    disabled={savingFindingId === f.id}
                    onClick={() => void handleSaveReview(f.id)}
                    className="inline-flex items-center gap-1 rounded-md bg-navy-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-800 disabled:opacity-60"
                  >
                    {savingFindingId === f.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3 w-3" />
                    )}
                    <span>Save Review</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <RawEventInspectorModal
        eventId={inspectingEventId}
        caseId={caseId}
        onClose={() => setInspectingEventId(null)}
      />
    </div>
  );
}
