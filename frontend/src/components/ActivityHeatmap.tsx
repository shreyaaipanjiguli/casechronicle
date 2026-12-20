import { useMemo, useState } from "react";
import { Calendar } from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import type { HeatmapCell } from "../types/visuals";

interface ActivityHeatmapProps {
  cells: HeatmapCell[];
}

export function ActivityHeatmap({ cells }: ActivityHeatmapProps) {
  const [hovered, setHovered] = useState<{ date: string; hour: number; count: number } | null>(
    null
  );

  const { dates, lookup, maxCount } = useMemo(() => {
    const dateSet = new Set<string>();
    const map = new Map<string, number>();
    let max = 0;
    for (const c of cells) {
      dateSet.add(c.date);
      map.set(`${c.date}|${c.hour}`, c.count);
      if (c.count > max) max = c.count;
    }
    return {
      dates: Array.from(dateSet).sort(),
      lookup: map,
      maxCount: max || 1,
    };
  }, [cells]);

  function getCellColor(count: number): string {
    if (count === 0) return "bg-slate-100";
    const ratio = count / maxCount;
    if (ratio >= 0.75) return "bg-indigo-700";
    if (ratio >= 0.5) return "bg-indigo-500";
    if (ratio >= 0.25) return "bg-blue-400";
    return "bg-blue-200";
  }

  return (
    <Card
      title="Activity by Date & Hour (UTC)"
      subtitle="Darker squares show hours with higher recorded activity"
    >
      {dates.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-5 w-5" />}
          title="No activity hours recorded yet"
          description="Once events are imported onto your timeline, this grid highlights which hours of each day were busiest."
        />
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto">
            <div className="min-w-[600px]">
              {/* Hour header */}
              <div className="mb-1.5 flex items-center gap-1 pl-24">
                {Array.from({ length: 24 }, (_, hr) => (
                  <div
                    key={hr}
                    className="flex-1 text-center font-mono text-[10px] text-slate-400"
                  >
                    {hr % 3 === 0 ? String(hr).padStart(2, "0") : ""}
                  </div>
                ))}
              </div>

              {/* Date rows */}
              <div className="space-y-1.5">
                {dates.map((date) => (
                  <div key={date} className="flex items-center gap-1">
                    <div className="w-24 shrink-0 pr-2 font-mono text-xs text-slate-600">
                      {date}
                    </div>
                    {Array.from({ length: 24 }, (_, hr) => {
                      const count = lookup.get(`${date}|${hr}`) ?? 0;
                      return (
                        <div
                          key={hr}
                          onMouseEnter={() => setHovered({ date, hour: hr, count })}
                          onMouseLeave={() => setHovered(null)}
                          title={`${date} ${String(hr).padStart(2, "0")}:00 UTC — ${count} event(s)`}
                          className={`h-6 flex-1 rounded transition hover:ring-2 hover:ring-indigo-400 ${getCellColor(count)}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              {hovered
                ? `${hovered.date} at ${String(hovered.hour).padStart(2, "0")}:00–${String(hovered.hour).padStart(2, "0")}:59 UTC: ${hovered.count} event(s)`
                : "Hover any cell to see exact hourly counts."}
            </span>
            <div className="flex items-center gap-1.5 text-[11px]">
              <span>Less</span>
              <span className="h-3 w-3 rounded bg-slate-100" />
              <span className="h-3 w-3 rounded bg-blue-200" />
              <span className="h-3 w-3 rounded bg-blue-400" />
              <span className="h-3 w-3 rounded bg-indigo-500" />
              <span className="h-3 w-3 rounded bg-indigo-700" />
              <span>More</span>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
