import { useEffect, useState } from "react";
import {
  Clock,
  Compass,
  FileDown,
  FileUp,
  Search,
  Sparkles,
  X,
} from "lucide-react";

const TOUR_STORAGE_KEY = "casechronicle_tour_seen_v1";

const TOUR_STEPS = [
  {
    step: 1,
    icon: FileUp,
    title: "1. Upload",
    description:
      "Drop your CSV or JSON activity files into Uploaded Files. Quick Import reads columns automatically and keeps your originals untouched.",
    color: "from-blue-600 to-indigo-600",
  },
  {
    step: 2,
    icon: Clock,
    title: "2. Build timeline",
    description:
      "Answer at most one quick clock or column question if needed. Usable records appear in order, while any odd dates are saved separately for review.",
    color: "from-indigo-600 to-violet-600",
  },
  {
    step: 3,
    icon: Search,
    title: "3. Explore",
    description:
      "Read the Overview story, swimlane, and connections graph. Every pattern alert shows the exact numbers and original records behind it.",
    color: "from-teal-600 to-emerald-600",
  },
  {
    step: 4,
    icon: FileDown,
    title: "4. Generate report",
    description:
      "Bookmark important events, verify file fingerprints, and download a clear PDF report containing your timeline, insights, and assumptions.",
    color: "from-amber-500 to-rose-500",
  },
];

export function hasSeenTour(): boolean {
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

export function markTourSeen(): void {
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, "1");
  } catch {
    // Ignore storage errors
  }
}

interface FirstVisitTourProps {
  open: boolean;
  onClose: () => void;
}

export function FirstVisitTour({ open, onClose }: FirstVisitTourProps) {
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        markTourSeen();
        setStepIdx(0);
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const current = TOUR_STEPS[stepIdx];
  const Icon = current.icon;

  function handleFinish() {
    markTourSeen();
    setStepIdx(0);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome Tour"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-blue-50 via-indigo-50 to-teal-50 px-6 py-4">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-700">
            <Compass className="h-4 w-4" />
            <span>Quick Tour · Step {stepIdx + 1} of {TOUR_STEPS.length}</span>
          </div>
          <button
            type="button"
            onClick={handleFinish}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
            aria-label="Close tour"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-sm ${current.color}`}
            >
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                {current.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {current.description}
              </p>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
            <div className="flex items-center gap-1.5">
              {TOUR_STEPS.map((s, idx) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => setStepIdx(idx)}
                  aria-label={`Go to step ${s.step}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === stepIdx
                      ? "w-6 bg-indigo-600"
                      : "w-2 bg-slate-200 hover:bg-slate-300"
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFinish}
                className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Skip
              </button>
              {stepIdx < TOUR_STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => i + 1)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <span>Next</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinish}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-blue-700 hover:to-indigo-700"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Got it!</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
