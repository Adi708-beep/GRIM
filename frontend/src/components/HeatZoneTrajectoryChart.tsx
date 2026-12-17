import { useState } from "react";
import type { MonthlyObservation, PredictionResult } from "../types/enso";
import { HudFrame } from "./HudFrame";

interface HeatZoneTrajectoryChartProps {
  history13: MonthlyObservation[];
  prediction: PredictionResult;
}

export function HeatZoneTrajectoryChart({
  history13,
  prediction,
}: HeatZoneTrajectoryChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 340;
  const height = 112;
  const padL = 26;
  const padR = 12;
  const padT = 10;
  const padB = 20;

  const series = history13.map((d, i) => ({
    label: d.date.slice(2, 7),
    oni: d.oni_anomaly_c,
    roni: d.roni_anomaly_c,
    step: i - (history13.length - 1),
  }));
  series.push({
    label: prediction.target_month.slice(2, 7),
    oni: prediction.predicted_oni_next_month,
    roni: history13[history13.length - 1]?.roni_anomaly_c ?? 0,
    step: 1,
  });

  const allVals = series.flatMap((s) => [s.oni, s.roni]);
  const minV = Math.min(-1.5, Math.floor(Math.min(...allVals)) - 0.2);
  const maxV = Math.max(2.6, Math.ceil(Math.max(...allVals)) + 0.2);

  const xAt = (i: number) =>
    padL + (i / Math.max(1, series.length - 1)) * (width - padL - padR);
  const yAt = (v: number) =>
    padT + ((maxV - v) / Math.max(0.1, maxV - minV)) * (height - padT - padB);

  const hovered = hoverIdx !== null ? series[hoverIdx] : null;

  return (
    <HudFrame
      title="HEAT ZONE TRAJECTORY CURVE"
      subtitle={
        hovered
          ? `${hovered.label}: ONI ${hovered.oni >= 0 ? "+" : ""}${hovered.oni.toFixed(2)}°C | RONI ${hovered.roni >= 0 ? "+" : ""}${hovered.roni.toFixed(2)}°C`
          : "Dual ONI (white) & RONI (amber) scatter wave (-12M to +1M)"
      }
      codeTag="A"
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-28 block bg-[#07090B] border border-[#1A1E25]">
        {[-1, 0, 1, 2].map((lvl) => (
          <g key={lvl}>
            <line
              x1={padL}
              y1={yAt(lvl)}
              x2={width - padR}
              y2={yAt(lvl)}
              stroke={lvl === 0 ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.06)"}
              strokeDasharray={lvl === 0 ? undefined : "2 3"}
            />
            <text x={5} y={yAt(lvl) + 3} fill="#7E8691" fontSize="8" fontFamily="Share Tech Mono">
              {lvl}
            </text>
          </g>
        ))}

        {/* Dotted particle wave lines matching reference [A] */}
        <path
          d={series.map((s, i) => `${i === 0 ? "M" : "L"} ${xAt(i)},${yAt(s.oni)}`).join(" ")}
          fill="none"
          stroke="rgba(244,246,248,0.45)"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <path
          d={series.map((s, i) => `${i === 0 ? "M" : "L"} ${xAt(i)},${yAt(s.roni)}`).join(" ")}
          fill="none"
          stroke="rgba(255,159,28,0.45)"
          strokeWidth="1"
          strokeDasharray="2 2"
        />

        {series.map((s, i) => {
          const cx = xAt(i);
          const cyOni = yAt(s.oni);
          const cyRoni = yAt(s.roni);
          const isPred = i === series.length - 1;
          return (
            <g
              key={s.label + i}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-crosshair"
            >
              {/* Micro scatter dispersion */}
              <circle cx={cx - 2} cy={cyOni + 2.5} r="1" fill="#7E8691" opacity="0.65" />
              <circle cx={cx + 2.5} cy={cyRoni - 2} r="1" fill="#FFB703" opacity="0.65" />
              <circle
                cx={cx}
                cy={cyRoni}
                r={isPred ? 2.5 : 2.1}
                fill="#FF9F1C"
              />
              <circle
                cx={cx}
                cy={cyOni}
                r={isPred ? 3.5 : 2.3}
                fill={isPred ? "#FF3B30" : "#F4F6F8"}
                stroke={isPred ? "#F4F6F8" : "none"}
                strokeWidth="1"
              />
              {i % 3 === 0 && (
                <text
                  x={cx}
                  y={height - 5}
                  textAnchor="middle"
                  fill="#7E8691"
                  fontSize="7.5"
                  fontFamily="Share Tech Mono"
                >
                  {s.step === 0 ? "t" : s.step > 0 ? "+1M" : `${s.step}M`}
                </text>
              )}
              <rect x={cx - 8} y={padT} width="16" height={height - padT - padB} fill="transparent" />
            </g>
          );
        })}
      </svg>
    </HudFrame>
  );
}
