import { useMemo, useRef, useState, type MouseEvent } from "react";
import {
  Clock,
  Star,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
  Layers,
} from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import type {
  GroupByMode,
  SwimlaneEventPoint,
  TimelineOverviewResponse,
} from "../types/visuals";
import {
  formatTimestampInTimeZone,
  formatUtcTimestamp,
  parseUtcDate,
} from "../utils/formatters";

interface SwimlaneTimelineProps {
  overview: TimelineOverviewResponse | null;
  groupBy: GroupByMode;
  bookmarkedEventIds?: Set<string>;
  onChangeGroupBy: (next: GroupByMode) => void;
  onInspectEvent: (eventId: string) => void;
  onToggleBookmark?: (eventId: string) => void;
  onOpenFiles?: () => void;
}

function getEventColor(eventType: string | null): {
  fill: string;
  label: string;
} {
  const t = (eventType || "").toLowerCase();
  if (t.includes("login") || t.includes("logout") || t.includes("auth")) {
    return { fill: "#2563eb", label: "Login / Session" };
  }
  if (t.includes("download") || t.includes("export")) {
    return { fill: "#7c3aed", label: "Download" };
  }
  if (t.includes("file") || t.includes("access")) {
    return { fill: "#0d9488", label: "File Access" };
  }
  if (t.includes("transaction") || t.includes("payment") || t.includes("wire")) {
    return { fill: "#e11d48", label: "Transaction" };
  }
  if (t.includes("network") || t.includes("connect") || t.includes("http")) {
    return { fill: "#0284c7", label: "Network" };
  }
  return { fill: "#64748b", label: "Other" };
}

