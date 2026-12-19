import { Link } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="max-w-md rounded-xl border border-forensic-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-forensic-200 bg-forensic-50 text-navy-800">
          <Compass className="h-6 w-6" />
        </div>
        <p className="mt-4 font-mono text-xs font-semibold uppercase tracking-wider text-blue-700">
          HTTP 404
        </p>
        <h1 className="mt-1 text-lg font-bold text-navy-950">
          Workspace Route Not Found
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">
          The requested CaseChronicle route does not exist or has not been
          provisioned in this phase.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-navy-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Dashboard</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center rounded-md border border-forensic-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-forensic-50"
          >
            Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
