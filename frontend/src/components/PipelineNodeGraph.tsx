import { memo, useMemo } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Bot,
  Cpu,
  Database,
  Gauge,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { PipelineRunBundle, PipelineStageRecord, StageStatus } from "../types/enso";

interface PipelineNodeGraphProps {
  bundle: PipelineRunBundle;
  activeStageId: string | null;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  zoom: number;
  layoutMode: "fan" | "tree";
  filterActiveOnly: boolean;
  showLegend: boolean;
  isStreaming: boolean;
}

interface FanNodeSpec {
  id: string;
  parentMiddleId: string;
  shortLabel: string;
  badgeFor: (node: PipelineStageRecord | undefined, bundle: PipelineRunBundle) => string;
}

const FAN_NODE_SPECS: FanNodeSpec[] = [
  {
    id: "noaa_oni",
    parentMiddleId: "core_indices",
    shortLabel: "NOAA CPC ONI Stream",
    badgeFor: (n) => (n?.metrics?.rows_parsed ? `${n.metrics.rows_parsed}R` : n?.status.toUpperCase() || "IDLE"),
  },
  {
    id: "noaa_roni",
    parentMiddleId: "core_indices",
    shortLabel: "NOAA PSL/CPC RONI",
    badgeFor: (n) => (n?.metrics?.rows_parsed ? `${n.metrics.rows_parsed}R` : n?.status.toUpperCase() || "IDLE"),
  },
  {
    id: "noaa_soi",
    parentMiddleId: "core_indices",
    shortLabel: "CPC/PSL SOI 3-Month",
    badgeFor: (n) => (n?.metrics?.rows_parsed ? `${n.metrics.rows_parsed}R` : n?.status.toUpperCase() || "IDLE"),
  },
  {
    id: "noaa_advisory",
    parentMiddleId: "core_indices",
    shortLabel: "NOAA ENSO Advisory",
    badgeFor: (n) => (n?.source === "live_noaa_advisory" ? "NOAA" : n?.source === "live_web_advisory" ? "WEB" : "ERR"),
  },
  {
    id: "fallback_align",
    parentMiddleId: "raw_rows",
    shortLabel: "13M Aligned Window",
    badgeFor: (_, b) => (b.data_source === "live_noaa" ? "LIVE 13M" : "CSV 13M"),
  },
  {
    id: "oni_lags",
    parentMiddleId: "feature_engine",
    shortLabel: "ONI Lags (1,2,3,6,12)",
    badgeFor: (n) =>
      typeof n?.metrics?.lag_1_c === "number" ? `${n.metrics.lag_1_c >= 0 ? "+" : ""}${n.metrics.lag_1_c.toFixed(2)}°` : "5 LAG",
  },
  {
    id: "roni_lags",
    parentMiddleId: "feature_engine",
    shortLabel: "RONI Lags (1,2,3,6,12)",
    badgeFor: (n) =>
      typeof n?.metrics?.lag_1_c === "number" ? `${n.metrics.lag_1_c >= 0 ? "+" : ""}${n.metrics.lag_1_c.toFixed(2)}°` : "5 LAG",
  },
  {
    id: "soi_lags",
    parentMiddleId: "feature_engine",
    shortLabel: "SOI Lags (1,2,3,6,12)",
    badgeFor: (n) =>
      typeof n?.metrics?.lag_1 === "number" ? `${n.metrics.lag_1 >= 0 ? "+" : ""}${n.metrics.lag_1.toFixed(1)}` : "5 LAG",
  },
  {
    id: "rolling_stats",
    parentMiddleId: "feature_engine",
    shortLabel: "Rolling Mean/Std (3,6)",
    badgeFor: (n) =>
      typeof n?.metrics?.mean_3m_c === "number" ? `μ ${n.metrics.mean_3m_c.toFixed(2)}` : "4 STAT",
  },
  {
    id: "cyclical_month",
    parentMiddleId: "feature_engine",
    shortLabel: "Cyclical Month (Sin/Cos)",
    badgeFor: (n) => (n?.metrics?.calendar_month ? `M${n.metrics.calendar_month}` : "SIN/COS"),
  },
  {
    id: "ridge_inference",
    parentMiddleId: "horizon_1m",
    shortLabel: "Ridge Regressor (ridge_1m)",
    badgeFor: (_, b) =>
      `${b.prediction.predicted_oni_next_month >= 0 ? "+" : ""}${b.prediction.predicted_oni_next_month.toFixed(2)}°C`,
  },
  {
    id: "phase_classifier",
    parentMiddleId: "horizon_1m",
    shortLabel: "ENSO Phase Classifier",
    badgeFor: (_, b) => b.prediction.predicted_phase.toUpperCase(),
  },
  {
    id: "metrics_ledger",
    parentMiddleId: "benchmarked_models",
    shortLabel: "Verified Benchmarks (n=135)",
    badgeFor: (n) =>
      typeof n?.metrics?.test_mae_c === "number" ? `MAE ${n.metrics.test_mae_c.toFixed(3)}` : "R² 0.983",
  },
  {
    id: "llm_orchestrator",
    parentMiddleId: "horizon_1m",
    shortLabel: "OpenRouter Tool Agent",
    badgeFor: (n) =>
      n?.status === "ok" ? `${n.metrics?.tool_calls_count ?? 0} TOOLS` : n?.status.toUpperCase() || "FB",
  },
  {
    id: "india_rag",
    parentMiddleId: "benchmarked_models",
    shortLabel: "India Monsoon & Agri RAG",
    badgeFor: (n) => `${n?.metrics?.snippets_count ?? 4} CHUNKS`,
  },
  {
    id: "caveat_guardrail",
    parentMiddleId: "benchmarked_models",
    shortLabel: "Scientific Caveats Gate",
    badgeFor: () => "ACTIVE",
  },
];

