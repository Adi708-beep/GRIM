import { useState } from "react";
import { motion } from "framer-motion";
import { Award } from "lucide-react";
import type { BenchmarksPayload } from "../types/enso";

interface ModelComparisonChartProps {
  benchmarks: BenchmarksPayload;
}

type MetricKey = "MAE" | "RMSE" | "R2";

export function ModelComparisonChart({ benchmarks }: ModelComparisonChartProps) {
  const [metric, setMetric] = useState<MetricKey>("MAE");
  const rows = benchmarks.validation_leaderboard;

  const maxVal =
    metric === "R2"
      ? 1.0
      : Math.max(...rows.map((r) => r[metric]), 0.2);

  return (
    <div className="grim-glass rounded-3xl p-5 md:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-300" />
            <h3 className="font-display text-sm font-bold text-white">
              Validation Model Leaderboard (n=134)
            </h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Ridge wins across all metrics and beats Persistence by 50.8% on MAE
          </p>
        </div>

        <div className="inline-flex rounded-full bg-[#0A0C12] border border-white/[0.08] p-1 text-[11px] font-mono">
          {(["MAE", "RMSE", "R2"] as MetricKey[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMetric(m)}
              className={`rounded-full px-2.5 py-1 transition-all ${
                metric === m
                  ? "bg-amber-400 text-[#08111A] font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3 pt-1">
        {rows.map((row) => {
          const isWinner = row.model === benchmarks.chosen_model;
          const val = row[metric];
          const pct = Math.max(8, Math.min(100, (val / maxVal) * 100));

          return (
            <div key={row.model} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className={`font-medium ${isWinner ? "text-white" : "text-slate-300"}`}>
                  {row.model}
                  {isWinner && (
                    <span className="ml-2 rounded-full bg-emerald-400/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                      WINNER
                    </span>
                  )}
                </span>
                <span className="font-mono tabular-nums text-slate-200">
                  {val.toFixed(4)}
                  {metric !== "R2" ? " °C" : ""}
                </span>
              </div>
              <div className="h-3 w-full rounded-full bg-white/[0.06] overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ type: "spring", stiffness: 200, damping: 24 }}
                  className={`h-full rounded-full ${
                    isWinner
                      ? "bg-gradient-to-r from-[#38BDF8] to-emerald-400"
                      : row.model === "Persistence"
                      ? "bg-slate-500/70"
                      : "bg-amber-400/75"
                  }`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {benchmarks.test_metrics && typeof benchmarks.test_metrics.MAE === "number" && (
        <div className="mt-auto rounded-2xl bg-white/[0.04] border border-white/[0.07] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <span className="text-slate-400">Untouched Test Split (n={benchmarks.test_metrics.n}):</span>
          <span className="text-emerald-300 tabular-nums">
            MAE {benchmarks.test_metrics.MAE.toFixed(4)} °C • RMSE{" "}
            {benchmarks.test_metrics.RMSE.toFixed(4)} °C • R²{" "}
            {benchmarks.test_metrics.R2.toFixed(4)}
          </span>
        </div>
      )}
    </div>
  );
}
