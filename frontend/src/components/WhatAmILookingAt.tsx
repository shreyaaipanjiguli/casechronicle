import { useState } from "react";
import { ChevronDown, ChevronUp, HelpCircle } from "lucide-react";

interface WhatAmILookingAtProps {
  title?: string;
  summary: string;
  bullets?: string[];
}

export function WhatAmILookingAt({
  title = "What am I looking at?",
  summary,
  bullets,
}: WhatAmILookingAtProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-indigo-900 transition hover:bg-indigo-50/70"
        aria-expanded={open}
      >
        <span className="inline-flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-indigo-600" />
          <span>{title}</span>
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 text-indigo-500" />
        ) : (
          <ChevronDown className="h-4 w-4 text-indigo-500" />
        )}
      </button>

      {open && (
        <div className="border-t border-indigo-100 px-4 py-3 text-xs leading-relaxed text-slate-700">
          <p>{summary}</p>
          {bullets && bullets.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-600">
              {bullets.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
