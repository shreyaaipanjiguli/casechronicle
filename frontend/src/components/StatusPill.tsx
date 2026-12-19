import type { ReactNode } from "react";

export type StatusTone = "neutral" | "info" | "violet" | "success" | "warning" | "danger";

interface StatusPillProps {
  label: string;
  tone?: StatusTone;
  icon?: ReactNode;
}

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200/70",
  info: "bg-sky-50 text-sky-700 border-sky-200/80",
  violet: "bg-indigo-50 text-indigo-700 border-indigo-200/80",
  success: "bg-teal-50 text-teal-700 border-teal-200/80",
  warning: "bg-amber-50 text-amber-800 border-amber-200/80",
  danger: "bg-rose-50 text-rose-700 border-rose-200/80",
};

export function StatusPill({
  label,
  tone = "neutral",
  icon,
}: StatusPillProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${TONE_CLASSES[tone]}`}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}
