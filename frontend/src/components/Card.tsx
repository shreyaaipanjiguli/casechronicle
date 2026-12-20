import type { ReactNode } from "react";

interface CardProps {
  title?: string;
  subtitle?: string;
  headerAction?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Card({
  title,
  subtitle,
  headerAction,
  children,
  className = "",
}: CardProps) {
  return (
    <section
      className={`min-w-0 max-w-full rounded-2xl border border-slate-200/80 bg-white shadow-sm ${className}`}
    >
      {(title || subtitle || headerAction) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            {title && (
              <h2 className="text-base font-semibold tracking-tight text-slate-900">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
            )}
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </header>
      )}
      <div className="min-w-0 p-4 sm:p-6">{children}</div>
    </section>
  );
}
