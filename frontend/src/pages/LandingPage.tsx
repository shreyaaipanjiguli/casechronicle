import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  FolderPlus,
  Layers,
  Loader2,
  Play,
  Share2,
  Sparkles,
} from "lucide-react";
import { CaseFormModal } from "../components/CaseFormModal";
import { WorkflowIllustration } from "../components/WorkflowIllustration";
import { extractApiError } from "../services/apiClient";
import { createCase } from "../services/caseService";
import { launchDemoInvestigation } from "../services/demoService";
import type { CaseCreatePayload, InvestigationCase } from "../types/case";

const BENEFITS = [
  {
    icon: Layers,
    title: "Bring records together",
    description:
      "Combine spreadsheets and JSON exports from logins, networks, or transactions in one workspace while keeping original files untouched.",
    accent: "from-blue-500 to-sky-500",
    bg: "bg-blue-50/70 border-blue-100",
  },
  {
    icon: Clock,
    title: "See what happened",
    description:
      "Align different timezones automatically into one readable chronological story and set aside any dates that need a second look.",
    accent: "from-teal-500 to-emerald-500",
    bg: "bg-teal-50/70 border-teal-100",
  },
  {
    icon: Share2,
    title: "Discover connections",
    description:
      "Spot shared IP addresses, accounts, devices, or repeated activity across files—clearly explained in plain language.",
    accent: "from-indigo-500 to-violet-500",
    bg: "bg-indigo-50/70 border-indigo-100",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "1",
    label: "UPLOAD RECORDS",
    detail: "Add your CSV or JSON activity files safely",
    badge: "bg-blue-600 text-white",
  },
  {
    step: "2",
    label: "BUILD A TIMELINE",
    detail: "Confirm columns and align timestamps",
    badge: "bg-indigo-600 text-white",
  },
  {
    step: "3",
    label: "UNDERSTAND THE FINDINGS",
    detail: "Review connections, insights, and export a PDF",
    badge: "bg-teal-600 text-white",
  },
];

export function LandingPage() {
  const navigate = useNavigate();

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  async function handleCreateInvestigation(
    payload: CaseCreatePayload
  ): Promise<InvestigationCase | void> {
    setCreating(true);
    setCreateError(null);
    try {
      return await createCase(payload);
    } catch (err) {
      setCreateError(extractApiError(err).message);
    } finally {
      setCreating(false);
    }
  }

  async function handleExploreDemo() {
    setDemoLoading(true);
    setDemoError(null);
    try {
      const caseId = await launchDemoInvestigation();
      navigate(`/cases/${caseId}?tab=files&demo=1`);
    } catch (err) {
      setDemoError(extractApiError(err).message);
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="space-y-10 pb-8">
      {/* Colourful Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-indigo-100 bg-gradient-to-br from-blue-50 via-indigo-50/70 to-teal-50/80 p-7 shadow-sm sm:p-10">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 shadow-xs">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
              <span>Simple, Traceable Digital Record Explorer</span>
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Understand your digital evidence.{" "}
              <span className="bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-600 bg-clip-text text-transparent">
                One clear story at a time.
              </span>
            </h1>

            <p className="text-base leading-relaxed text-slate-600">
              Upload digital activity records and bring them together into one
              easy-to-understand timeline. Discover shared details and review
              important findings.
            </p>

            {demoError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                {demoError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCreateError(null);
                  setCreateOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:from-blue-700 hover:to-indigo-700"
              >
                <FolderPlus className="h-4 w-4" />
                <span>Start an Investigation</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExploreDemo()}
                disabled={demoLoading}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-xs transition hover:border-indigo-200 hover:bg-indigo-50/40 disabled:opacity-60"
              >
                {demoLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                ) : (
                  <Play className="h-4 w-4 text-teal-600" />
                )}
                <span>
                  {demoLoading ? "Preparing Sample Files…" : "Explore Demo"}
                </span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <WorkflowIllustration />
          </div>
        </div>
      </section>

      {/* Three Benefit Cards */}
      <section className="grid gap-5 md:grid-cols-3">
        {BENEFITS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className={`rounded-2xl border p-6 shadow-xs transition hover:-translate-y-0.5 hover:shadow-md ${item.bg}`}
            >
              <div
                className={`inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-xs ${item.accent}`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-base font-bold text-slate-900">
                {item.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {item.description}
              </p>
            </div>
          );
        })}
      </section>

      {/* Simple Visual Workflow */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8">
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            How It Works in 3 Steps
          </p>
          <h2 className="mt-1 text-xl font-bold text-slate-900">
            From scattered spreadsheets to clear answers
          </h2>
        </div>

        <div className="mt-6 grid items-center gap-4 md:grid-cols-5">
          {WORKFLOW_STEPS.map((step, index) => (
            <div key={step.step} className="contents">
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-5 text-center">
                <span
                  className={`mx-auto inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${step.badge}`}
                >
                  {step.step}
                </span>
                <div className="mt-3 text-xs font-bold tracking-wide text-slate-900">
                  {step.label}
                </div>
                <p className="mt-1 text-xs text-slate-600">{step.detail}</p>
              </div>
              {index < WORKFLOW_STEPS.length - 1 && (
                <div className="hidden justify-center text-indigo-300 md:flex">
                  <ArrowRight className="h-6 w-6" />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <CaseFormModal
        open={createOpen}
        mode="create"
        submitting={creating}
        error={createError}
        onClose={() => setCreateOpen(false)}
        onSubmitCreate={handleCreateInvestigation}
        onSubmitEdit={async () => {}}
        onOpenCreatedInvestigation={(caseId) => {
          setCreateOpen(false);
          navigate(`/cases/${caseId}?tab=files`);
        }}
      />
    </div>
  );
}
