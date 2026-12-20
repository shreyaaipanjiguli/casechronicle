import { useState } from "react";
import { HelpCircle } from "lucide-react";
import { GLOSSARY, type GlossaryKey } from "../utils/glossary";

interface InfoTipProps {
  glossaryKey?: GlossaryKey;
  title?: string;
  text?: string;
}

export function InfoTip({ glossaryKey, title, text }: InfoTipProps) {
  const [open, setOpen] = useState(false);
  const entry = glossaryKey ? GLOSSARY[glossaryKey] : null;
  const heading = title ?? entry?.friendlyLabel ?? "More info";
  const body = text ?? entry?.explanation ?? "";

  if (!body) return null;

  return (
    <span className="relative inline-flex items-center align-middle">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setOpen(false)}
        aria-label={`Explain ${heading}`}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-400"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 z-40 mb-2 w-64 -translate-x-1/2 rounded-xl border border-slate-200 bg-slate-900 p-3 text-left text-xs leading-relaxed text-white shadow-xl"
        >
          <span className="block font-bold text-blue-200">{heading}</span>
          <span className="mt-1 block text-slate-100">{body}</span>
        </span>
      )}
    </span>
  );
}