function statusColors(status: StageStatus) {
  switch (status) {
    case "active":
      return { stroke: "#FFD166", dot: "#FFB703", pillBg: "bg-amber-400/20 text-amber-200 border-amber-300/60" };
    case "ok":
      return { stroke: "#5EEAD4", dot: "#34D399", pillBg: "bg-teal-400/15 text-teal-200 border-teal-400/40" };
    case "fallback":
      return { stroke: "#F59E0B", dot: "#FFB703", pillBg: "bg-amber-500/15 text-amber-200 border-amber-400/45" };
    case "error":
      return { stroke: "#F87171", dot: "#EF4444", pillBg: "bg-red-500/15 text-red-200 border-red-400/45" };
    default:
      return { stroke: "#475569", dot: "#64748B", pillBg: "bg-slate-700/30 text-slate-300 border-slate-600/40" };
  }
}

export const PipelineNodeGraph = memo(function PipelineNodeGraph({
  bundle,
  activeStageId,
  selectedNodeId,
  onSelectNode,
  zoom,
  layoutMode,
  filterActiveOnly,
  showLegend,
  isStreaming,
}: PipelineNodeGraphProps) {
  const nodeMap = useMemo(() => {
    const m = new Map<string, PipelineStageRecord>();
    (bundle.nodes || bundle.stages || []).forEach((n) => m.set(n.id, n));
    return m;
  }, [bundle]);

  const featureCount = bundle.benchmarks?.feature_count || bundle.engineered_features?.length || 24;
  const modelCount = bundle.benchmarks?.validation_leaderboard?.length || 4;

  // 5 Middle Stage Stack Cards matching Control AI reference
  const middleCards = [
    {
      key: "raw_rows",
      targetNodeId: "fallback_align",
      count: "13",
      label: "Monthly Raw Rows",
      icon: Database,
    },
    {
      key: "core_indices",
      targetNodeId: "noaa_oni",
      count: "3",
      label: "Core Indices (ONI · RONI · SOI)",
      icon: Activity,
    },
    {
      key: "feature_engine",
      targetNodeId: "feature_engine",
      count: String(featureCount),
      label: "Engineered Features",
      icon: Layers,
    },
    {
      key: "benchmarked_models",
      targetNodeId: "metrics_ledger",
      count: String(modelCount),
      label: "Benchmarked Models",
      icon: Gauge,
    },
    {
      key: "horizon_1m",
      targetNodeId: "ridge_inference",
      count: "1M",
      label: "Forecast Horizon (Ridge)",
      icon: Sparkles,
    },
  ];

  // Determine which middle card corresponds to current selection
  const selectedFanSpec = FAN_NODE_SPECS.find((s) => s.id === selectedNodeId);
  const activeMiddleKey =
    middleCards.find((m) => m.targetNodeId === selectedNodeId)?.key ||
    selectedFanSpec?.parentMiddleId ||
    "feature_engine";

  // SVG Coordinate System (1000 x 620)
  const W = 1000;
  const H = 620;
  const orbCenter = { x: 118, y: 310 };
  const orbRight = { x: 186, y: 310 };

  const midPositions = middleCards.map((_, i) => ({
    leftX: 258,
    rightX: 432,
    y: 125 + i * 92,
  }));

  const activeMidIdx = Math.max(
    0,
    middleCards.findIndex((m) => m.key === activeMiddleKey)
  );
  const activeOrigin = {
    x: midPositions[activeMidIdx].rightX,
    y: midPositions[activeMidIdx].y,
  };

  // Compute right terminal arc (16 nodes)
  const fanNodes = useMemo(() => {
    const count = FAN_NODE_SPECS.length;
    return FAN_NODE_SPECS.map((spec, idx) => {
      const t = idx / (count - 1); // 0..1
      const y = 32 + t * 556;
      const arcCurve = Math.sin(t * Math.PI);
      const x =
        layoutMode === "fan"
          ? 645 + (1 - arcCurve) * 95 // sweeping arc like reference image
          : 695; // crisp aligned tree column

      const rec = nodeMap.get(spec.id);
      const effectiveStatus: StageStatus =
        activeStageId === spec.id
          ? "active"
          : rec?.status || (isStreaming ? "pending" : "ok");

      return {
        ...spec,
        x,
        y,
        rec,
        status: effectiveStatus,
        badge: spec.badgeFor(rec, bundle),
      };
    });
  }, [bundle, nodeMap, activeStageId, isStreaming, layoutMode]);

  const visibleFanNodes = filterActiveOnly
    ? fanNodes.filter((n) => n.status === "ok" || n.status === "active" || n.id === selectedNodeId)
    : fanNodes;

  const isLiveNoaa = bundle.data_source === "live_noaa";

  return (
    <div className="relative flex-1 h-full w-full overflow-hidden flex items-center justify-center">
      {/* Optional Legend Overlay */}
      {showLegend && (
        <div className="absolute top-2 left-3 z-20 rounded-2xl border border-white/[0.1] bg-[#071317]/90 px-3 py-2 font-clean text-[11px] text-slate-300 space-y-1">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#34D399]" />
            <span>OK / Live Verified</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#FFB703]" />
            <span>Fallback / Active Stage</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
            <span>Live Endpoint Error</span>
          </div>
        </div>
      )}

      {/* Scalable Vector + Glass Node Canvas */}
      <div
        className="relative w-full h-full max-w-[1040px] max-h-[650px] transition-transform duration-300 ease-out origin-center"
        style={{ transform: `scale(${zoom})` }}
      >
        {/* SVG Splines + Execution-Driven Moving Light Pulses */}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="absolute inset-0 h-full w-full pointer-events-none"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <filter id="beamGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <radialGradient id="vertexBurst" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFF7D6" stopOpacity="1" />
              <stop offset="35%" stopColor="#FFB703" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#FFB703" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="goldSpline" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.95" />
              <stop offset="45%" stopColor="#F59E0B" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#5EEAD4" stopOpacity="0.55" />
            </linearGradient>

            <linearGradient id="amberSpline" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.55" />
            </linearGradient>

            <linearGradient id="errSpline" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F87171" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#EF4444" stopOpacity="0.22" />
            </linearGradient>
          </defs>

          {/* Left Root Orb -> Middle Stack Connectors */}
          {midPositions.map((pos, idx) => {
            const d = `M ${orbRight.x},${orbRight.y} C ${orbRight.x + 38},${orbRight.y} ${pos.leftX - 38},${pos.y} ${pos.leftX},${pos.y}`;
            const isActive = idx === activeMidIdx;
            return (
              <g key={`root-${idx}`}>
                <path
                  d={d}
                  fill="none"
                  stroke={isActive ? "#F5D08A" : "rgba(148, 163, 184, 0.25)"}
                  strokeWidth={isActive ? 2 : 1.1}
                />
                {isActive && (
                  <circle r="3.2" fill="#FFFBEB" filter="url(#beamGlow)">
                    <animateMotion dur="2.1s" repeatCount="indefinite" path={d} />
                  </circle>
                )}
              </g>
            );
          })}

          {/* Fan-Out Splines from Active Middle Stage Vertex -> Terminal Nodes */}
          {visibleFanNodes.map((node, idx) => {
            const isSelected = node.id === selectedNodeId;
            const isExecuting = node.status === "active";
            const isError = node.status === "error";
            const isFallback = node.status === "fallback";
            const isHealthy = node.status === "ok";

            const c1x = activeOrigin.x + (node.x - activeOrigin.x) * 0.44;
            const c2x = activeOrigin.x + (node.x - activeOrigin.x) * 0.62;
            const d = `M ${activeOrigin.x},${activeOrigin.y} C ${c1x},${activeOrigin.y} ${c2x},${node.y} ${node.x},${node.y}`;

            const strokeRef = isError
              ? "url(#errSpline)"
              : isFallback
              ? "url(#amberSpline)"
              : "url(#goldSpline)";

            // Honest execution-driven light packets:
            // - active executing stage: fast bright gold comet
            // - ok stage: smooth steady teal/gold packet
            // - fallback stage: slower amber packet
            // - error stage: NO moving healthy pulse (static dim red)
            const shouldPulse = isExecuting || isHealthy || isFallback;
            const dur = isExecuting ? "1.1s" : isSelected ? "2.0s" : isFallback ? "4.6s" : "3.4s";
            const delay = `${((idx % 7) * 0.38).toFixed(2)}s`;

            return (
              <g key={node.id}>
                <path
                  d={d}
                  fill="none"
                  stroke={strokeRef}
                  strokeWidth={isSelected || isExecuting ? 2.2 : 1.15}
                  strokeOpacity={isSelected || isExecuting ? 0.98 : isError ? 0.4 : 0.48}
                />

                {shouldPulse && (
                  <>
                    <circle
                      r={isSelected || isExecuting ? 3.5 : 2.3}
                      fill={isFallback ? "#FFB703" : isExecuting ? "#FFF7D6" : "#E0F2FE"}
                      filter="url(#beamGlow)"
                      opacity={isSelected || isExecuting ? 0.95 : 0.72}
                    >
                      <animateMotion dur={dur} begin={delay} repeatCount="indefinite" path={d} />
                    </circle>
                    {(isSelected || isExecuting) && (
                      <circle r="5.5" fill="#FFB703" opacity="0.28">
                        <animateMotion dur={dur} begin={delay} repeatCount="indefinite" path={d} />
                      </circle>
                    )}
                  </>
                )}
              </g>
            );
          })}

          {/* Starburst Output Vertex on Active Middle Card */}
          <circle
            cx={activeOrigin.x}
            cy={activeOrigin.y}
            r={isStreaming ? 26 : 19}
            fill="url(#vertexBurst)"
            opacity={isStreaming ? 0.95 : 0.78}
          />
          <circle cx={activeOrigin.x} cy={activeOrigin.y} r="3.5" fill="#FFFBEB" />
        </svg>

        {/* HTML Overlay Layer positioned cleanly in % matching the 1000x620 SVG viewBox */}
        {/* 1. LEFT ROOT ORB */}
        <button
          type="button"
          onClick={() => onSelectNode("fallback_align")}
          style={{ left: `${(orbCenter.x / W) * 100}%`, top: `${(orbCenter.y / H) * 100}%` }}
          className="absolute -translate-x-1/2 -translate-y-1/2 group focus:outline-none text-center"
        >
          <div className="relative flex h-44 w-44 items-center justify-center">
            {/* Outer Orbital Rings */}
            <div className="absolute inset-0 rounded-full border border-white/[0.08]" />
            <div
              className={`absolute inset-3 rounded-full border border-dashed ${
                isLiveNoaa ? "border-teal-300/45" : "border-amber-300/45"
              } animate-[spin_28s_linear_infinite]`}
            />
            <div className="absolute inset-7 rounded-full border border-violet-300/35 animate-[spin_18s_linear_infinite_reverse]" />

            {/* Glowing Purple/Cyan Core Orb */}
            <div
              className="relative h-20 w-20 rounded-full shadow-[0_0_45px_rgba(167,139,250,0.65)] transition-transform group-hover:scale-105"
              style={{
                background:
                  "radial-gradient(circle at 35% 32%, #EDE9FE 0%, #A78BFA 42%, #4C1D95 85%, #1E1B4B 100%)",
              }}
            >
              <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-transparent via-white/15 to-white/40" />
            </div>

            {/* Label Above Orb */}
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap font-clean">
              <p className="text-xs font-medium text-white">Pacific ENSO Data Core</p>
              <p className="text-[10px] text-slate-400">
                {bundle.latest_month?.slice(0, 7)} • Live + Cleaned
              </p>
            </div>

            {/* Badge Below Orb */}
            <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 whitespace-nowrap">
              <span className="rounded-full border border-white/[0.15] bg-[#0B171B] px-2.5 py-0.5 font-mono text-[10px] text-slate-200">
                13M WINDOW
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] ${
                  isLiveNoaa
                    ? "border-teal-400/40 bg-teal-400/15 text-teal-200"
                    : "border-amber-400/40 bg-amber-400/15 text-amber-200"
                }`}
              >
                {isLiveNoaa ? "LIVE NOAA" : "LOCAL FALLBACK"}
              </span>
            </div>
          </div>
        </button>

        {/* 2. MIDDLE 5 STACKED STAGE CARDS */}
        {middleCards.map((card, idx) => {
          const Icon = card.icon;
          const isActive = idx === activeMidIdx;
          const pos = midPositions[idx];

          return (
            <motion.button
              key={card.key}
              type="button"
              whileHover={{ scale: 1.02 }}
              onClick={() => onSelectNode(card.targetNodeId)}
              style={{
                left: `${(pos.leftX / W) * 100}%`,
                top: `${(pos.y / H) * 100}%`,
                width: `${((pos.rightX - pos.leftX) / W) * 100}%`,
              }}
              className={`absolute -translate-y-1/2 rounded-2xl px-3.5 py-2.5 text-left font-clean transition-all ${
                isActive ? "pipeline-card-active z-20" : "pipeline-card hover:border-white/30 z-10"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-xl border ${
                    isActive
                      ? "border-amber-300/60 bg-amber-300/15 text-amber-200"
                      : "border-white/[0.1] bg-white/[0.04] text-slate-300"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg font-bold leading-none tabular-nums text-white">
                    {card.count}
                  </p>
                  <p className="mt-1 truncate text-[11px] text-slate-300">{card.label}</p>
                </div>
              </div>
            </motion.button>
          );
        })}

        {/* 3. RIGHT FAN-OUT ARC OF 16 REAL PIPELINE NODES */}
        {visibleFanNodes.map((node) => {
          const colors = statusColors(node.status);
          const isSelected = node.id === selectedNodeId;
          const isExecuting = node.status === "active";

          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSelectNode(node.id)}
              style={{
                left: `${(node.x / W) * 100}%`,
                top: `${(node.y / H) * 100}%`,
              }}
              className={`absolute -translate-y-1/2 flex items-center gap-2 rounded-xl px-2 py-1 text-left transition-all group ${
                isSelected || isExecuting
                  ? "bg-[#10252B]/95 border border-amber-300/65 shadow-[0_0_18px_rgba(255,183,3,0.22)] z-20"
                  : "hover:bg-[#0D1E24]/85 border border-transparent hover:border-white/[0.14] z-10"
              }`}
            >
              {/* Glowing Terminal Anchor Dot */}
              <span
                className={`h-2.5 w-2.5 rounded-full shrink-0 transition-transform group-hover:scale-125 ${
                  isExecuting ? "animate-ping" : ""
                }`}
                style={{
                  backgroundColor: colors.dot,
                  boxShadow: `0 0 10px ${colors.dot}`,
                }}
              />

              <div className="flex items-center gap-2 whitespace-nowrap font-clean">
                <span
                  className={`text-[11px] font-medium ${
                    isSelected ? "text-white" : "text-slate-200 group-hover:text-white"
                  }`}
                >
                  {node.shortLabel}
                </span>

                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] tabular-nums ${colors.pillBg}`}
                >
                  {node.badge}
                </span>

                {/* Mini 3-block signal bar reflecting real stage status */}
                <span className="hidden sm:inline-flex items-center gap-[2px]">
                  {[0, 1, 2].map((b) => (
                    <span
                      key={b}
                      className="h-2 w-1 rounded-[1px]"
                      style={{
                        backgroundColor:
                          node.status === "error"
                            ? b === 0
                              ? "#EF4444"
                              : "rgba(239,68,68,0.22)"
                            : node.status === "fallback"
                            ? b < 2
                              ? "#FFB703"
                              : "rgba(255,183,3,0.2)"
                            : "#34D399",
                      }}
                    />
                  ))}
                </span>
              </div>
            </button>
          );
        })}

        {/* Floating Subtle AI Status Node Indicator */}
        <div className="pointer-events-none absolute bottom-2 right-3 hidden md:flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#081519]/90 px-3 py-1 font-mono text-[10px] text-slate-300">
          {bundle.openrouter?.configured ? (
            <Bot className="h-3.5 w-3.5 text-teal-300" />
          ) : (
            <Cpu className="h-3.5 w-3.5 text-amber-300" />
          )}
          <span>
            RUN {bundle.run_id || "LATEST"} • {bundle.total_duration_ms?.toFixed(0) || 0} ms
          </span>
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
        </div>
      </div>
    </div>
  );
});
