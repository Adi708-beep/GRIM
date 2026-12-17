import type { EnsoRegionProfile, MonthlyObservation, PredictionResult } from "../types/enso";
import { HudFrame } from "./HudFrame";

interface OceanicTelemetryCurveProps {
  history13: MonthlyObservation[];
  prediction: PredictionResult;
  regions: EnsoRegionProfile[];
}

export function OceanicTelemetryCurve({
  history13,
  prediction,
  regions,
}: OceanicTelemetryCurveProps) {
  const width = 340;
  const height = 105;
  const padL = 26;
  const padR = 14;
  const padT = 10;
  const padB = 18;

  const bobBase = regions.find((r) => r.id === "bob")?.local_sst_c ?? 0.35;
  const lastOni = history13[history13.length - 1]?.oni_anomaly_c || 1;
  const bobRatio = Math.abs(lastOni) > 0.05 ? bobBase / lastOni : 0.2;

  const pts = history13.map((d) => ({
    date: d.date.slice(2, 7),
    oni: d.oni_anomaly_c,
    roni: d.roni_anomaly_c,
    bob: Number((d.oni_anomaly_c * bobRatio).toFixed(2)),
  }));
  pts.push({
    date: prediction.target_month.slice(2, 7),
    oni: prediction.predicted_oni_next_month,
    roni: history13[history13.length - 1]?.roni_anomaly_c ?? 0,
    bob: Number((prediction.predicted_oni_next_month * bobRatio).toFixed(2)),
  });

  const all = pts.flatMap((p) => [p.oni, p.roni, p.bob]);
  const minV = Math.min(-1.5, Math.floor(Math.min(...all)) - 0.2);
  const maxV = Math.max(2.6, Math.ceil(Math.max(...all)) + 0.2);

  const xAt = (i: number) => padL + (i / Math.max(1, pts.length - 1)) * (width - padL - padR);
  const yAt = (v: number) =>
    padT + ((maxV - v) / Math.max(0.1, maxV - minV)) * (height - padT - padB);

  const pathFor = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");

  const targetX = xAt(pts.length - 1);

  return (
    <HudFrame
      title="OCEANIC TELEMETRY CURVE"
      subtitle="ONI (white), RONI (amber), BoB proxy (cyan) + t+1 Ridge projection"
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-24 block bg-[#07090B] border border-[#1A1E25]">
        {[-1, 0, 1, 2].map((lvl) => (
          <g key={lvl}>
            <line
              x1={padL}
              y1={yAt(lvl)}
              x2={width - padR}
              y2={yAt(lvl)}
              stroke="rgba(255,255,255,0.08)"
              strokeDasharray="2 3"
            />
            <text x={5} y={yAt(lvl) + 3} fill="#7E8691" fontSize="8" fontFamily="Share Tech Mono">
              {lvl}
            </text>
          </g>
        ))}

        {/* Vertical dashed marker at forecast target */}
        <line
          x1={targetX}
          y1={padT}
          x2={targetX}
          y2={height - padB}
          stroke="#FF3B30"
          strokeWidth="1"
          strokeDasharray="3 2"
        />

        <path d={pathFor(pts.map((p) => p.bob))} fill="none" stroke="#38BDF8" strokeWidth="1.4" />
        <path d={pathFor(pts.map((p) => p.roni))} fill="none" stroke="#FF9F1C" strokeWidth="1.5" />
        <path d={pathFor(pts.map((p) => p.oni))} fill="none" stroke="#F4F6F8" strokeWidth="2" />

        <circle
          cx={targetX}
          cy={yAt(prediction.predicted_oni_next_month)}
          r="3.2"
          fill="#FF3B30"
          stroke="#F4F6F8"
          strokeWidth="1"
        />

        {pts.map(
          (p, i) =>
            (i === 0 || i === 6 || i === pts.length - 2 || i === pts.length - 1) && (
              <text
                key={p.date + i}
                x={xAt(i)}
                y={height - 4}
                textAnchor={i === pts.length - 1 ? "end" : "middle"}
                fill={i === pts.length - 1 ? "#FF9F1C" : "#7E8691"}
                fontSize="7.5"
                fontFamily="Share Tech Mono"
              >
                {p.date}
              </text>
            )
        )}
      </svg>
    </HudFrame>
  );
}
