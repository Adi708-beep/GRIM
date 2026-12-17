import { Bot, Database, RefreshCw, Terminal, Wrench } from "lucide-react";
import { LiveClock } from "./LiveClock";

interface TopNavProps {
  dataSource: string;
  openrouterConfigured: boolean;
  useLlm: boolean;
  onToggleLlm: (val: boolean) => void;
  loadingLive: boolean;
  onRefreshLive: () => void;
  onOpenAssistant: () => void;
  onOpenLab: () => void;
  onOpenDiagnostics: () => void;
  onOpenTrace: () => void;
  traceCount: number;
  reportTimestampIst?: string;
  reportTimestampUtc?: string;
}

export function TopNav({
  dataSource,
  openrouterConfigured,
  useLlm,
  onToggleLlm,
  loadingLive,
  onRefreshLive,
  onOpenAssistant,
  onOpenLab,
  onOpenDiagnostics,
  onOpenTrace,
  traceCount,
  reportTimestampIst,
  reportTimestampUtc,
}: TopNavProps) {
  return (
    <header className="w-full border-b border-[#23272E] bg-[#07080A]/95 px-3 py-2 lg:px-5">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3">
        {/* Left: Brand Identity */}
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center border border-[#F4F6F8]/60 bg-[#0A0C0E] relative">
            <div className="h-3.5 w-3.5 rotate-45 border border-[#FF9F1C] bg-[#FF9F1C]/20" />
          </div>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.26em] text-[#7E8691]">
              DATA VISUALIZATION LAB
            </p>
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-bold tracking-[0.12em] text-[#F4F6F8]">
                GRIM // ENSO TELEMETRY
              </span>
            </div>
          </div>
        </div>

        {/* Center: Main HUD Title + Live Ticking Clock */}
        <div className="flex flex-col items-start lg:items-center gap-1">
          <h1 className="font-display text-sm sm:text-base lg:text-lg font-bold uppercase tracking-[0.14em] text-[#F4F6F8]">
            EL NIÑO &amp; PACIFIC CLIMATE INTELLIGENCE SYSTEM
          </h1>
          <LiveClock
            reportTimestampIst={reportTimestampIst}
            reportTimestampUtc={reportTimestampUtc}
          />
        </div>

        {/* Right: Tactical Controls */}
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider">
          <span
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 ${
              dataSource === "live_noaa"
                ? "border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]"
                : "border-[#FFB703]/50 bg-[#FFB703]/10 text-[#FFB703]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                dataSource === "live_noaa" ? "bg-[#34D399]" : "bg-[#FFB703]"
              }`}
            />
            {dataSource === "live_noaa" ? "LIVE NOAA" : "LOCAL FALLBACK"}
          </span>

          <button
            type="button"
            onClick={() => onToggleLlm(!useLlm)}
            disabled={!openrouterConfigured}
            className={`border px-2.5 py-1.5 transition-colors ${
              useLlm && openrouterConfigured
                ? "border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8]"
                : "border-[#23272E] bg-[#0A0C0E] text-[#7E8691]"
            }`}
            title="Toggle OpenRouter Nemotron Tool Calling"
          >
            {useLlm && openrouterConfigured ? "LLM: ON" : "LLM: OFF"}
          </button>

          <button
            type="button"
            onClick={onOpenAssistant}
            className="inline-flex items-center gap-1 border border-[#23272E] bg-[#0A0C0E] px-2.5 py-1.5 text-[#F4F6F8] hover:border-[#FF9F1C] hover:text-[#FFB703] transition-colors"
          >
            <Bot className="h-3.5 w-3.5 text-[#38BDF8]" />
            <span>AI REPORT</span>
          </button>

          <button
            type="button"
            onClick={onOpenLab}
            className="inline-flex items-center gap-1 border border-[#23272E] bg-[#0A0C0E] px-2.5 py-1.5 text-[#F4F6F8] hover:border-[#38BDF8] transition-colors"
          >
            <Database className="h-3.5 w-3.5 text-[#FFB703]" />
            <span>ML LAB</span>
          </button>

          <button
            type="button"
            onClick={onOpenTrace}
            className="inline-flex items-center gap-1 border border-[#23272E] bg-[#0A0C0E] px-2 py-1.5 text-[#CBD5E1] hover:border-[#F4F6F8] transition-colors"
            title="Inspect OpenRouter Tool-Call Trace"
          >
            <Terminal className="h-3.5 w-3.5 text-[#FF9F1C]" />
            <span>{traceCount}</span>
          </button>

          <button
            type="button"
            onClick={onOpenDiagnostics}
            className="inline-flex items-center gap-1 border border-[#23272E] bg-[#0A0C0E] px-2 py-1.5 text-[#CBD5E1] hover:border-[#F4F6F8] transition-colors"
            title="Live Fetch Diagnostics"
          >
            <Wrench className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onRefreshLive}
            disabled={loadingLive}
            className="inline-flex items-center gap-1.5 border border-[#FF9F1C] bg-gradient-to-r from-[#FF3B30] to-[#FF9F1C] px-3.5 py-1.5 font-bold text-[#050607] shadow-[0_0_20px_rgba(255,107,0,0.35)] hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingLive ? "animate-spin" : ""}`} />
            <span>{loadingLive ? "SCANNING..." : "RUN LIVE SCAN"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
