import { extractApiError } from "../services/apiClient";

export interface FriendlyErrorMessage {
  headline: string;
  explanation: string;
  suggestedFix: string;
  technicalDetail?: string;
}

export function toFriendlyError(err: unknown): FriendlyErrorMessage {
  const raw = typeof err === "string" ? err : extractApiError(err).message;
  const lower = raw.toLowerCase();

  if (lower.includes("network") || lower.includes("reach backend") || lower.includes("econnrefused")) {
    return {
      headline: "Could not reach the CaseChronicle server",
      explanation:
        "The page could not talk to the local backend service that reads files and stores your investigation.",
      suggestedFix:
        "Make sure the backend server is running on port 8000, wait a few seconds, and click retry.",
      technicalDetail: raw,
    };
  }

  if (lower.includes("timezone") || lower.includes("naive timestamp")) {
    return {
      headline: "We need to know which clock (timezone) this file used",
      explanation:
        "Some dates in your file do not include a timezone offset, and CaseChronicle never guesses a timezone silently.",
      suggestedFix:
        "Pick the city or timezone where these records were created (for example, India — Asia/Kolkata or UTC) and try again.",
      technicalDetail: raw,
    };
  }

  if (lower.includes("unix")) {
    return {
      headline: "Please confirm how to read the numeric dates",
      explanation:
        "This file stores dates as numbers instead of text, so we want you to confirm whether they count seconds or milliseconds.",
      suggestedFix:
        "Choose Unix seconds or Unix milliseconds in the format question and continue.",
      technicalDetail: raw,
    };
  }

  if (lower.includes("unsupported") || lower.includes(".csv") || lower.includes(".json")) {
    return {
      headline: "This file format is not supported yet",
      explanation:
        "The selected file does not match one of the readable digital log formats.",
      suggestedFix:
        "Upload a CSV, TSV, JSON, or JSON Lines file exported from your system.",
      technicalDetail: raw,
    };
  }

  if (lower.includes("exceed") && lower.includes("mb")) {
    return {
      headline: "This file is larger than 10 MB",
      explanation:
        "CaseChronicle caps individual uploads at 10 MB so browser previews and reports stay fast.",
      suggestedFix:
        "Split the export into smaller date ranges or files under 10 MB and upload them together.",
      technicalDetail: raw,
    };
  }

  if (lower.includes("empty") || lower.includes("no records")) {
    return {
      headline: "This file appears to be empty",
      explanation:
        "CaseChronicle opened the file safely, but did not find any rows of activity inside.",
      suggestedFix:
        "Check that you exported rows (not just column headers) and upload the updated file.",
      technicalDetail: raw,
    };
  }

  return {
    headline: "Something needs a quick check",
    explanation: raw,
    suggestedFix:
      "Review the highlighted details above or switch to Customize / Expert Mode for the exact message.",
    technicalDetail: raw,
  };
}
