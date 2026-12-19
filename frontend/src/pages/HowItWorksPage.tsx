import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  FileDown,
  FileUp,
  FolderPlus,
  Loader2,
  Play,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { Card } from "../components/Card";
import { launchDemoInvestigation } from "../services/demoService";
import { extractApiError } from "../services/apiClient";

const STEPS = [
  {
    number: "Step 1",
    icon: FolderPlus,
    title: "Create an investigation",
    description:
      "Give your investigation a simple name and short note about what you want to check.",
    color: "from-blue-500 to-indigo-600",
  },
  {
    number: "Step 2",
    icon: FileUp,
    title: "Add your digital records",
    description:
      "Upload CSV or JSON exports such as sign-in logs, network connections, file access, or transactions. Your original files stay untouched.",
    color: "from-indigo-500 to-violet-600",
  },
  {
    number: "Step 3",
    icon: FileCheck2,
    title: "Check columns & timezone",
    description:
      "Confirm which column holds the date/time and which timezone the file came from. If a date looks unusual, we explain it clearly instead of hiding it.",
    color: "from-teal-500 to-emerald-600",
  },
  {
    number: "Step 4",
    icon: Clock,
    title: "Read your unified timeline",
    description:
      "See every valid event in order from earliest to latest, filter by activity type or person, and open the exact original record anytime.",
    color: "from-sky-500 to-blue-600",
  },
  {
    number: "Step 5",
    icon: Share2,
    title: "Review connections & export a PDF",
    description:
      "Discover shared IP addresses, devices, accounts, or repeated entries, write your review notes, and download a clear PDF report.",
    color: "from-rose-500 to-amber-500",
  },
];

export function HowItWorksPage() {
  const navigate = useNavigate();
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  async function handleStartDemo() {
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
    <div className="space-y-7">
      <section className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-blue-50/70 to-teal-50/70 p-7 sm:p-9">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          How CaseChronicle Works
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
          You don&apos;t need any technical or forensic background. Follow five
          guided steps to turn separate digital record files into one clear,
          honest story.
        </p>

        {demoError && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {demoError}
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleStartDemo()}
            disabled={demoLoading}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
          >
            {demoLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <span>
              {demoLoading ? "Preparing Sample Files…" : "Try With Sample Records"}
            </span>
          </button>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.number}>
              <div className="flex items-start gap-4">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-xs ${item.color}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                    {item.number}
                  </span>
                  <h2 className="mt-0.5 text-base font-bold text-slate-900">
                    {item.title}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Card
        title="How CaseChronicle Keeps Your Evidence Honest"
        subtitle="Built-in safeguards so nothing gets lost or overstated"
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-teal-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-teal-900">
              <ShieldCheck className="h-4 w-4 text-teal-600" />
              <span>Originals Never Change</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Every uploaded file keeps a digital fingerprint so you can verify
              the stored copy has not been altered.
            </p>
          </div>

          <div className="rounded-xl bg-amber-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
              <CheckCircle2 className="h-4 w-4 text-amber-600" />
              <span>Problem Records Stay Visible</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              If a row is missing a date or has an unreadable date, we explain
              why and save it in Records Needing Attention.
            </p>
          </div>

          <div className="rounded-xl bg-indigo-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-indigo-900">
              <FileDown className="h-4 w-4 text-indigo-600" />
              <span>Connections Are Leads Only</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Seeing the same IP address or device across two files is a helpful
              clue—it never claims to prove who was behind the screen.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
