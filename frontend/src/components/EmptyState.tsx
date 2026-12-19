import type { ReactNode } from "react";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  badge?: string;
  action?: ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  badge,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-forensic-300 bg-forensic-50/60 px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-forensic-200 bg-white text-navy-700 shadow-sm">
        {icon}
      </div>
      {badge && (
        <span className="mt-3 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-blue-800">
          {badge}
        </span>
      )}
      <h3 className="mt-3 text-sm font-semibold text-navy-950">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
