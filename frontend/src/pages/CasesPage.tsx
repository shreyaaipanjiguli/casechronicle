import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  ArrowRight,
  FolderKanban,
  FolderPlus,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
} from "lucide-react";
import { Card } from "../components/Card";
import { CaseFormModal } from "../components/CaseFormModal";
import { EmptyState } from "../components/EmptyState";
import { StatusPill, type StatusTone } from "../components/StatusPill";
import { extractApiError } from "../services/apiClient";
import {
  archiveCase,
  createCase,
  listCases,
  updateCase,
} from "../services/caseService";
import type {
  CaseCreatePayload,
  CaseUpdatePayload,
  InvestigationCase,
} from "../types/case";
import { formatUtcTimestamp } from "../utils/formatters";

const STATUS_DISPLAY: Record<string, { label: string; tone: StatusTone }> = {
  open: { label: "Active", tone: "info" },
  in_review: { label: "In Review", tone: "violet" },
  closed: { label: "Completed", tone: "success" },
  archived: { label: "Archived", tone: "neutral" },
};

export function CasesPage() {
  const navigate = useNavigate();
  const [cases, setCases] = useState<InvestigationCase[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingCase, setEditingCase] = useState<InvestigationCase | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [archivingCase, setArchivingCase] = useState<InvestigationCase | null>(null);
  const [archiveSubmitting, setArchiveSubmitting] = useState(false);
  const [archiveFeedback, setArchiveFeedback] = useState<string | null>(null);

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listCases(includeArchived);
      setCases(data);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [includeArchived]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  function openCreateModal() {
    setFormMode("create");
    setEditingCase(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(target: InvestigationCase) {
    setFormMode("edit");
    setEditingCase(target);
    setFormError(null);
    setFormOpen(true);
  }

  async function handleCreate(
    payload: CaseCreatePayload
  ): Promise<InvestigationCase | void> {
    setFormSubmitting(true);
    setFormError(null);
    try {
      const created = await createCase(payload);
      await loadCases();
      return created;
    } catch (err) {
      setFormError(extractApiError(err).message);
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleEdit(caseId: string, payload: CaseUpdatePayload) {
    setFormSubmitting(true);
    setFormError(null);
    try {
      await updateCase(caseId, payload);
      setFormOpen(false);
      await loadCases();
    } catch (err) {
      setFormError(extractApiError(err).message);
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleConfirmArchive() {
    if (!archivingCase) return;
    setArchiveSubmitting(true);
    setError(null);
    try {
      await archiveCase(archivingCase.id);
      setArchiveFeedback(
        `"${archivingCase.title}" has been archived. Your original files and history remain safely preserved.`
      );
      setArchivingCase(null);
      await loadCases();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setArchiveSubmitting(false);
    }
  }

  const filteredCases = cases.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.case_number.toLowerCase().includes(q) ||
      (item.description ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            My Investigations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Open an existing investigation or start a new one to organize your
            files.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700"
        >
          <FolderPlus className="h-4 w-4" />
          <span>Start an Investigation</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search investigations by name or description…"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Show archived</span>
        </label>

        <button
          type="button"
          onClick={() => void loadCases()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {archiveFeedback && (
        <div className="flex items-center justify-between rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <span>{archiveFeedback}</span>
          <button
            type="button"
            onClick={() => setArchiveFeedback(null)}
            className="ml-4 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <Card>
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            <span>Loading your investigations…</span>
          </div>
        </Card>
      ) : filteredCases.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderKanban className="h-6 w-6" />}
            title={
              searchQuery
                ? "No investigations match your search"
                : "No investigations created yet"
            }
            description={
              searchQuery
                ? "Try clearing your search or enabling 'Show archived'."
                : "Start an investigation to upload CSV or JSON activity files and see everything in one clear timeline."
            }
            action={
              !searchQuery ? (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700"
                >
                  <FolderPlus className="h-4 w-4" />
                  <span>Start an Investigation</span>
                </button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredCases.map((item) => {
            const statusInfo = STATUS_DISPLAY[item.status] ?? {
              label: item.status,
              tone: "neutral" as StatusTone,
            };
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs transition hover:border-indigo-200 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-mono text-xs font-medium text-slate-400">
                        {item.case_number}
                      </span>
                      <Link
                        to={`/cases/${item.id}`}
                        className="mt-0.5 block text-lg font-bold text-slate-900 hover:text-indigo-700"
                      >
                        {item.title}
                      </Link>
                    </div>
                    <StatusPill
                      label={statusInfo.label}
                      tone={statusInfo.tone}
                    />
                  </div>

                  {item.description ? (
                    <p className="mt-2 line-clamp-2 text-sm text-slate-600">
                      {item.description}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm italic text-slate-400">
                      No description added
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {item.evidence_count}
                      </div>
                      <div className="text-slate-500">Files</div>
                    </div>
                    <div>
                      <div className="font-bold text-teal-700">
                        {item.valid_events_count}
                      </div>
                      <div className="text-slate-500">Events</div>
                    </div>
                    <div>
                      <div className="font-bold text-amber-700">
                        {item.invalid_records_count}
                      </div>
                      <div className="text-slate-500">Attention</div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <span className="text-xs text-slate-400">
                    Updated {formatUtcTimestamp(item.updated_at)}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>

                    {item.status !== "archived" && (
                      <button
                        type="button"
                        onClick={() => setArchivingCase(item)}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        <span>Archive</span>
                      </button>
                    )}

                    <Link
                      to={`/cases/${item.id}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <span>Open</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CaseFormModal
        open={formOpen}
        mode={formMode}
        initialCase={editingCase}
        submitting={formSubmitting}
        error={formError}
        onClose={() => setFormOpen(false)}
        onSubmitCreate={handleCreate}
        onSubmitEdit={handleEdit}
        onOpenCreatedInvestigation={(caseId) => {
          setFormOpen(false);
          navigate(`/cases/${caseId}?tab=files`);
        }}
      />

      {archivingCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2 className="text-base font-bold text-slate-900">
              Archive this investigation?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Archiving <strong>{archivingCase.title}</strong> moves it out of
              your active list. All uploaded files, timeline records, and
              activity history remain safely stored.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setArchivingCase(null)}
                disabled={archiveSubmitting}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmArchive()}
                disabled={archiveSubmitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {archiveSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                <span>Archive Investigation</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
