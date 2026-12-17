import { useState } from "react";
import { TrendingUp } from "lucide-react";
import type { MonthlyObservation, PredictionResult } from "../types/enso";

interface OniHistoryChartProps {
  history13: MonthlyObservation[];
  extendedHistory: MonthlyObservation[];
  prediction: PredictionResult;
}

type WindowSize = 13 | 36 | 60;

export function OniHistoryChart({
  history13,
  extendedHistory,
  prediction,
}: OniHistoryChartProps) {
  const [windowSize, setWindowSize] = useState<WindowSize>(36);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sourceSeries = extendedHistory.length >= 13 ? extendedHistory : history13;
  const series = sourceSeries.slice(-windowSize);

  const width = 820;
  const height = 270;
  const padL = 44;
  const padR = 24;
  const padT = 22;
  const padB = 34;

  const allOni = series.map((d) => d.oni_anomaly_c).concat(prediction.predicted_oni_next_month);
  const minVal = Math.min(-1.8, Math.floor(Math.min(...allOni) * 2) / 2 - 0.3);
  const maxVal = Math.max(2.2, Math.ceil(Math.max(...allOni) * 2) / 2 + 0.3);

  const totalPoints = series.length + 1; // +1 for predicted target_month
  const xAt = (idx: number) =>
    padL + (idx / Math.max(1, totalPoints - 1)) * (width - padL - padR);
  const yAt = (val: number) =>
    padT + ((maxVal - val) / Math.max(0.1, maxVal - minVal)) * (height - padT - padB);

  const makePath = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ");

  const oniPath = makePath(series.map((d) => d.oni_anomaly_c));
  const roniPath = makePath(series.map((d) => d.roni_anomaly_c));
  const soiPath = makePath(series.map((d) => d.soi_3month));

  const lastObsIdx = series.length - 1;
  const predIdx = series.length;
  const inputStartIdx = Math.max(0, series.length - 13);

  const hoveredObs =
    hoverIdx !== null && hoverIdx < series.length ? series[hoverIdx] : null;

  return (
    <div className="grim-glass rounded-3xl p-5 md:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-amber-300" />
            <h3 className="font-display text-base font-bold text-white">
              Multi-Index ENSO Trajectory & Ridge Forecast
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            ONI, RONI, and 3-month SOI with shaded 13-month Ridge input window and next-month prediction
          </p>
        </div>

        <div className="inline-flex rounded-full bg-[#0A0C12] border border-white/[0.08] p-1 text-xs font-mono">
          {([13, 36, 60] as WindowSize[]).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWindowSize(w)}
              className={`rounded-full px-3 py-1 transition-all ${
                windowSize === w
                  ? "bg-sky-400 text-[#08111A] font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {w}M
            </button>
          ))}
        </div>
      </div>

      {/* Legend + Hover Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-amber-300">
            <span className="h-2 w-4 rounded-full bg-amber-400" /> ONI (°C)
          </span>
          <span className="inline-flex items-center gap-1.5 text-orange-300">
            <span className="h-2 w-4 rounded-full bg-orange-400" /> RONI (°C)
          </span>
          <span className="inline-flex items-center gap-1.5 text-sky-300">
            <span className="h-2 w-4 rounded-full bg-sky-400" /> SOI (3m)
          </span>
          <span className="inline-flex items-center gap-1.5 text-white">
            <span className="h-2.5 w-2.5 rounded-full bg-white ring-2 ring-sky-400" /> Ridge t+1
          </span>
        </div>
        <span className="text-slate-300 tabular-nums">
          {hoveredObs
            ? `${hoveredObs.date}: ONI ${hoveredObs.oni_anomaly_c.toFixed(2)} | RONI ${hoveredObs.roni_anomaly_c.toFixed(2)} | SOI ${hoveredObs.soi_3month.toFixed(1)}`
            : `Target ${prediction.target_month}: ${prediction.predicted_oni_next_month >= 0 ? "+" : ""}${prediction.predicted_oni_next_month.toFixed(4)} °C`}
        </span>
      </div>

      <div className="rounded-2xl bg-[#080A11] border border-white/[0.06] p-2">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block">
          {/* 13-month ML input window shading */}
          <rect
            x={xAt(inputStartIdx)}
            y={padT}
            width={Math.max(4, xAt(lastObsIdx) - xAt(inputStartIdx))}
            height={height - padT - padB}
            fill="rgba(56, 189, 248, 0.06)"
          />

          {/* Threshold lines +0.5, 0, -0.5 */}
          {[0.5, 0, -0.5].map((lvl) => (
            <g key={lvl}>
              <line
                x1={padL}
                y1={yAt(lvl)}
                x2={width - padR}
                y2={yAt(lvl)}
                stroke={
                  lvl === 0.5
                    ? "rgba(255,90,78,0.4)"
                    : lvl === -0.5
                    ? "rgba(56,189,248,0.4)"
                    : "rgba(148,163,184,0.22)"
                }
                strokeDasharray={lvl === 0 ? undefined : "4 4"}
              />
              <text
                x={6}
                y={yAt(lvl) + 3}
                fill="#64748B"
                fontSize="9.5"
                fontFamily="JetBrains Mono"
              >
                {lvl > 0 ? `+${lvl}` : lvl}
              </text>
            </g>
          ))}

          {/* Curves */}
          <path d={soiPath} fill="none" stroke="#38BDF8" strokeWidth="1.6" strokeOpacity="0.65" />
          <path d={roniPath} fill="none" stroke="#FF8A3D" strokeWidth="1.8" strokeOpacity="0.8" />
          <path d={oniPath} fill="none" stroke="#FFB703" strokeWidth="2.6" />

          {/* Forecast connector */}
          {lastObsIdx >= 0 && (
            <line
              x1={xAt(lastObsIdx)}
              y1={yAt(series[lastObsIdx].oni_anomaly_c)}
              x2={xAt(predIdx)}
              y2={yAt(prediction.predicted_oni_next_month)}
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeDasharray="4 3"
            />
          )}
          <circle
            cx={xAt(predIdx)}
            cy={yAt(prediction.predicted_oni_next_month)}
            r="5.5"
            fill="#FFFFFF"
            stroke="#38BDF8"
            strokeWidth="2.5"
          />

          {/* X-axis edge labels */}
          {series.length > 0 && (
            <>
              <text
                x={padL}
                y={height - 10}
                fill="#64748B"
                fontSize="10"
                fontFamily="JetBrains Mono"
              >
                {series[0].date.slice(0, 7)}
              </text>
              <text
                x={xAt(inputStartIdx)}
                y={height - 10}
                fill="#38BDF8"
                fontSize="10"
                fontFamily="JetBrains Mono"
              >
                13m Input Start ({series[inputStartIdx].date.slice(0, 7)})
              </text>
              <text
                x={xAt(predIdx)}
                y={height - 10}
                textAnchor="end"
                fill="#E2E8F0"
                fontSize="10"
                fontFamily="JetBrains Mono"
              >
                {prediction.target_month.slice(0, 7)}
              </text>
            </>
          )}

          {/* Hover capture columns */}
          {series.map((obs, idx) => (
            <rect
              key={obs.date}
              x={xAt(idx) - 6}
              y={padT}
              width="12"
              height={height - padT - padB}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
