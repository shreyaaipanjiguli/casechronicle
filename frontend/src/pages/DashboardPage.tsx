import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  FileText,
  FolderKanban,
  FolderPlus,
  HelpCircle,
  Loader2,
  Play,
  Sparkles,
} from "lucide-react";
import { Card } from "../components/Card";
import { CaseFormModal } from "../components/CaseFormModal";
import { EmptyState } from "../components/EmptyState";
import { StatusPill, type StatusTone } from "../components/StatusPill";
import { extractApiError } from "../services/apiClient";
import { createCase, listCases } from "../services/caseService";
import { loadOneClickDemo } from "../services/demoService";
import type { CaseCreatePayload, InvestigationCase } from "../types/case";
import { formatUtcTimestamp } from "../utils/formatters";

const STATUS_DISPLAY: Record<string, { label: string; tone: StatusTone }> = {
  open: { label: "Active", tone: "info" },
  in_review: { label: "In Review", tone: "violet" },
  closed: { label: "Completed", tone: "success" },
  archived: { label: "Archived", tone: "neutral" },
};

export function DashboardPage() {
  const navigate = useNavigate();
  const [cases, setCases] = useState<InvestigationCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listCases(false);
      setCases(data);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  async function handleCreate(
    payload: CaseCreatePayload
  ): Promise<InvestigationCase | void> {
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createCase(payload);
      await loadCases();
      return created;
    } catch (err) {
      setCreateError(extractApiError(err).message);
    } finally {
      setCreating(false);
    }
  }

  async function handleTryDemo() {
    setDemoLoading(true);
    setError(null);
    try {
      const res = await loadOneClickDemo(false);
      navigate(`/cases/${res.case_id}?demo=1`);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setDemoLoading(false);
    }
  }

  const totalFiles = cases.reduce((sum, c) => sum + c.evidence_count, 0);
  const totalEvents = cases.reduce((sum, c) => sum + c.valid_events_count, 0);
  const totalAttention = cases.reduce(
    (sum, c) => sum + c.invalid_records_count,
    0
  );

  return (
    <div className="space-y-7">
      {/* Welcome Banner */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-indigo-100 bg-gradient-to-r from-blue-50 via-indigo-50/70 to-teal-50/70 p-6 sm:p-8">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Welcome to CaseChronicle!
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
            Your workspace for understanding digital activity records.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleTryDemo()}
          disabled={demoLoading}
          className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 shadow-xs transition hover:bg-indigo-50 disabled:opacity-60"
        >
          {demoLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Play className="h-4 w-4 text-teal-600" />
          )}
          <span>{demoLoading ? "Preparing Sample…" : "Try the Demo"}</span>
        </button>
      </section>

      {/* Three Main Action Cards */}
      <section className="grid gap-5 md:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setCreateOpen(true);
          }}
          className="group flex flex-col justify-between rounded-2xl border border-blue-200/80 bg-white p-6 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
        >
          <div>
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-xs">
              <FolderPlus className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">
              Start an Investigation
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Create a new investigation and add the records you want to
              examine.
            </p>
          </div>
          <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 group-hover:gap-2">
            <span>New Investigation</span>
            <ArrowRight className="h-4 w-4 transition-all" />
          </div>
        </button>

        <Link
          to="/cases"
          className="group flex flex-col justify-between rounded-2xl border border-teal-200/80 bg-white p-6 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md"
        >
          <div>
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-xs">
              <FolderKanban className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">
              My Investigations
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Continue working on your existing investigations.
            </p>
          </div>
          <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 group-hover:gap-2">
            <span>Open Investigations</span>
            <ArrowRight className="h-4 w-4 transition-all" />
          </div>
        </Link>

        <Link
          to="/how-it-works"
          className="group flex flex-col justify-between rounded-2xl border border-indigo-200/80 bg-white p-6 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
        >
          <div>
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xs">
              <HelpCircle className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">
              How It Works
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Learn how CaseChronicle turns separate records into one clear
              timeline.
            </p>
          </div>
          <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 group-hover:gap-2">
            <span>View Step-by-Step Guide</span>
            <ArrowRight className="h-4 w-4 transition-all" />
          </div>
        </Link>
      </section>

      {/* Friendly Live Statistics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <FolderKanban className="h-4 w-4 text-blue-500" />
            <span>Active Investigations</span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? "—" : cases.length}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Workspaces currently open
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <FileText className="h-4 w-4 text-indigo-500" />
            <span>Files Uploaded</span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? "—" : totalFiles}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Original files safely preserved
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <CalendarClock className="h-4 w-4 text-teal-600" />
            <span>Events Organized</span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? "—" : totalEvents}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Ready to read on your timelines
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <AlertCircle className="h-4 w-4 text-rose-500" />
            <span>Records Needing Attention</span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? "—" : totalAttention}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Set aside safely for your review
          </p>
        </div>
      </section>

      {/* Recent Investigations */}
      <Card
        title="Recent Investigations"
        subtitle="Pick up right where you left off"
        headerAction={
          cases.length > 0 ? (
            <Link
              to="/cases"
              className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline"
            >
              <span>See all</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : undefined
        }
      >
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            <span>Loading your investigations…</span>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        ) : cases.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="You haven't started an investigation yet"
            description="Start by giving your investigation a name. Next, you'll upload CSV or JSON activity files and CaseChronicle will guide you step by step."
            action={
              <button
                type="button"
                onClick={() => {
                  setCreateError(null);
                  setCreateOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:from-blue-700 hover:to-indigo-700"
              >
                <FolderPlus className="h-4 w-4" />
                <span>Start Your First Investigation</span>
              </button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {cases.slice(0, 6).map((item) => {
              const statusBadge = STATUS_DISPLAY[item.status] ?? {
                label: item.status,
                tone: "neutral" as StatusTone,
              };
              return (
                <Link
                  key={item.id}
                  to={`/cases/${item.id}`}
                  className="group min-w-0 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-5 transition hover:border-indigo-200 hover:bg-white hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-bold text-slate-900 group-hover:text-indigo-700">
                        {item.title}
                      </h3>
                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                          {item.description}
                        </p>
                      )}
                    </div>
                    <StatusPill
                      label={statusBadge.label}
                      tone={statusBadge.tone}
                    />
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span>
                      <strong className="text-slate-800">
                        {item.evidence_count}
                      </strong>{" "}
                      file{item.evidence_count === 1 ? "" : "s"}
                    </span>
                    <span>&middot;</span>
                    <span>
                      <strong className="text-slate-800">
                        {item.valid_events_count}
                      </strong>{" "}
                      event{item.valid_events_count === 1 ? "" : "s"}
                    </span>
                    {item.invalid_records_count > 0 && (
                      <>
                        <span>&middot;</span>
                        <span className="font-medium text-amber-700">
                          {item.invalid_records_count} needing attention
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-3 text-[11px] text-slate-400">
                    Updated {formatUtcTimestamp(item.updated_at)}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </Card>

      <CaseFormModal
        open={createOpen}
        mode="create"
        submitting={creating}
        error={createError}
        onClose={() => setCreateOpen(false)}
        onSubmitCreate={handleCreate}
        onSubmitEdit={async () => {}}
        onOpenCreatedInvestigation={(caseId) => {
          setCreateOpen(false);
          navigate(`/cases/${caseId}?tab=files`);
        }}
      />
    </div>
  );
}
