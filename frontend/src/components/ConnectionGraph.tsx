import { useMemo, useState } from "react";
import { GitBranch, Info } from "lucide-react";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import type { ConnectionGraphResponse, GraphNode } from "../types/visuals";

interface ConnectionGraphProps {
  graph: ConnectionGraphResponse | null;
  loading: boolean;
  onSelectEntity: (entityId: string) => void;
  onShowMore: () => void;
}

const NODE_COLORS: Record<string, { fill: string; stroke: string; badge: string }> = {
  user: { fill: "#eff6ff", stroke: "#2563eb", badge: "Account" },
  ip: { fill: "#ecfeff", stroke: "#0891b2", badge: "IP Address" },
  device: { fill: "#f5f3ff", stroke: "#7c3aed", badge: "Device" },
  transaction: { fill: "#fff1f2", stroke: "#e11d48", badge: "Transaction" },
  target: { fill: "#f0fdf4", stroke: "#16a34a", badge: "Destination" },
};

export function ConnectionGraph({
  graph,
  loading,
  onSelectEntity,
  onShowMore,
}: ConnectionGraphProps) {
  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null);

  const layout = useMemo(() => {
    if (!graph || graph.nodes.length === 0) {
      return { positions: new Map<string, { x: number; y: number; r: number }>(), height: 260 };
    }

    const leftNodes = graph.nodes.filter((n) => n.column_bucket === "left");
    const midNodes = graph.nodes.filter((n) => n.column_bucket === "middle");
    const rightNodes = graph.nodes.filter((n) => n.column_bucket === "right");

    const maxRows = Math.max(leftNodes.length, midNodes.length, rightNodes.length, 1);
    const height = Math.max(300, maxRows * 56 + 60);

    const pos = new Map<string, { x: number; y: number; r: number }>();

    function placeColumn(list: GraphNode[], x: number) {
      const step = (height - 60) / Math.max(1, list.length);
      list.forEach((node, idx) => {
        const y = 38 + step * idx + step / 2;
        const r = Math.min(20, Math.max(9, 8 + Math.sqrt(node.event_count) * 2.5));
        pos.set(node.id, { x, y, r });
      });
    }

    placeColumn(leftNodes, 150);
    placeColumn(midNodes, 440);
    placeColumn(rightNodes, 730);

    return { positions: pos, height };
  }, [graph]);

  return (
    <Card
      title="Visual Connection Map"
      subtitle="See which accounts, IP addresses, devices, and transactions appear together in your events"
    >
      {/* Always visible honesty notice */}
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs font-semibold text-indigo-900">
        <Info className="h-4 w-4 shrink-0 text-indigo-600" />
        <span>
          {graph?.disclaimer ?? "Connections show shared details, not proof of identity."}
        </span>
      </div>

      {!graph || graph.nodes.length === 0 ? (
        <EmptyState
          icon={<GitBranch className="h-5 w-5" />}
          title="No connections mapped yet"
          description="Click 'Find Connections & Insights' below to build the connection map from your imported events."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50/40 p-2">
            <svg
              viewBox={`0 0 880 ${layout.height}`}
              className="w-full min-w-[660px]"
              role="img"
              aria-label="Deterministic connection graph between accounts, IP addresses, devices, and transactions"
            >
              {/* Column headings */}
              <text x="150" y="20" textAnchor="middle" className="fill-slate-500 text-[11px] font-bold">
                ACCOUNTS
              </text>
              <text x="440" y="20" textAnchor="middle" className="fill-slate-500 text-[11px] font-bold">
                IP ADDRESSES
              </text>
              <text x="730" y="20" textAnchor="middle" className="fill-slate-500 text-[11px] font-bold">
                DEVICES &amp; TRANSACTIONS
              </text>

              {/* Edges */}
              {graph.edges.map((edge, idx) => {
                const a = layout.positions.get(edge.source_id);
                const b = layout.positions.get(edge.target_id);
                if (!a || !b) return null;
                const strokeWidth = Math.min(5, Math.max(1.2, edge.weight * 0.8));
                return (
                  <line
                    key={`${edge.source_id}-${edge.target_id}-${idx}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={edge.cross_source ? "#0d9488" : "#cbd5e1"}
                    strokeWidth={strokeWidth}
                    strokeDasharray={edge.cross_source ? undefined : "4 3"}
                    strokeOpacity={0.75}
                  />
                );
              })}

              {/* Nodes */}
              {graph.nodes.map((node) => {
                const p = layout.positions.get(node.id);
                if (!p) return null;
                const colors = NODE_COLORS[node.entity_type] ?? {
                  fill: "#f8fafc",
                  stroke: "#475569",
                  badge: node.entity_type,
                };
                const shortLabel =
                  node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label;
                return (
                  <g
                    key={node.id}
                    className="cursor-pointer"
                    onClick={() => onSelectEntity(node.id)}
                    onMouseEnter={() => setHoveredNode(node)}
                    onMouseLeave={() => setHoveredNode(null)}
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={p.r}
                      fill={colors.fill}
                      stroke={colors.stroke}
                      strokeWidth={node.source_file_count >= 2 ? 3 : 2}
                    />
                    <text
                      x={p.x}
                      y={p.y + p.r + 13}
                      textAnchor="middle"
                      className="fill-slate-800 text-[10px] font-semibold"
                    >
                      {shortLabel} ({node.event_count})
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div>
              {hoveredNode ? (
                <span>
                  <strong className="text-slate-900">{hoveredNode.label}</strong>{" "}
                  ({hoveredNode.entity_type}) · {hoveredNode.event_count} event(s) across{" "}
                  {hoveredNode.source_file_count} file(s). Click node to view all linked events.
                </span>
              ) : (
                <span>
                  Solid teal lines appear across 2+ files. Click any circle to open its full event list.
                </span>
              )}
            </div>

            {graph.has_more && (
              <button
                type="button"
                onClick={onShowMore}
                disabled={loading}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
              >
                Show More ({graph.returned_nodes} of {graph.total_nodes})
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
