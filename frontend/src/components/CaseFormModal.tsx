import { useEffect, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import type {
  CaseCreatePayload,
  CaseStatus,
  CaseUpdatePayload,
  InvestigationCase,
} from "../types/case";
import { COMMON_TIMEZONES } from "../utils/formatters";

interface CaseFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialCase?: InvestigationCase | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmitCreate: (payload: CaseCreatePayload) => Promise<void>;
  onSubmitEdit: (caseId: string, payload: CaseUpdatePayload) => Promise<void>;
}

const CASE_STATUSES: { value: CaseStatus; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "in_review", label: "In Review" },
  { value: "closed", label: "Closed" },
];

export function CaseFormModal({
  open,
  mode,
  initialCase,
  submitting,
  error,
  onClose,
  onSubmitCreate,
  onSubmitEdit,
}: CaseFormModalProps) {
  const [title, setTitle] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [description, setDescription] = useState("");
  const [defaultTimezone, setDefaultTimezone] = useState("UTC");
  const [status, setStatus] = useState<CaseStatus>("open");

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initialCase) {
      setTitle(initialCase.title);
      setCaseNumber(initialCase.case_number);
      setDescription(initialCase.description ?? "");
      setDefaultTimezone(initialCase.default_timezone || "UTC");
      setStatus((initialCase.status as CaseStatus) || "open");
    } else {
      setTitle("");
      setCaseNumber("");
      setDescription("");
      setDefaultTimezone("UTC");
      setStatus("open");
    }
  }, [open, mode, initialCase]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === "create") {
      await onSubmitCreate({
        title: title.trim(),
        case_number: caseNumber.trim() || null,
        description: description.trim() || null,
        default_timezone: defaultTimezone,
      });
    } else if (initialCase) {
      await onSubmitEdit(initialCase.id, {
        title: title.trim(),
        case_number: caseNumber.trim(),
        description: description.trim() || null,
        default_timezone: defaultTimezone,
        status,
      });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-xl border border-forensic-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-forensic-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-navy-950">
              {mode === "create"
                ? "Create Investigation Case"
                : "Edit Case Details"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {mode === "create"
                ? "Initialize a new isolated workspace for digital evidence ingestion."
                : `Updating ${initialCase?.case_number ?? "case"}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-forensic-50 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Case Title <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={255}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Q2 Treasury Wire Anomaly Investigation"
              className="mt-1 w-full rounded-md border border-forensic-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Case Reference{" "}
                <span className="font-normal text-slate-400">
                  {mode === "create" ? "(optional)" : ""}
                </span>
              </label>
              <input
                type="text"
                required={mode === "edit"}
                minLength={2}
                maxLength={64}
                value={caseNumber}
                onChange={(e) => setCaseNumber(e.target.value)}
                placeholder="Auto-generated if blank"
                className="mt-1 w-full rounded-md border border-forensic-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Default Display Timezone
              </label>
              <select
                value={defaultTimezone}
                onChange={(e) => setDefaultTimezone(e.target.value)}
                className="mt-1 w-full rounded-md border border-forensic-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {mode === "edit" && (
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Case Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CaseStatus)}
                className="mt-1 w-full rounded-md border border-forensic-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {CASE_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Description & Investigation Scope
            </label>
            <textarea
              rows={3}
              maxLength={4000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summarize evidence sources, incident window, or analytical focus..."
              className="mt-1 w-full rounded-md border border-forensic-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-forensic-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-forensic-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-forensic-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-navy-800 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{mode === "create" ? "Create Case" : "Save Changes"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
