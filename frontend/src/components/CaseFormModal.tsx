import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import type {
  CaseCreatePayload,
  CaseStatus,
  CaseUpdatePayload,
  InvestigationCase,
} from "../types/case";
import { detectBrowserTimezone, TimezonePicker } from "./TimezonePicker";

interface CaseFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialCase?: InvestigationCase | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmitCreate: (payload: CaseCreatePayload) => Promise<InvestigationCase | void>;
  onSubmitEdit: (caseId: string, payload: CaseUpdatePayload) => Promise<void>;
  onOpenCreatedInvestigation?: (caseId: string) => void;
}

const CASE_STATUSES: { value: CaseStatus; label: string }[] = [
  { value: "open", label: "Active" },
  { value: "in_review", label: "Being Reviewed" },
  { value: "closed", label: "Completed" },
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
  onOpenCreatedInvestigation,
}: CaseFormModalProps) {
  const [title, setTitle] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [description, setDescription] = useState("");
  const [defaultTimezone, setDefaultTimezone] = useState(() => detectBrowserTimezone());
  const [status, setStatus] = useState<CaseStatus>("open");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [createdCase, setCreatedCase] = useState<InvestigationCase | null>(null);

  useEffect(() => {
    if (!open) return;
    setCreatedCase(null);
    setShowAdvanced(false);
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
      setDefaultTimezone(detectBrowserTimezone());
      setStatus("open");
    }
  }, [open, mode, initialCase]);

  useEffect(() => {
    if (!open || submitting) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === "create") {
      const result = await onSubmitCreate({
        title: title.trim(),
        case_number: caseNumber.trim() || null,
        description: description.trim() || null,
        default_timezone: defaultTimezone,
      });
      if (result) {
        setCreatedCase(result);
      }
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="case-form-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-blue-50/70 via-indigo-50/60 to-teal-50/60 px-6 py-4">
          <div>
            <h2
              id="case-form-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {createdCase
                ? "Your investigation is ready!"
                : mode === "create"
                  ? "What would you like to investigate?"
                  : "Update Investigation Details"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {createdCase
                ? "Now add the digital records you want to examine."
                : mode === "create"
                  ? "Create a private workspace to organize your records into a clear timeline."
                  : `Editing ${initialCase?.title ?? "investigation"}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdCase ? (
          <div className="space-y-5 p-6">
            <div className="flex items-start gap-3.5 rounded-2xl border border-teal-200 bg-teal-50/70 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {createdCase.title}
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Reference:{" "}
                  <span className="font-mono font-medium text-slate-800">
                    {createdCase.case_number}
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Your workspace is set up and ready for CSV or JSON activity
                  files.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Stay Here
              </button>
              {onOpenCreatedInvestigation && (
                <button
                  type="button"
                  onClick={() => onOpenCreatedInvestigation(createdCase.id)}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700"
                >
                  <span>Add Your Digital Records</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-800">
                Give your investigation a name{" "}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Suspicious Login & Transfer Check"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800">
                Briefly describe what you want to understand
              </label>
              <textarea
                rows={3}
                maxLength={4000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Compare sign-in records and network activity to see what happened between 9 AM and noon."
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800">
                Where did this happen?
              </label>
              <p className="mb-2 mt-0.5 text-xs text-slate-500">
                Preselected from your computer clock. We use this when records do not include a timezone.
              </p>
              <TimezonePicker
                value={defaultTimezone}
                onChange={setDefaultTimezone}
                suggestedValue={detectBrowserTimezone()}
              />
            </div>

            {mode === "edit" && (
              <div>
                <label className="block text-sm font-medium text-slate-800">
                  Investigation Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CaseStatus)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  {CASE_STATUSES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Optional Advanced Settings */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <span>Optional details (reference ID)</span>
                {showAdvanced ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showAdvanced && (
                <div className="border-t border-slate-200/70 p-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Reference Code
                    </label>
                    <input
                      type="text"
                      required={mode === "edit"}
                      minLength={2}
                      maxLength={64}
                      value={caseNumber}
                      onChange={(e) => setCaseNumber(e.target.value)}
                      placeholder="Created automatically"
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {mode === "create" ? "Create Investigation" : "Save Changes"}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
