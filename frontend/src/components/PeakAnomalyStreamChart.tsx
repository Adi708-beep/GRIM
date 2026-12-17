import type { PeakEpisodeStream } from "../types/enso";
import { HudFrame } from "./HudFrame";

interface PeakAnomalyStreamChartProps {
  peakStream: PeakEpisodeStream[];
}

export function PeakAnomalyStreamChart({ peakStream }: PeakAnomalyStreamChartProps) {
  const width = 340;
  const height = 108;
  const padL = 24;
  const padR = 10;
  const padT = 12;
  const padB = 18;

  const allOni = peakStream.flatMap((ep) => ep.points.map((p) => p.oni));
  const minV = Math.min(-1.8, ...(allOni.length ? allOni : [-1.8]));
  const maxV = Math.max(2.7, ...(allOni.length ? allOni : [2.7]));

  const xAt = (offset: number) =>
    padL + ((offset + 6) / 12) * (width - padL - padR);
  const yAt = (oni: number) =>
    padT + ((maxV - oni) / Math.max(0.1, maxV - minV)) * (height - padT - padB);

  const colors = ["#F4F6F8", "#FF9F1C", "#38BDF8", "#FF3B30"];

  return (
    <HudFrame
      title="PEAK ANOMALY STREAM // ENSO EVENTS"
      subtitle="Historical El Niño & La Niña peak curves (±6M around peak)"
      codeTag="B"
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-24 block bg-[#07090B] border border-[#1A1E25]">
        {/* Baseline 0 */}
        <line
          x1={padL}
          y1={yAt(0)}
          x2={width - padR}
          y2={yAt(0)}
          stroke="rgba(255,255,255,0.18)"
          strokeDasharray="3 3"
        />
        <line
          x1={xAt(0)}
          y1={padT}
          x2={xAt(0)}
          y2={height - padB}
          stroke="rgba(255,159,28,0.28)"
          strokeDasharray="2 3"
        />

        {peakStream.map((ep, idx) => {
          const path = ep.points
            .map((p, i) => `${i === 0 ? "M" : "L"} ${xAt(p.offset).toFixed(1)},${yAt(p.oni).toFixed(1)}`)
            .join(" ");
          return (
            <path
              key={ep.id}
              d={path}
              fill="none"
              stroke={colors[idx % colors.length]}
              strokeWidth={idx === 0 || idx === 2 ? "1.6" : "1.2"}
              strokeOpacity="0.88"
            />
          );
        })}

        {[-6, -3, 0, 3, 6].map((off) => (
          <text
            key={off}
            x={xAt(off)}
            y={height - 4}
            textAnchor="middle"
            fill="#7E8691"
            fontSize="7.5"
            fontFamily="Share Tech Mono"
          >
            {off === 0 ? "PEAK" : `${off > 0 ? "+" : ""}${off}M`}
          </text>
        ))}
      </svg>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[9px] text-[#7E8691]">
        {peakStream.map((ep, idx) => (
          <span key={ep.id} className="inline-flex items-center gap-1">
            <span className="h-1.5 w-2.5" style={{ backgroundColor: colors[idx % colors.length] }} />
            {ep.label}
          </span>
        ))}
      </div>
    </HudFrame>
  );
}
