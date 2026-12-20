import { useMemo, useState } from "react";
import { Clock, Search } from "lucide-react";

export interface FriendlyTimezoneOption {
  iana: string;
  label: string;
  regionHint: string;
}

export const FRIENDLY_TIMEZONE_OPTIONS: FriendlyTimezoneOption[] = [
  { iana: "UTC", label: "Universal Time (UTC)", regionHint: "Standard internet & server logs" },
  { iana: "Asia/Kolkata", label: "India — Asia/Kolkata", regionHint: "IST (UTC+05:30)" },
  { iana: "Europe/London", label: "London — Europe/London", regionHint: "GMT / BST" },
  { iana: "America/New_York", label: "New York — America/New_York", regionHint: "US Eastern Time" },
  { iana: "America/Chicago", label: "Chicago — America/Chicago", regionHint: "US Central Time" },
  { iana: "America/Denver", label: "Denver — America/Denver", regionHint: "US Mountain Time" },
  { iana: "America/Los_Angeles", label: "Los Angeles — America/Los_Angeles", regionHint: "US Pacific Time" },
  { iana: "Europe/Berlin", label: "Berlin — Europe/Berlin", regionHint: "Central European Time" },
  { iana: "Europe/Paris", label: "Paris — Europe/Paris", regionHint: "Central European Time" },
  { iana: "Asia/Dubai", label: "Dubai — Asia/Dubai", regionHint: "Gulf Standard Time (UTC+04:00)" },
  { iana: "Asia/Singapore", label: "Singapore — Asia/Singapore", regionHint: "UTC+08:00" },
  { iana: "Asia/Tokyo", label: "Tokyo — Asia/Tokyo", regionHint: "Japan Standard Time (UTC+09:00)" },
  { iana: "Australia/Sydney", label: "Sydney — Australia/Sydney", regionHint: "Australian Eastern Time" },
];

export function detectBrowserTimezone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && FRIENDLY_TIMEZONE_OPTIONS.some((o) => o.iana === resolved)) {
      return resolved;
    }
    // Map legacy Asia/Calcutta to Asia/Kolkata
    if (resolved === "Asia/Calcutta") {
      return "Asia/Kolkata";
    }
    return resolved || "UTC";
  } catch {
    return "UTC";
  }
}

interface TimezonePickerProps {
  value: string;
  onChange: (tz: string) => void;
  suggestedValue?: string | null;
  availableTimezones?: string[];
  allowEmpty?: boolean;
  emptyLabel?: string;
}

export function TimezonePicker({
  value,
  onChange,
  suggestedValue,
  availableTimezones,
  allowEmpty = false,
  emptyLabel = "Choose which clock was used…",
}: TimezonePickerProps) {
  const [query, setQuery] = useState("");

  const options = useMemo(() => {
    const map = new Map<string, FriendlyTimezoneOption>();
    for (const opt of FRIENDLY_TIMEZONE_OPTIONS) {
      map.set(opt.iana, opt);
    }
    if (availableTimezones) {
      for (const tz of availableTimezones) {
        if (!map.has(tz)) {
          map.set(tz, { iana: tz, label: tz, regionHint: "IANA Timezone" });
        }
      }
    }
    if (suggestedValue && !map.has(suggestedValue)) {
      map.set(suggestedValue, {
        iana: suggestedValue,
        label: suggestedValue,
        regionHint: "Suggested",
      });
    }
    const q = query.trim().toLowerCase();
    return Array.from(map.values()).filter(
      (item) =>
        !q ||
        item.iana.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.regionHint.toLowerCase().includes(q)
    );
  }, [availableTimezones, suggestedValue, query]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search city, country, or timezone (e.g. India, London, New York)…"
          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
        />
      </div>

      <div className="relative">
        <Clock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-teal-600" />
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm font-medium text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-100"
        >
          {allowEmpty && <option value="">— {emptyLabel} —</option>}
          {options.map((opt) => (
            <option key={opt.iana} value={opt.iana}>
              {opt.label} ({opt.regionHint})
              {suggestedValue === opt.iana ? " ★ Recommended" : ""}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
