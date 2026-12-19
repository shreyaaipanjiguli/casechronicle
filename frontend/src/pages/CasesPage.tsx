import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Archive,
  Briefcase,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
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

const STATUS_TONE_MAP: Record<string, StatusTone> = {
  open: "info",
  in_review: "warning",
  closed: "success",
  archived: "neutral",
};

export function CasesPage() {
  const [cases, setCases] = useState<InvestigationCase[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal states
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingCase, setEditingCase] = useState<InvestigationCase | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Archive confirmation modal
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

  async function handleCreate(payload: CaseCreatePayload) {
    setFormSubmitting(true);
    setFormError(null);
    try {
      await createCase(payload);
      setFormOpen(false);
      await loadCases();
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
      const result = await archiveCase(archivingCase.id);
      setArchivingCase(null);
      setArchiveFeedback(`${result.message} (${result.policy})`);
      await loadCases();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setArchiveSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-navy-950">
            Investigation Cases
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Create, manage, and inspect forensic case workspaces backed by real
            database records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-forensic-200 bg-white px-3 py-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-slate-300 text-navy-900 focus:ring-blue-500"
            />
            <span>Show archived</span>
          </label>

          <button
            type="button"
            onClick={() => void loadCases()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-forensic-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-forensic-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-navy-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Case</span>
          </button>
        </div>
      </div>

      {archiveFeedback && (
        <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
          <span>{archiveFeedback}</span>
          <button
            type="button"
            onClick={() => setArchiveFeedback(null)}
            className="ml-4 font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      <Card
        title="Case Directory"
        subtitle="Live investigation cases with database-derived evidence counts"
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>Loading investigation cases…</span>
          </div>
        ) : cases.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="h-5 w-5" />}
            title="No investigation cases found"
            description={
              includeArchived
                ? "There are currently no active or archived cases in the database. Create your first case to begin evidence ingestion."
                : "No active investigation cases exist yet. Create a case to upload CSV or JSON digital records."
            }
            action={
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-4 py-2 text-xs font-medium text-white hover:bg-navy-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create First Case</span>
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-forensic-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Reference</th>
                  <th className="py-2.5 pr-4 font-semibold">Title</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 pr-4 font-semibold">Evidence</th>
                  <th className="py-2.5 pr-4 font-semibold">Timezone</th>
                  <th className="py-2.5 pr-4 font-semibold">Updated</th>
                  <th className="py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-forensic-100">
                {cases.map((item) => (
                  <tr key={item.id} className="hover:bg-forensic-50/50">
                    <td className="py-3 pr-4 font-mono text-[11px] font-semibold text-navy-900">
                      {item.case_number}
                    </td>
                    <td className="py-3 pr-4">
                      <Link
                        to={`/cases/${item.id}`}
                        className="font-medium text-navy-950 hover:text-blue-700 hover:underline"
                      >
                        {item.title}
                      </Link>
                      {item.description && (
                        <p className="mt-0.5 line-clamp-1 max-w-sm text-[11px] text-slate-500">
                          {item.description}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusPill
                        label={item.status.replace("_", " ")}
                        tone={STATUS_TONE_MAP[item.status] ?? "neutral"}
                      />
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-700">
                      {item.evidence_count} file(s)
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-600">
                      {item.default_timezone}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-500">
                      {formatUtcTimestamp(item.updated_at)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/cases/${item.id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-forensic-200 bg-white px-2.5 py-1 text-[11px] font-medium text-navy-900 hover:bg-forensic-50"
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>Open</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-forensic-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-forensic-50"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        {item.status !== "archived" && (
                          <button
                            type="button"
                            onClick={() => setArchivingCase(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
                          >
                            <Archive className="h-3 w-3" />
                            <span>Archive</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CaseFormModal
        open={formOpen}
        mode={formMode}
        initialCase={editingCase}
        submitting={formSubmitting}
        error={formError}
        onClose={() => setFormOpen(false)}
        onSubmitCreate={handleCreate}
        onSubmitEdit={handleEdit}
      />

      {/* Non-destructive Archive Confirmation Modal */}
      {archivingCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-forensic-200 bg-white p-5 shadow-xl">
            <h2 className="text-sm font-semibold text-navy-950">
              Archive Investigation Case?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Archiving <strong>{archivingCase.case_number}</strong> (
              {archivingCase.title}) hides it from the default active list under
              CaseChronicle&apos;s non-destructive evidence policy. All uploaded
              evidence files, SHA-256 hashes, and audit logs remain preserved.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchivingCase(null)}
                disabled={archiveSubmitting}
                className="rounded-md border border-forensic-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-forensic-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmArchive()}
                disabled={archiveSubmitting}
                className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60"
              >
                {archiveSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Confirm Archive</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
