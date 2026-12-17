import { useEffect, useState } from "react";
import type {
  EnsoRegionProfile,
  MonthlyObservation,
  PacificObservations,
  PredictionResult,
} from "../types/enso";
import { HudFrame } from "./HudFrame";

interface TacticalLeftIdentityProps {
  obs: PacificObservations;
  prediction: PredictionResult;
  regions: EnsoRegionProfile[];
  history13: MonthlyObservation[];
}

function useCountUp(target: number): number {
  const [val, setVal] = useState(target);
  useEffect(() => {
    const start = val;
    const diff = target - start;
    if (Math.abs(diff) < 1e-4) {
      setVal(target);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 550);
      setVal(start + diff * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return val;
}

export function TacticalLeftIdentity({
  obs,
  prediction,
  regions,
  history13,
}: TacticalLeftIdentityProps) {
  const animLatestOni = useCountUp(obs.latest_oni_c);
  const animPredOni = useCountUp(prediction.predicted_oni_next_month);
  const animRoni = useCountUp(obs.latest_roni_c);
  const animSoi = useCountUp(obs.latest_soi_3m);

  // Mini regional list: Nino 3.4, Peru, Indonesia, Bay of Bengal
  const miniList = [
    { label: "NINO 3.4", val: obs.latest_oni_c },
    { label: "PERU 1+2", val: regions.find((r) => r.id === "peru")?.local_sst_c ?? obs.latest_oni_c },
    { label: "MARITIME", val: regions.find((r) => r.id === "indonesia")?.local_sst_c ?? -0.3 },
    { label: "BAY BENGAL", val: regions.find((r) => r.id === "bob")?.local_sst_c ?? 0.3 },
  ];

  // Build mini filled area sparkline from recent 13 ONI values
  const vals = history13.map((h) => h.oni_anomaly_c).concat(prediction.predicted_oni_next_month);
  const minV = Math.min(-1.2, ...vals);
  const maxV = Math.max(2.6, ...vals);
  const w = 180;
  const h = 48;
  const pts = vals.map((v, i) => {
    const x = (i / Math.max(1, vals.length - 1)) * w;
    const y = h - 4 - ((v - minV) / Math.max(0.1, maxV - minV)) * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const areaPath = `M 0,${h} L ${pts.join(" L ")} L ${w},${h} Z`;
  const linePath = `M ${pts.join(" L ")}`;

  return (
    <HudFrame className="space-y-3">
      {/* Top Identity + 2x2 KPIs */}
      <div className="grid grid-cols-12 gap-2.5 items-center">
        {/* Stylized ENSO Wireframe Icon Box */}
        <div className="col-span-4 border border-[#23272E] bg-[#07090B] p-2 flex flex-col items-center justify-center">
          <svg viewBox="0 0 80 56" className="w-full h-12">
            <ellipse cx="40" cy="28" rx="30" ry="18" fill="none" stroke="#7E8691" strokeWidth="1" />
            <ellipse cx="40" cy="28" rx="14" ry="18" fill="none" stroke="#4B5563" strokeWidth="0.9" />
            <line x1="8" y1="28" x2="72" y2="28" stroke="#4B5563" strokeDasharray="3 2" strokeWidth="0.9" />
            <path
              d="M 10,30 Q 25,14 40,28 T 70,22"
              fill="none"
              stroke="#FF9F1C"
              strokeWidth="2"
            />
            <circle cx="52" cy="24" r="3" fill="#FF3B30" />
          </svg>
          <span className="mt-1 font-mono text-[9px] tracking-widest text-[#CBD5E1]">
            GRIM // RIDGE
          </span>
        </div>

        {/* 2x2 Big Bold Tabular KPIs */}
        <div className="col-span-8 grid grid-cols-2 gap-x-3 gap-y-2">
          <div>
            <span className="block font-mono text-[9px] uppercase text-[#7E8691]">
              LATEST ONI ({obs.latest_month.slice(0, 7)})
            </span>
            <span className="font-display text-2xl font-bold tabular-nums text-[#FF9F1C] leading-none">
              {animLatestOni >= 0 ? "+" : ""}
              {animLatestOni.toFixed(2)}°
            </span>
          </div>
          <div>
            <span className="block font-mono text-[9px] uppercase text-[#7E8691]">
              PREDICTED ({prediction.target_month.slice(0, 7)})
            </span>
            <span className="font-display text-2xl font-bold tabular-nums text-[#F4F6F8] leading-none">
              {animPredOni >= 0 ? "+" : ""}
              {animPredOni.toFixed(2)}°
            </span>
          </div>
          <div>
            <span className="block font-mono text-[9px] uppercase text-[#7E8691]">RONI INDEX</span>
            <span className="font-display text-xl font-bold tabular-nums text-[#F4F6F8] leading-none">
              {animRoni >= 0 ? "+" : ""}
              {animRoni.toFixed(2)}°
            </span>
          </div>
          <div>
            <span className="block font-mono text-[9px] uppercase text-[#7E8691]">SOI 3-MONTH</span>
            <span className="font-display text-xl font-bold tabular-nums text-[#38BDF8] leading-none">
              {animSoi >= 0 ? "+" : ""}
              {animSoi.toFixed(1)}
            </span>
          </div>
        </div>
      </div>

      {/* Daily Regional Telemetry Volume + Mini Sparkline */}
      <div className="border-t border-[#1D2128] pt-2.5">
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#F4F6F8]">
            DAILY REGIONAL TELEMETRY VOLUME
          </h3>
          <span className="font-mono text-[9px] text-[#7E8691] truncate">
            Regional SST vs Predicted Signal
          </span>
        </div>

        <div className="grid grid-cols-12 gap-2 items-center">
          <div className="col-span-5 space-y-1 font-mono text-[10px]">
            {miniList.map((item, i) => (
              <div key={item.label} className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
                  <span
                    className="h-1.5 w-1.5"
                    style={{
                      backgroundColor:
                        i === 0 ? "#FF3B30" : i === 1 ? "#FF9F1C" : i === 2 ? "#38BDF8" : "#34D399",
                    }}
                  />
                  {item.label}
                </span>
                <span className="tabular-nums text-[#F4F6F8]">
                  {item.val >= 0 ? "+" : ""}
                  {item.val.toFixed(2)}
                </span>
              </div>
            ))}
          </div>

          <div className="col-span-7 border border-[#1E232A] bg-[#07090B] p-1.5">
            <div className="flex justify-between font-mono text-[9px] text-[#7E8691] mb-0.5">
              <span>SIGNAL ENVELOPE</span>
              <span className="text-[#FF9F1C]">{prediction.predicted_phase.toUpperCase()}</span>
            </div>
            <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-11 block">
              <defs>
                <linearGradient id="l1SparkGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F4F6F8" stopOpacity="0.65" />
                  <stop offset="100%" stopColor="#F4F6F8" stopOpacity="0.04" />
                </linearGradient>
              </defs>
              <path d={areaPath} fill="url(#l1SparkGrad)" />
              <path d={linePath} fill="none" stroke="#F4F6F8" strokeWidth="1.5" />
            </svg>
          </div>
        </div>
      </div>
    </HudFrame>
  );
}
