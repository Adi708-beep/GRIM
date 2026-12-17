import {
  Download,
  Filter,
  GitBranch,
  Layers,
  Menu,
  Network,
  Plus,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { LiveClock } from "./LiveClock";

interface PipelineTopBarProps {
  layoutMode: "fan" | "tree";
  onToggleLayout: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetFit: () => void;
  filterActiveOnly: boolean;
  onToggleFilter: () => void;
  showLegend: boolean;
  onToggleLegend: () => void;
  onExportSnapshot: () => void;
  onRunPipeline: () => void;
  isStreaming: boolean;
  dataSource: string;
  openrouterConfigured: boolean;
  modelName: string;
  reportTimestampIst?: string;
  reportTimestampUtc?: string;
  onGoToPage1: () => void;
}

export function PipelineTopBar({
  layoutMode,
  onToggleLayout,
  onZoomIn,
  onZoomOut,
  onResetFit,
  filterActiveOnly,
  onToggleFilter,
  showLegend,
  onToggleLegend,
  onExportSnapshot,
  onRunPipeline,
  isStreaming,
  dataSource,
  openrouterConfigured,
  modelName,
  reportTimestampIst,
  reportTimestampUtc,
  onGoToPage1,
}: PipelineTopBarProps) {
  return (
    <header className="w-full px-4 pt-2.5 pb-1.5 font-clean shrink-0">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3">
        {/* Left: Emblem + GRIM Pipeline Title */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onGoToPage1}
            title="Switch to Page 1 (Tactical Globe HUD)"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.1] bg-[#0B171B]/90 text-slate-300 hover:border-amber-300/60 hover:text-white transition-colors"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300/25 via-teal-400/20 to-violet-400/25 border border-amber-300/40">
              <Network className="h-4 w-4 text-amber-300" />
            </div>
            <div>
              <p className="text-[13px] font-semibold tracking-tight text-white leading-tight">
                GRIM Pipeline
              </p>
              <p className="text-[10px] text-slate-400 leading-tight">
                System Data Flow Platform
              </p>
            </div>
          </div>
        </div>

        {/* Center: Toolbar Pill Group */}
        <div className="flex items-center gap-1 rounded-2xl border border-white/[0.1] bg-[#091519]/90 px-2 py-1 shadow-lg">
          <button
            type="button"
            onClick={onToggleLayout}
            title={layoutMode === "fan" ? "Switch to Tree View" : "Switch to Fan-Out View"}
            className={`rounded-xl p-1.5 transition-colors ${
              layoutMode === "fan"
                ? "bg-amber-400/15 text-amber-300"
                : "text-slate-300 hover:bg-white/[0.06]"
            }`}
          >
            {layoutMode === "fan" ? <Network className="h-4 w-4" /> : <GitBranch className="h-4 w-4" />}
          </button>

          <div className="h-4 w-px bg-white/[0.08] mx-0.5" />

          <button
            type="button"
            onClick={onZoomIn}
            title="Zoom In"
            className="rounded-xl p-1.5 text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            title="Zoom Out"
            className="rounded-xl p-1.5 text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onResetFit}
            title="Reset Zoom & Fit"
            className="rounded-xl p-1.5 text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <div className="h-4 w-px bg-white/[0.08] mx-0.5" />

          <button
            type="button"
            onClick={onToggleFilter}
            title="Filter Active / Live Path Only"
            className={`rounded-xl p-1.5 transition-colors ${
              filterActiveOnly
                ? "bg-teal-400/15 text-teal-300"
                : "text-slate-300 hover:bg-white/[0.06]"
            }`}
          >
            <Filter className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleLegend}
            title="Toggle Stage Legend"
            className={`rounded-xl p-1.5 transition-colors ${
              showLegend
                ? "bg-sky-400/15 text-sky-300"
                : "text-slate-300 hover:bg-white/[0.06]"
            }`}
          >
            <Layers className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onExportSnapshot}
            title="Export Pipeline Trace JSON"
            className="rounded-xl p-1.5 text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors"
          >
            <Download className="h-4 w-4" />
          </button>
        </div>

        {/* Right: + Run Pipeline + Clock + Provenance */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden xl:block">
            <LiveClock
              reportTimestampIst={reportTimestampIst}
              reportTimestampUtc={reportTimestampUtc}
            />
          </div>

          <button
            type="button"
            onClick={onRunPipeline}
            disabled={isStreaming}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/60 bg-gradient-to-r from-[#FF9F1C]/25 to-[#14B8A6]/20 px-3.5 py-1.5 text-xs font-semibold text-amber-100 shadow-[0_0_24px_rgba(255,183,3,0.2)] hover:brightness-115 active:scale-[0.98] transition-all disabled:opacity-60"
          >
            <Plus className={`h-3.5 w-3.5 text-amber-300 ${isStreaming ? "animate-spin" : ""}`} />
            <span>{isStreaming ? "Executing Live Stream..." : "Run Pipeline"}</span>
          </button>

          <div
            className={`rounded-xl border px-2.5 py-1.5 font-mono text-[10px] ${
              dataSource === "live_noaa"
                ? "border-teal-400/40 bg-teal-400/10 text-teal-200"
                : "border-amber-400/40 bg-amber-400/10 text-amber-200"
            }`}
          >
            {dataSource === "live_noaa" ? "LIVE NOAA" : "LOCAL FALLBACK"}
          </div>

          <div
            title={modelName}
            className="hidden sm:flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B171B]/90 px-2.5 font-mono text-[10px] text-slate-300"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                openrouterConfigured ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span className="truncate max-w-[115px]">{modelName.split("/").pop()}</span>
          </div>
        </div>
      </div>

      {/* Sub-header KPI Overview Pill aligned top-right like reference */}
      <div className="mx-auto mt-1.5 flex max-w-[1680px] justify-end">
        <div className="rounded-xl border border-white/[0.08] bg-[#0A181D]/85 px-3 py-1 text-[11px] text-slate-300 font-clean">
          <span className="text-slate-400">KPI overview: </span>
          Real-time NOAA → Feature Engine → Ridge ML →{" "}
          <span className="text-teal-300 font-medium">{modelName}</span>
        </div>
      </div>
    </header>
  );
}
