export const COMMON_TIMEZONES: readonly string[] = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

export function parseUtcDate(isoString: string | null | undefined): Date | null {
  if (!isoString) return null;
  const trimmed = isoString.trim();
  if (!trimmed) return null;
  // Treat timezone-naive ISO datetime strings from APIs explicitly as UTC rather than browser-local time
  const hasExplicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const normalizedIso =
    !hasExplicitZone && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(trimmed)
      ? `${trimmed.replace(" ", "T")}Z`
      : trimmed;
  const parsed = new Date(normalizedIso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatUtcTimestamp(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  const parsed = parseUtcDate(isoString);
  if (!parsed) return isoString;
  return parsed.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
}

export function formatTimestampInTimeZone(
  isoString: string | null | undefined,
  timeZone: string = "UTC"
): string {
  if (!isoString) return "—";
  const parsed = parseUtcDate(isoString);
  if (!parsed) return isoString;
  if (!timeZone || timeZone === "UTC") {
    return formatUtcTimestamp(isoString);
  }
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZoneName: "short",
    });
    return formatter.format(parsed).replace(",", "");
  } catch {
    return formatUtcTimestamp(isoString);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
