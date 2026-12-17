import type { BenchmarksPayload, PacificObservations, PredictionResult } from "../types/enso";
import { HudFrame } from "./HudFrame";

interface StatisticalPeakPanelProps {
  benchmarks: BenchmarksPayload;
  obs: PacificObservations;
  prediction: PredictionResult;
}

export function StatisticalPeakPanel({
  benchmarks,
  obs,
  prediction,
}: StatisticalPeakPanelProps) {
  const width = 340;
  const height = 94;
  const padL = 28;
  const padR = 10;
  const padT = 10;
  const padB = 18;

  const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const getMae = (model: string, m: number) =>
    benchmarks.eval_by_month.find((r) => r.model === model && Number(r.group) === m)?.MAE ?? 0.1;

  const ridgeVals = months.map((m) => getMae("Ridge", m));
  const persVals = months.map((m) => getMae("Persistence", m));
  const maxMae = Math.max(0.22, ...persVals);

  const xAt = (i: number) => padL + (i / 11) * (width - padL - padR);
  const yAt = (v: number) => padT + ((maxMae - v) / maxMae) * (height - padT - padB);

  // Smooth cubic bezier mountain ridge approximation
  const buildSmooth = (vals: number[]) => {
    const pts = vals.map((v, i) => ({ x: xAt(i), y: yAt(v) }));
    let d = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      d += ` C ${mx.toFixed(1)},${pts[i].y.toFixed(1)} ${mx.toFixed(1)},${pts[i + 1].y.toFixed(1)} ${pts[i + 1].x.toFixed(1)},${pts[i + 1].y.toFixed(1)}`;
    }
    return d;
  };

  const persLine = buildSmooth(persVals);
  const ridgeLine = buildSmooth(ridgeVals);
  const baseY = height - padB;
  const persArea = `${persLine} L ${xAt(11).toFixed(1)},${baseY} L ${xAt(0).toFixed(1)},${baseY} Z`;
  const ridgeArea = `${ridgeLine} L ${xAt(11).toFixed(1)},${baseY} L ${xAt(0).toFixed(1)},${baseY} Z`;

  return (
    <HudFrame
      title="STATISTICAL PEAK // RIDGE VS BASELINE"
      subtitle="Monthly MAE (°C) mountain curve • Mar–May spring barrier zone"
      codeTag="D"
      className="space-y-2.5"
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-24 block bg-[#07090B] border border-[#1A1E25]">
        <defs>
          <linearGradient id="persPeakGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF9F1C" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#FF9F1C" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="ridgePeakGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F4F6F8" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#F4F6F8" stopOpacity="0.05" />
          </linearGradient>
        </defs>

        {[0.05, 0.1, 0.15, 0.2].map((lvl) => (
          <g key={lvl}>
            <line
              x1={padL}
              y1={yAt(lvl)}
              x2={width - padR}
              y2={yAt(lvl)}
              stroke="rgba(255,255,255,0.06)"
            />
            <text x={3} y={yAt(lvl) + 3} fill="#7E8691" fontSize="7.5" fontFamily="Share Tech Mono">
              {lvl.toFixed(2)}
            </text>
          </g>
        ))}

        {/* Spring barrier band Mar-May */}
        <rect
          x={xAt(2)}
          y={padT}
          width={xAt(4) - xAt(2)}
          height={baseY - padT}
          fill="rgba(255,59,48,0.10)"
        />

        <path d={persArea} fill="url(#persPeakGrad)" />
        <path d={persLine} fill="none" stroke="#FF9F1C" strokeWidth="1.2" />
        <path d={ridgeArea} fill="url(#ridgePeakGrad)" />
        <path d={ridgeLine} fill="none" stroke="#F4F6F8" strokeWidth="1.6" />

        {months.map(
          (m, idx) =>
            idx % 2 === 0 && (
              <text
                key={m}
                x={xAt(idx)}
                y={height - 4}
                textAnchor="middle"
                fill="#7E8691"
                fontSize="7.5"
                fontFamily="Share Tech Mono"
              >
                {monthNames[idx]}
              </text>
            )
        )}
      </svg>

      {/* Two Structured Event Summary Cards (matching flight cards in reference) */}
      <div className="grid grid-cols-2 gap-2 font-mono">
        <div className="border border-[#23272E] bg-[#080A0D] p-2">
          <div className="flex items-center justify-between text-[9px] text-[#7E8691]">
            <span>LATEST OBSERVED</span>
            <span className="text-[#FF9F1C]">{obs.latest_month.slice(0, 7)}</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-display text-lg font-bold tabular-nums text-[#F4F6F8]">
              {obs.latest_oni_c >= 0 ? "+" : ""}
              {obs.latest_oni_c.toFixed(2)}°C
            </span>
            <span className="text-[10px] text-[#CBD5E1]">{obs.latest_observed_phase}</span>
          </div>
          <p className="mt-0.5 text-[9px] text-[#7E8691] truncate">
            RONI {obs.latest_roni_c >= 0 ? "+" : ""}
            {obs.latest_roni_c.toFixed(2)} • SOI {obs.latest_soi_3m.toFixed(1)}
          </p>
        </div>

        <div className="border border-[#FF9F1C]/45 bg-[#FF9F1C]/10 p-2">
          <div className="flex items-center justify-between text-[9px] text-[#FFB703]">
            <span>RIDGE FORECAST</span>
            <span>{prediction.target_month.slice(0, 7)}</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-display text-lg font-bold tabular-nums text-[#F4F6F8]">
              {prediction.predicted_oni_next_month >= 0 ? "+" : ""}
              {prediction.predicted_oni_next_month.toFixed(2)}°C
            </span>
            <span className="text-[10px] text-[#FFB703]">{prediction.predicted_phase}</span>
          </div>
          <p className="mt-0.5 text-[9px] text-[#CBD5E1] truncate">
            Lead: 1M • Val MAE 0.0783°C
          </p>
        </div>
      </div>
    </HudFrame>
  );
}
