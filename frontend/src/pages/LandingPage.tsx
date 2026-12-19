import { Link } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  FileCheck2,
  Fingerprint,
  FolderSearch,
  LockKeyhole,
  ShieldAlert,
} from "lucide-react";
import { Card } from "../components/Card";
import { StatusPill } from "../components/StatusPill";

const INTEGRITY_PRINCIPLES = [
  {
    icon: LockKeyhole,
    title: "Byte-Exact Evidence Preservation",
    description:
      "Uploaded CSV and JSON files are hashed with SHA-256 over raw bytes and stored separately from derived timeline records.",
  },
  {
    icon: Clock,
    title: "Timezone-Aware Normalization",
    description:
      "Events normalize to UTC with explicit source timezone tracking while preserving every original raw timestamp string.",
  },
  {
    icon: ShieldAlert,
    title: "Zero Silent Record Drops",
    description:
      "Unparseable rows and malformed timestamps are quarantined and surfaced for investigator review rather than discarded.",
  },
  {
    icon: Fingerprint,
    title: "Deterministic Correlation Only",
    description:
      "Links events by exact shared identifiers and deterministic duplicate rules without probabilistic identity claims.",
  },
];

export function LandingPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-forensic-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill label="FOR02 · ForensicTech" tone="info" />
          <StatusPill label="Evidence-Grounded Prototype" tone="neutral" />
        </div>

        <h1 className="mt-4 max-w-3xl text-2xl font-bold tracking-tight text-navy-950 sm:text-3xl">
          Turn scattered digital records into one clear, traceable investigation
          timeline.
        </h1>

        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600">
          CaseChronicle is a deterministic forensic timeline workspace designed
          to ingest heterogeneous CSV and JSON exports, preserve raw evidence
          integrity, surface data-quality anomalies, and produce auditable
          investigation reports.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-md bg-navy-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-navy-800"
          >
            <span>Open Workspace Dashboard</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/cases"
            className="inline-flex items-center gap-2 rounded-md border border-forensic-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-forensic-50"
          >
            <FolderSearch className="h-4 w-4 text-navy-700" />
            <span>View Cases Directory</span>
          </Link>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {INTEGRITY_PRINCIPLES.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title} className="h-full">
              <div className="flex items-start gap-3.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-forensic-200 bg-forensic-50 text-navy-800">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-navy-950">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Card
        title="Prototype Scope & Integrity Notice"
        subtitle="Evidence-grounded workflow with zero fabricated cases or mock investigation telemetry."
        headerAction={<FileCheck2 className="h-4 w-4 text-slate-400" />}
      >
        <p className="text-xs leading-relaxed text-slate-600">
          CaseChronicle is an evidence-grounded investigation support prototype.
          Visit the{" "}
          <Link to="/dashboard" className="font-medium text-blue-700 hover:underline">
            Dashboard
          </Link>{" "}
          to inspect live FastAPI and SQLAlchemy database health telemetry, or open{" "}
          <Link to="/cases" className="font-medium text-blue-700 hover:underline">
            Cases
          </Link>{" "}
          to create a workspace, ingest CSV/JSON evidence, inspect timelines, review
          correlations and findings, and export PDF investigation reports.
        </p>
      </Card>
    </div>
  );
}
