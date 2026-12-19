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
      className={`rounded-lg border border-forensic-200 bg-white shadow-sm ${className}`}
    >
      {(title || subtitle || headerAction) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-forensic-100 px-5 py-4">
          <div>
            {title && (
              <h2 className="text-sm font-semibold tracking-tight text-navy-950">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
            )}
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}
