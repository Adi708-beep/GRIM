import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Wrench, X } from "lucide-react";
import type { GrimDashboardData } from "../types/enso";

interface DiagnosticsModalProps {
  open: boolean;
  onClose: () => void;
  data: GrimDashboardData;
}

export function DiagnosticsModal({ open, onClose, data }: DiagnosticsModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            className="relative w-full max-w-3xl max-h-[85vh] overflow-y-auto hud-panel bg-[#080A0D] p-5 space-y-4"
          >
            <span className="hud-corner-tl" />
            <span className="hud-corner-tr" />
            <span className="hud-corner-bl" />
            <span className="hud-corner-br" />

            <div className="flex items-center justify-between border-b border-[#23272E] pb-2.5">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-[#38BDF8]" />
                <h2 className="font-display text-base font-bold uppercase tracking-wider text-white">
                  LIVE FETCH &amp; PROVENANCE DIAGNOSTICS
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="border border-[#2D333B] bg-[#101318] p-1 text-[#7E8691] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-mono text-xs">
              <div className="border border-[#1E232A] bg-[#0B0D10] p-2.5">
                <span className="text-[#7E8691] block text-[10px]">GENERATED (IST / UTC)</span>
                <span className="text-white">{data.report_timestamp_display}</span>
              </div>
              <div className="border border-[#1E232A] bg-[#0B0D10] p-2.5">
                <span className="text-[#7E8691] block text-[10px]">PROVENANCE</span>
                <span className="text-[#38BDF8]">
                  numeric={data.data_source} | advisory={data.pacific_advisory.source}
                </span>
              </div>
            </div>

            {(data.live_fetch_errors?.length || 0) > 0 && (
              <div className="border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 p-3 space-y-1">
                <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#FFB703]">
                  <AlertTriangle className="h-4 w-4" />
                  <span>LIVE NUMERIC ERRORS (FELL BACK TO LOCAL CSV)</span>
                </div>
                {data.live_fetch_errors?.map((err, i) => (
                  <p key={i} className="text-[11px] font-mono text-[#FDE68A] break-all">
                    {err}
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <h3 className="font-mono text-[10px] uppercase tracking-wider text-[#CBD5E1]">
                NOAA NUMERIC ENDPOINT ATTEMPTS
              </h3>
              <pre className="border border-[#1E232A] bg-[#060709] p-3 text-[11px] font-mono text-[#CBD5E1] overflow-x-auto">
                {JSON.stringify(data.numeric_diagnostics || {}, null, 2)}
              </pre>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-mono text-[10px] uppercase tracking-wider text-[#CBD5E1]">
                PACIFIC ADVISORY &amp; WEB FALLBACK ATTEMPTS
              </h3>
              <pre className="border border-[#1E232A] bg-[#060709] p-3 text-[11px] font-mono text-[#CBD5E1] overflow-x-auto">
                {JSON.stringify(
                  {
                    source: data.pacific_advisory.source,
                    sources: data.pacific_advisory.sources,
                    errors: data.pacific_advisory.errors,
                    diagnostics: data.pacific_advisory.diagnostics,
                  },
                  null,
                  2
                )}
              </pre>
            </div>

            <div className="border border-[#34D399]/35 bg-[#34D399]/10 p-2.5 flex items-center gap-2 font-mono text-xs text-[#34D399]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>SST GRID PROVENANCE: {data.sst_grid.provenance}</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
