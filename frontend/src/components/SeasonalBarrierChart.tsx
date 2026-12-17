import { useState } from "react";
import { CalendarRange } from "lucide-react";
import type { BenchmarksPayload } from "../types/enso";

interface SeasonalBarrierChartProps {
  benchmarks: BenchmarksPayload;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MODELS = ["Ridge", "XGBoost", "Random Forest", "Persistence"];

export function SeasonalBarrierChart({ benchmarks }: SeasonalBarrierChartProps) {
  const [compareModel, setCompareModel] = useState<string>("Persistence");
  const rows = benchmarks.eval_by_month;

  const getMae = (model: string, monthNum: number): number => {
    const found = rows.find((r) => r.model === model && Number(r.group) === monthNum);
    return found ? found.MAE : 0;
  };

  const maxMae = Math.max(
    0.22,
    ...MONTHS.map((_, i) => Math.max(getMae("Ridge", i + 1), getMae(compareModel, i + 1)))
  );

  return (
    <div className="grim-glass rounded-3xl p-5 md:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-sky-300" />
            <h3 className="font-display text-sm font-bold text-white">
              Seasonal Error & Spring Predictability Barrier
            </h3>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Monthly Validation MAE (°C) across calendar months (Mar–May shaded for spring barrier)
          </p>
        </div>

        <select
          value={compareModel}
          onChange={(e) => setCompareModel(e.target.value)}
          aria-label="Compare model against Ridge"
          className="rounded-full bg-[#0A0C12] border border-white/[0.1] px-3 py-1 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-sky-400"
        >
          {MODELS.filter((m) => m !== "Ridge").map((m) => (
            <option key={m} value={m}>
              vs {m}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-12 gap-1.5 items-end h-44 pt-4 px-2 rounded-2xl bg-[#080A11] border border-white/[0.06] pb-3">
        {MONTHS.map((label, idx) => {
          const monthNum = idx + 1;
          const ridgeMae = getMae("Ridge", monthNum);
          const compMae = getMae(compareModel, monthNum);
          const isSpring = monthNum >= 3 && monthNum <= 5;
          const ridgeH = Math.max(8, Math.round((ridgeMae / maxMae) * 112));
          const compH = Math.max(8, Math.round((compMae / maxMae) * 112));

          return (
            <div
              key={label}
              className={`flex flex-col items-center justify-end h-full rounded-xl px-0.5 pt-1 ${
                isSpring ? "bg-amber-400/[0.07] border border-amber-400/20" : ""
              }`}
              title={`${label}: Ridge MAE ${ridgeMae.toFixed(4)} °C | ${compareModel} MAE ${compMae.toFixed(4)} °C`}
            >
              <div className="flex items-end gap-1 h-28">
                <div
                  className="w-2 sm:w-2.5 rounded-t-md bg-gradient-to-t from-sky-500 to-emerald-300 transition-all"
                  style={{ height: `${ridgeH}px` }}
                />
                <div
                  className="w-2 sm:w-2.5 rounded-t-md bg-amber-400/55 transition-all"
                  style={{ height: `${compH}px` }}
                />
              </div>
              <span
                className={`mt-1.5 text-[10px] font-mono ${
                  isSpring ? "text-amber-300 font-semibold" : "text-slate-400"
                }`}
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" /> Ridge
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400/70" /> {compareModel}
          </span>
        </div>
        <span className="text-amber-300/90">Mar–May: Boreal Spring Barrier</span>
      </div>
    </div>
  );
}
