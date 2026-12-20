export type GlossaryKey =
  | "field_mapping"
  | "timestamp_normalization"
  | "timezone"
  | "quarantined_records"
  | "entity_correlation"
  | "findings"
  | "sha256"
  | "duplicate_candidate";

export interface GlossaryEntry {
  key: GlossaryKey;
  technicalTerm: string;
  friendlyLabel: string;
  explanation: string;
}

export const GLOSSARY: Record<GlossaryKey, GlossaryEntry> = {
  field_mapping: {
    key: "field_mapping",
    technicalTerm: "Field mapping",
    friendlyLabel: "What each column means",
    explanation:
      "Telling CaseChronicle which column holds the date, who did it, and what happened so different file layouts fit on one timeline.",
  },
  timestamp_normalization: {
    key: "timestamp_normalization",
    technicalTerm: "Timestamp normalization",
    friendlyLabel: "Putting all times on one clock",
    explanation:
      "Converting dates from different formats and timezones into one shared UTC clock so events appear in true chronological order.",
  },
  timezone: {
    key: "timezone",
    technicalTerm: "Timezone",
    friendlyLabel: "Which clock was used",
    explanation:
      "The local region clock used when the file was created (such as India IST or New York EST), needed whenever dates do not carry an offset.",
  },
  quarantined_records: {
    key: "quarantined_records",
    technicalTerm: "Quarantined records",
    friendlyLabel: "Records to double-check",
    explanation:
      "Rows with missing, unreadable, or ambiguous dates that are set aside safely for your review instead of being silently deleted.",
  },
  entity_correlation: {
    key: "entity_correlation",
    technicalTerm: "Entity correlation",
    friendlyLabel: "Shared details and connections",
    explanation:
      "Exact matching accounts, IP addresses, devices, or transaction IDs that appear across multiple events; helpful leads, never proof of identity.",
  },
  findings: {
    key: "findings",
    technicalTerm: "Findings",
    friendlyLabel: "Things to review",
    explanation:
      "Notable patterns, repeated events, shared details, or date issues flagged automatically with an exact explanation for your review.",
  },
  sha256: {
    key: "sha256",
    technicalTerm: "SHA-256",
    friendlyLabel: "File fingerprint",
    explanation:
      "A unique 64-character digital fingerprint calculated from your exact uploaded file so we can tell if even one character ever changes.",
  },
  duplicate_candidate: {
    key: "duplicate_candidate",
    technicalTerm: "Duplicate candidate",
    friendlyLabel: "Possible repeated event",
    explanation:
      "Records that share the same timestamp, activity, and details; flagged for your review without ever deleting the original entries.",
  },
};

export function getTermLabel(key: GlossaryKey, isExpert: boolean): string {
  const entry = GLOSSARY[key];
  return isExpert ? entry.technicalTerm : entry.friendlyLabel;
}
