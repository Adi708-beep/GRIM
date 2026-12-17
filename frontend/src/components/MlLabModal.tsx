import { AnimatePresence, motion } from "framer-motion";
import { Database, X } from "lucide-react";
import type { GrimDashboardData } from "../types/enso";
import { HistoryInspector } from "./HistoryInspector";
import { IndiaImpactPanel } from "./IndiaImpactPanel";
import { ModelComparisonChart } from "./ModelComparisonChart";

interface MlLabModalProps {
  open: boolean;
  onClose: () => void;
  data: GrimDashboardData;
}

export function MlLabModal({ open, onClose, data }: MlLabModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            className="relative w-full max-w-6xl max-h-[90vh] overflow-y-auto hud-panel bg-[#080A0D] p-5 space-y-5"
          >
            <span className="hud-corner-tl" />
            <span className="hud-corner-tr" />
            <span className="hud-corner-bl" />
            <span className="hud-corner-br" />

            <div className="flex items-center justify-between border-b border-[#23272E] pb-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#FFB703]" />
                <h2 className="font-display text-base font-bold uppercase tracking-wider text-white">
                  GRIM ML LABORATORY // BENCHMARKS, INDIA TELECONNECTIONS &amp; HISTORICAL REPLAY
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="border border-[#2D333B] bg-[#101318] p-1.5 text-[#7E8691] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5">
                <ModelComparisonChart benchmarks={data.benchmarks} />
              </div>
              <div className="lg:col-span-7">
                <IndiaImpactPanel prediction={data.prediction} evidence={data.evidence} />
              </div>
            </div>

            <HistoryInspector
              history13={data.history_13}
              engineeredFeatures={data.engineered_features}
              replayCatalog={data.replay_catalog}
            />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
