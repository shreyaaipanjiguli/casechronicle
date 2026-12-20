import { BookOpen, Clock, Eye, User } from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { StatusPill } from "./StatusPill";
import type { CaseStoryResponse } from "../types/visuals";
import { formatUtcTimestamp } from "../utils/formatters";

interface StoryViewProps {
  story: CaseStoryResponse | null;
  onInspectEvent: (eventId: string) => void;
}

export function StoryView({ story, onInspectEvent }: StoryViewProps) {
  return (
    <Card
      title="What Happened (Activity Summary)"
      subtitle="Plain-English session summaries generated directly from timestamps and exact records—no AI guessing"
    >
      {!story || story.sessions.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No activity sessions summarized yet"
          description="Import records into your timeline to see clear session-by-session summaries grouped by account."
        />
      ) : (
        <div className="space-y-4">
          <div className="space-y-3">
            {story.sessions.map((session, idx) => (
              <div
                key={`${session.account_label}-${idx}`}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 transition hover:border-indigo-200 hover:bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                      <User className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-xs font-bold text-slate-900">
                      {session.account_label}
                    </span>
                    <StatusPill
                      label={`${session.event_count} event${session.event_count === 1 ? "" : "s"}`}
                      tone="info"
                    />
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                    <Clock className="h-3 w-3" />
                    {formatUtcTimestamp(session.start_utc)}
                  </span>
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-slate-800">
                  {session.sentence}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500">
                    Supporting records:
                  </span>
                  {session.event_ids.slice(0, 6).map((evId, evIdx) => (
                    <button
                      key={evId}
                      type="button"
                      onClick={() => onInspectEvent(evId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50"
                    >
                      <Eye className="h-3 w-3" />
                      <span>Record {evIdx + 1}</span>
                    </button>
                  ))}
                  {session.event_ids.length > 6 && (
                    <span className="text-[11px] text-slate-500">
                      +{session.event_ids.length - 6} more
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-500">{story.methodology_note}</p>
        </div>
      )}
    </Card>
  );
}