export function SwimlaneTimeline({
  overview,
  groupBy,
  bookmarkedEventIds,
  onChangeGroupBy,
  onInspectEvent,
  onToggleBookmark,
  onOpenFiles,
}: SwimlaneTimelineProps) {
  const [useLocalTz, setUseLocalTz] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [selectedPoint, setSelectedPoint] = useState<SwimlaneEventPoint | null>(null);
  const [hovered, setHovered] = useState<SwimlaneEventPoint | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ active: boolean; startX: number; startScroll: number }>({
    active: false,
    startX: 0,
    startScroll: 0,
  });

  const bounds = useMemo(() => {
    if (!overview?.earliest_utc || !overview?.latest_utc) {
      return { minMs: 0, maxMs: 1 };
    }
    const min = parseUtcDate(overview.earliest_utc)?.getTime() ?? 0;
    const max = parseUtcDate(overview.latest_utc)?.getTime() ?? min + 1;
    const pad = Math.max(60_000, Math.round((max - min) * 0.04));
    return { minMs: min - pad, maxMs: max + pad };
  }, [overview]);

  function toPct(iso: string): number {
    const ms = parseUtcDate(iso)?.getTime() ?? bounds.minMs;
    const span = Math.max(1, bounds.maxMs - bounds.minMs);
    return Math.min(98.5, Math.max(1.5, ((ms - bounds.minMs) / span) * 100));
  }

  function handleMouseDown(e: MouseEvent<HTMLDivElement>) {
    if (!scrollRef.current) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      startScroll: scrollRef.current.scrollLeft,
    };
  }

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    if (!dragState.current.active || !scrollRef.current) return;
    scrollRef.current.scrollLeft =
      dragState.current.startScroll - (e.clientX - dragState.current.startX);
  }

  function stopDrag() {
    dragState.current.active = false;
  }

  const ticks = useMemo(() => {
    if (!overview?.earliest_utc || !overview?.latest_utc) return [];
    const span = bounds.maxMs - bounds.minMs;
    const ratios = zoom >= 2 ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.33, 0.67, 1];
    return ratios.map((ratio) => {
      const iso = new Date(bounds.minMs + span * ratio).toISOString();
      const fullLabel = useLocalTz
        ? formatTimestampInTimeZone(iso, overview.case_timezone)
        : formatUtcTimestamp(iso);
      // Compact MM-DD HH:mm (+ tz tag on endpoints) prevents label collision at 1x zoom
      const compactMatch = fullLabel.match(/^(\d{4})-(\d{2}-\d{2}) (\d{2}:\d{2}):\d{2}\s*(.*)$/);
      const compact = compactMatch
        ? `${compactMatch[2]} ${compactMatch[3]}${
            ratio === 0 || ratio === 1 ? ` ${compactMatch[4].trim()}` : ""
          }`
        : fullLabel;
      return {
        pct: ratio * 100,
        label: compact.trim(),
        title: fullLabel,
      };
    });
  }, [bounds, overview, useLocalTz, zoom]);

  return (
    <Card
      title="Visual Swimlane Timeline"
      subtitle="See activity side-by-side by person, IP address, device, or file—and click any dot to inspect its untouched original record"
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
            {(
              [
                { id: "user", label: "Account" },
                { id: "ip", label: "IP" },
                { id: "device", label: "Device" },
                { id: "source", label: "File" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeGroupBy(opt.id)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  groupBy === opt.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setUseLocalTz((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Clock className="h-3.5 w-3.5 text-teal-600" />
            <span>
              {useLocalTz
                ? `Case Time (${overview?.case_timezone ?? "UTC"})`
                : "UTC Clock"}
            </span>
          </button>

          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
              disabled={zoom <= 1}
              className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-40"
              aria-label="Zoom out swimlane"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-xs font-semibold text-slate-700">
              {zoom}x
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, z + 0.5))}
              disabled={zoom >= 4}
              className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-40"
              aria-label="Zoom in swimlane"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      }
    >
      {!overview || overview.lanes.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title="No timeline events to chart yet"
          description="Upload a CSV or JSON file and finish Quick Import to see your chronological swimlanes here."
          action={
            onOpenFiles ? (
              <button
                type="button"
                onClick={onOpenFiles}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Go to Uploaded Files
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {overview.is_truncated && overview.truncation_note && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{overview.truncation_note}</span>
            </div>
          )}

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
            {[
              { color: "#2563eb", label: "Login / Logout" },
              { color: "#0284c7", label: "Network" },
              { color: "#0d9488", label: "File Access" },
              { color: "#7c3aed", label: "Download" },
              { color: "#e11d48", label: "Transaction" },
            ].map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span>{item.label}</span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border-2 border-amber-500 bg-white" />
              <span>Possible repeat</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-slate-200/80" />
              <span>Quiet gap (60m+)</span>
            </span>
          </div>

          <div className="flex min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {/* Fixed Lane Labels Column */}
            <div className="w-28 shrink-0 border-r border-slate-200 bg-slate-50/70 sm:w-44">
              <div className="flex h-10 items-center border-b border-slate-200 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Lane ({overview.lanes.length})
              </div>
              {overview.lanes.map((lane) => (
                <div
                  key={lane.lane_key}
                  className="flex h-12 items-center justify-between border-b border-slate-100 px-3 text-xs last:border-b-0"
                  title={lane.lane_label}
                >
                  <span className="truncate font-semibold text-slate-800">
                    {lane.lane_label}
                  </span>
                  <span className="ml-2 shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    {lane.event_count}
                  </span>
                </div>
              ))}
            </div>

            {/* Scrollable & Zoomable Horizontal Timeline Canvas */}
            <div
              ref={scrollRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={stopDrag}
              onMouseLeave={stopDrag}
              className="flex-1 cursor-grab overflow-x-auto active:cursor-grabbing"
            >
              <div
                style={{ width: `${zoom * 100}%`, minWidth: "580px" }}
                className="relative"
              >
                {/* Time Axis Header */}
                <div className="relative h-10 border-b border-slate-200 bg-slate-50/40">
                  {ticks.map((tick, idx) => (
                    <div
                      key={idx}
                      title={tick.title}
                      style={{
                        left:
                          idx === 0
                            ? "8px"
                            : idx === ticks.length - 1
                              ? "calc(100% - 8px)"
                              : `${tick.pct}%`,
                        transform:
                          idx === 0
                            ? "translateX(0%)"
                            : idx === ticks.length - 1
                              ? "translateX(-100%)"
                              : "translateX(-50%)",
                      }}
                      className="absolute top-2.5 whitespace-nowrap font-mono text-[10px] text-slate-500"
                    >
                      {tick.label}
                    </div>
                  ))}
                </div>

                {/* Quiet gap background bands */}
                {overview.quiet_gaps.map((gap, gIdx) => {
                  const startPct = toPct(gap.start_utc);
                  const endPct = toPct(gap.end_utc);
                  return (
                    <div
                      key={gIdx}
                      title={`Quiet gap: ${gap.duration_minutes} minutes`}
                      style={{
                        left: `${startPct}%`,
                        width: `${Math.max(0.5, endPct - startPct)}%`,
                        top: "40px",
                        bottom: 0,
                      }}
                      className="pointer-events-none absolute bg-slate-100/75"
                    />
                  );
                })}

                {/* Lane Rows */}
                {overview.lanes.map((lane) => {
                  const sortedPts = [...lane.events].sort((a, b) =>
                    a.normalized_timestamp_utc.localeCompare(b.normalized_timestamp_utc)
                  );
                  let prevPct = -100;
                  let stackTier = 0;
                  const topOffsets = ["50%", "28%", "72%"];
                  return (
                    <div
                      key={lane.lane_key}
                      className="relative h-12 border-b border-slate-100 last:border-b-0"
                    >
                      <div className="absolute inset-x-3 top-1/2 h-px -translate-y-1/2 bg-slate-200/70" />
                      {sortedPts.map((pt) => {
                        const leftPct = toPct(pt.normalized_timestamp_utc);
                        if (Math.abs(leftPct - prevPct) < 2.4 / Math.max(1, zoom * 0.8)) {
                          stackTier = (stackTier + 1) % topOffsets.length;
                        } else {
                          stackTier = 0;
                        }
                        prevPct = leftPct;
                        const style = getEventColor(pt.event_type);
                        const isDup = Boolean(pt.duplicate_group_id);
                        return (
                          <button
                            key={pt.id}
                            type="button"
                            onClick={() => {
                              setSelectedPoint(pt);
                              onInspectEvent(pt.id);
                            }}
                            onMouseEnter={() => {
                              setHovered(pt);
                              setSelectedPoint(pt);
                            }}
                            onMouseLeave={() => setHovered(null)}
                            style={{
                              left: `${leftPct}%`,
                              top: topOffsets[stackTier],
                              backgroundColor: style.fill,
                            }}
                            aria-label={`${pt.event_type ?? "event"} at ${formatUtcTimestamp(pt.normalized_timestamp_utc)}`}
                            className={`absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full transition hover:z-20 hover:scale-125 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                              isDup
                                ? "ring-2 ring-amber-400 ring-offset-1"
                                : pt.is_cross_source
                                  ? "ring-2 ring-teal-300"
                                  : "ring-2 ring-white"
                            }`}
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hover Inspection & Quick Bookmark Bar */}
          <div className="min-h-[2.75rem] rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-700">
            {(hovered ?? selectedPoint) ? (
              (() => {
                const activePt = (hovered ?? selectedPoint)!;
                const isStarred = bookmarkedEventIds?.has(activePt.id) ?? false;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {activePt.event_type ?? "Activity"}
                      </span>
                      <span className="font-mono text-slate-600">
                        {useLocalTz
                          ? formatTimestampInTimeZone(
                              activePt.normalized_timestamp_utc,
                              overview.case_timezone
                            )
                          : formatUtcTimestamp(activePt.normalized_timestamp_utc)}
                      </span>
                      {activePt.actor_identifier && (
                        <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">
                          {activePt.actor_identifier}
                        </span>
                      )}
                      {activePt.source_ip && (
                        <span className="rounded bg-white px-2 py-0.5 font-mono ring-1 ring-slate-200">
                          {activePt.source_ip}
                        </span>
                      )}
                      {activePt.summary && (
                        <span className="text-slate-600">— {activePt.summary}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {onToggleBookmark && (
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(activePt.id)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                            isStarred
                              ? "border-amber-300 bg-amber-50 text-amber-800"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <Star
                            className={`h-3 w-3 ${isStarred ? "fill-amber-400 text-amber-500" : ""}`}
                          />
                          <span>{isStarred ? "Key Event" : "Star"}</span>
                        </button>
                      )}
                      <span className="text-[11px] font-semibold text-indigo-600">
                        Click dot to inspect ({activePt.source_filename} #{activePt.record_index})
                      </span>
                    </div>
                  </div>
                );
              })()
            ) : (
              <span className="text-slate-500">
                Hover over any colored dot to preview details or star as a Key Event, or click it to inspect the exact untouched row.
              </span>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
