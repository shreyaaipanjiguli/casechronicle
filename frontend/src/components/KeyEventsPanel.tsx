import { useCallback, useEffect, useState } from "react";
import { Eye, Loader2, Save, Star, Trash2 } from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { RawEventInspectorModal } from "./RawEventInspectorModal";
import { extractApiError } from "../services/apiClient";
import {
  deleteBookmark,
  listBookmarks,
  upsertBookmark,
  type BookmarkItem,
} from "../services/toolsService";
import { formatUtcTimestamp } from "../utils/formatters";

interface KeyEventsPanelProps {
  caseId: string;
  onBookmarksChanged?: () => Promise<void>;
  onOpenTimeline?: () => void;
}

export function KeyEventsPanel({
  caseId,
  onBookmarksChanged,
  onOpenTimeline,
}: KeyEventsPanelProps) {
  const [items, setItems] = useState<BookmarkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [inspectingEventId, setInspectingEventId] = useState<string | null>(
    null
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listBookmarks(caseId);
      setItems(data);
      const next: Record<string, string> = {};
      for (const item of data) {
        next[item.event_id] = item.note ?? "";
      }
      setNotesDraft(next);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveNote(eventId: string) {
    setSavingId(eventId);
    setError(null);
    try {
      await upsertBookmark(caseId, eventId, notesDraft[eventId] ?? "");
      await load();
      if (onBookmarksChanged) await onBookmarksChanged();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSavingId(null);
    }
  }

  async function handleRemove(eventId: string) {
    setSavingId(eventId);
    setError(null);
    try {
      await deleteBookmark(caseId, eventId);
      await load();
      if (onBookmarksChanged) await onBookmarksChanged();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSavingId(null);
    }
  }

  return (
    <Card
      title="Key Events"
      subtitle="Important moments you starred from your timeline or swimlane—automatically included in PDF reports"
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-xs text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
          <span>Loading bookmarked key events…</span>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Star className="h-6 w-6 text-amber-500" />}
          title="No key events starred yet"
          description="Click the star button on any event in your Timeline to keep track of key moments and add notes for your report."
          action={
            onOpenTimeline ? (
              <button
                type="button"
                onClick={onOpenTimeline}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Open Timeline
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-amber-200/80 bg-amber-50/30 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                    <span className="font-mono text-xs font-bold text-indigo-700">
                      {formatUtcTimestamp(item.normalized_timestamp_utc)}
                    </span>
                    <span className="rounded-lg bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                      {item.event_type ?? "Activity"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    {item.actor_identifier && (
                      <span className="mr-3">Account: <strong>{item.actor_identifier}</strong></span>
                    )}
                    {item.source_ip && (
                      <span className="mr-3">IP: <strong className="font-mono">{item.source_ip}</strong></span>
                    )}
                    <span>
                      Source: {item.source_filename} (Row #{item.record_index})
                    </span>
                  </p>
                  {item.summary && (
                    <p className="mt-1 text-sm text-slate-800">{item.summary}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectingEventId(item.event_id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Original Record</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingId === item.event_id}
                    onClick={() => void handleRemove(item.event_id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={notesDraft[item.event_id] ?? ""}
                  onChange={(e) =>
                    setNotesDraft((prev) => ({
                      ...prev,
                      [item.event_id]: e.target.value,
                    }))
                  }
                  placeholder="Why is this event important? Write an investigator note…"
                  className="min-w-[240px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingId === item.event_id}
                  onClick={() => void handleSaveNote(item.event_id)}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Note</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <RawEventInspectorModal
        eventId={inspectingEventId}
        caseId={caseId}
        onClose={() => setInspectingEventId(null)}
      />
    </Card>
  );
}
