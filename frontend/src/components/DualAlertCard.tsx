import type { GrimDashboardData } from "../types/enso";
import { HudFrame } from "./HudFrame";

interface DualAlertCardProps {
  data: GrimDashboardData;
  onOpenAssistant: () => void;
}

export function DualAlertCard({ data, onOpenAssistant }: DualAlertCardProps) {
  const { prediction, pacific_observations: obs, pacific_advisory: adv } = data;
  const isNino = prediction.predicted_phase === "El Nino";
  const isNina = prediction.predicted_phase === "La Nina";
  const absOni = Math.abs(obs.latest_oni_c);

  const reportId = `GRIM-${data.current_date.replace(/-/g, "")}-${
    data.fetched_at_ist.includes(":") ? data.fetched_at_ist.slice(11, 16).replace(":", "") : "LIVE"
  }`;

  const bars = [
    {
      label: "DROUGHT",
      pct: Math.min(96, Math.round(isNino ? 45 + absOni * 20 : 25 + absOni * 10)),
      color: "#FF9F1C",
    },
    {
      label: "FLOOD",
      pct: Math.min(96, Math.round(isNina ? 48 + absOni * 18 : 34 + absOni * 14)),
      color: "#38BDF8",
    },
    {
      label: "HEAT",
      pct: Math.min(96, Math.round(isNino ? 52 + absOni * 18 : 22 + absOni * 8)),
      color: "#FF3B30",
    },
    {
      label: "MONSOON",
      pct: Math.min(96, Math.round(40 + absOni * 22)),
      color: "#34D399",
    },
  ];

  return (
    <HudFrame className="space-y-2.5" codeTag="C">
      {/* Top Dual Circular Alert Rings + Advisory ID Card */}
      <div className="grid grid-cols-12 gap-2 items-center">
        {/* Dual Rings */}
        <div className="col-span-6 grid grid-cols-2 gap-1.5">
          <div className="flex flex-col items-center justify-center border border-[#1E232A] bg-[#07090B] py-2 px-1">
            <div className="relative flex h-11 w-11 items-center justify-center">
              <span
                className={`absolute inset-0 rounded-full border-2 ${
                  isNino
                    ? "border-[#FF3B30] animate-ping opacity-25"
                    : "border-[#38BDF8] animate-ping opacity-25"
                }`}
              />
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 font-mono text-[9px] font-bold ${
                  isNino
                    ? "border-[#FF3B30] text-[#FF3B30]"
                    : isNina
                    ? "border-[#38BDF8] text-[#38BDF8]"
                    : "border-[#94A3B8] text-[#94A3B8]"
                }`}
              >
                LVL I
              </span>
            </div>
            <span className="mt-1 font-mono text-[9px] text-[#F4F6F8] uppercase truncate max-w-full">
              {prediction.predicted_phase}
            </span>
          </div>

          <div className="flex flex-col items-center justify-center border border-[#1E232A] bg-[#07090B] py-2 px-1">
            <div className="flex h-11 w-11 items-center justify-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#FF9F1C]/80 font-mono text-[9px] font-bold text-[#FFB703]">
                LVL II
              </span>
            </div>
            <span className="mt-1 font-mono text-[9px] text-[#CBD5E1] uppercase truncate max-w-full">
              IOD / ISMR
            </span>
          </div>
        </div>

        {/* ID-card style advisory metadata */}
        <div className="col-span-6 border border-[#23272E] bg-[#080A0D] p-2 font-mono text-[9px] space-y-0.5">
          <div className="flex items-center justify-between border-b border-[#1E232A] pb-0.5">
            <span className="bg-[#FF3B30]/20 text-[#FF3B30] px-1 font-bold">ACTIVE ADVISORY</span>
            <span className="text-[#7E8691]">1M</span>
          </div>
          <p className="text-[#F4F6F8] truncate">ID: {reportId}</p>
          <p className="text-[#CBD5E1] truncate">
            MODEL: RIDGE (R² {(data.benchmarks.test_metrics?.R2 ?? 0.9827).toFixed(4)})
          </p>
          <p className={data.data_source === "live_noaa" ? "text-[#34D399]" : "text-[#FFB703]"}>
            DATA: {data.data_source === "live_noaa" ? "LIVE NOAA" : "LOCAL FALLBACK"}
          </p>
        </div>
      </div>

      {/* Warning Distribution Bars */}
      <div className="border-t border-[#1D2128] pt-2 space-y-1.5">
        <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-[#7E8691]">
          <span>HAZARD TELECONNECTION DISTRIBUTION</span>
          <span className="text-[#FF9F1C]">{adv.alert_status}</span>
        </div>
        <div className="grid grid-cols-4 gap-2 font-mono text-[9px]">
          {bars.map((b) => (
            <div key={b.label} className="space-y-1">
              <div className="flex justify-between text-[#CBD5E1]">
                <span>{b.label}</span>
                <span>{b.pct}%</span>
              </div>
              <div className="h-1.5 w-full bg-[#15181E]">
                <div
                  className="h-full transition-all"
                  style={{ width: `${b.pct}%`, backgroundColor: b.color }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Exceptional Event / Alert Log */}
      <div className="flex items-center justify-between gap-2 border border-[#FF3B30]/35 bg-[#FF3B30]/10 px-2.5 py-1.5 font-mono text-[10px]">
        <div className="min-w-0">
          <span className="text-[#FF3B30] font-bold">ALERT LOG // </span>
          <span className="text-[#F4F6F8] truncate">
            {adv.advisory_date !== "Unknown" ? `${adv.advisory_date} • ` : ""}
            {obs.trend_description}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenAssistant}
          className="shrink-0 border border-[#FF9F1C]/60 bg-[#0A0C0E] px-2 py-0.5 text-[9px] text-[#FFB703] hover:bg-[#FF9F1C]/20"
        >
          READ BRIEF
        </button>
      </div>
    </HudFrame>
  );
}
