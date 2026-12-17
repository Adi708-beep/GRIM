import { AnimatePresence, motion } from "framer-motion";
import { Crosshair, Flame, Snowflake, Waves, X } from "lucide-react";
import type { EnsoRegionProfile } from "../types/enso";

interface RegionPopupModalProps {
  region: EnsoRegionProfile | null;
  onClose: () => void;
  onFocusGlobe: (region: EnsoRegionProfile) => void;
}

export function RegionPopupModal({
  region,
  onClose,
  onFocusGlobe,
}: RegionPopupModalProps) {
  return (
    <AnimatePresence>
      {region && (
        <motion.div
          key={region.id}
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 280, damping: 24 }}
          className="absolute bottom-3 left-3 right-3 sm:left-auto sm:right-3 sm:w-[420px] z-30 hud-panel bg-[#080A0D]/95 backdrop-blur-md p-4 shadow-[0_0_40px_rgba(0,0,0,0.85)]"
        >
          <span className="hud-corner-tl" />
          <span className="hud-corner-tr" />
          <span className="hud-corner-bl" />
          <span className="hud-corner-br" />

          {/* Header */}
          <div className="flex items-start justify-between gap-2 border-b border-[#23272E] pb-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 bg-[#FF9F1C]" />
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#FF9F1C]">
                  {region.code} // {region.coord_label}
                </span>
              </div>
              <h3 className="mt-0.5 font-display text-base font-bold uppercase tracking-wider text-[#F4F6F8]">
                {region.sector_title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close region telemetry pop-up"
              className="border border-[#2D333B] bg-[#101318] p-1 text-[#7E8691] hover:border-[#F4F6F8] hover:text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Telemetry Grid */}
          <div className="mt-2.5 grid grid-cols-4 gap-1.5 font-mono">
            <div className="border border-[#1E232A] bg-[#0B0D10] px-2 py-1.5">
              <span className="block text-[9px] text-[#7E8691]">ONI ANOM</span>
              <span className="text-xs font-bold tabular-nums text-[#FF9F1C]">
                {region.oni_anomaly_c >= 0 ? "+" : ""}
                {region.oni_anomaly_c.toFixed(2)}°C
              </span>
            </div>
            <div className="border border-[#1E232A] bg-[#0B0D10] px-2 py-1.5">
              <span className="block text-[9px] text-[#7E8691]">RONI</span>
              <span className="text-xs font-bold tabular-nums text-[#F4F6F8]">
                {region.roni_anomaly_c >= 0 ? "+" : ""}
                {region.roni_anomaly_c.toFixed(2)}°C
              </span>
            </div>
            <div className="border border-[#1E232A] bg-[#0B0D10] px-2 py-1.5">
              <span className="block text-[9px] text-[#7E8691]">LOCAL SST</span>
              <span className="text-xs font-bold tabular-nums text-[#38BDF8]">
                {region.local_sst_c >= 0 ? "+" : ""}
                {region.local_sst_c.toFixed(2)}°C
              </span>
            </div>
            <div className="border border-[#1E232A] bg-[#0B0D10] px-2 py-1.5">
              <span className="block text-[9px] text-[#7E8691]">RISK IDX</span>
              <span className="text-xs font-bold tabular-nums text-[#FF3B30]">
                {region.risk_index}/100
              </span>
            </div>
          </div>

          {/* Regional Effects */}
          <div className="mt-2.5 space-y-1.5 text-[11px] leading-snug">
            <div className="flex items-center justify-between font-mono text-[10px] text-[#7E8691] uppercase tracking-wider">
              <span>El Niño Sector Effects ({region.phase})</span>
              <span className="inline-flex items-center gap-1 text-[#FFB703]">
                {region.phase === "El Nino" ? (
                  <Flame className="h-3 w-3" />
                ) : region.phase === "La Nina" ? (
                  <Snowflake className="h-3 w-3 text-[#38BDF8]" />
                ) : (
                  <Waves className="h-3 w-3 text-slate-400" />
                )}
                {region.status}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1 border border-[#1E232A] bg-[#090B0E] p-2 text-[#CBD5E1]">
              <p>
                <strong className="font-mono text-[10px] text-[#F4F6F8]">MONSOON/RAIN: </strong>
                {region.effects.monsoon_rainfall}
              </p>
              <p>
                <strong className="font-mono text-[10px] text-[#F4F6F8]">DROUGHT/FLOOD: </strong>
                {region.effects.drought_flood_risk}
              </p>
              <p>
                <strong className="font-mono text-[10px] text-[#F4F6F8]">AGRICULTURE: </strong>
                {region.effects.agriculture}
              </p>
              <p>
                <strong className="font-mono text-[10px] text-[#F4F6F8]">MARINE/WATER: </strong>
                {region.effects.marine_ecosystems} {region.effects.water_resources}
              </p>
            </div>
          </div>

          {/* Ridge Forecast & Actions */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E232A] pt-2">
            <div className="font-mono text-[10px]">
              <span className="text-[#7E8691]">RIDGE 1M FORECAST: </span>
              <span className="text-[#34D399] font-bold tabular-nums">
                {region.ridge_forecast_oni_c >= 0 ? "+" : ""}
                {region.ridge_forecast_oni_c.toFixed(4)} °C ({region.ridge_forecast_phase})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onFocusGlobe(region)}
              className="inline-flex items-center gap-1.5 border border-[#FF9F1C]/60 bg-[#FF9F1C]/15 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#FFB703] hover:bg-[#FF9F1C]/25 transition-colors"
            >
              <Crosshair className="h-3 w-3" />
              Focus Telemetry
            </button>
          </div>
          <p className="mt-1 font-mono text-[9px] text-[#7E8691]">{region.caveat}</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
