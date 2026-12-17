import { useState } from "react";
import type { ImpactMatrixCell } from "../types/enso";
import { HudFrame } from "./HudFrame";

interface MonthlyImpactMatrixProps {
  matrix: ImpactMatrixCell[];
}

export function MonthlyImpactMatrix({ matrix }: MonthlyImpactMatrixProps) {
  const [selected, setSelected] = useState<ImpactMatrixCell | null>(
    matrix[matrix.length - 1] || null
  );

  // Organize 35 months into 5 rows x 7 columns like reference dot-matrix calendar
  const cells = matrix.slice(-35);
  const rows: ImpactMatrixCell[][] = [];
  for (let r = 0; r < 5; r++) {
    rows.push(cells.slice(r * 7, r * 7 + 7));
  }

  return (
    <HudFrame
      title="MONTHLY ENSO IMPACT MATRIX"
      subtitle={
        selected
          ? `${selected.label}: ONI ${selected.oni_anomaly_c >= 0 ? "+" : ""}${selected.oni_anomaly_c.toFixed(2)}°C • RONI ${selected.roni_anomaly_c >= 0 ? "+" : ""}${selected.roni_anomaly_c.toFixed(2)}°C • SOI ${selected.soi_3month.toFixed(1)}`
          : "35-month anomaly intensity dot grid (hover or click node)"
      }
      codeTag="E"
    >
      <div className="border border-[#1A1E25] bg-[#07090B] p-2.5">
        <div className="grid grid-cols-8 gap-1 text-center font-mono text-[9px] text-[#7E8691] mb-1.5">
          <span>SPAN</span>
          <span>M1</span>
          <span>M2</span>
          <span>M3</span>
          <span>M4</span>
          <span>M5</span>
          <span>M6</span>
          <span>M7</span>
        </div>
        <div className="space-y-1.5">
          {rows.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-8 gap-1 items-center">
              <span className="font-mono text-[9px] text-[#7E8691] text-center">
                {row[0]?.label.slice(2, 7) || `R${rIdx + 1}`}
              </span>
              {row.map((cell) => {
                const isSelected = selected?.date === cell.date;
                const isWarm = cell.oni_anomaly_c >= 0.5;
                const isCool = cell.oni_anomaly_c <= -0.5;
                const radiusPx = Math.round(6 + cell.intensity * 11);
                const dotColor = isWarm ? "#FF9F1C" : isCool ? "#38BDF8" : "#D1D5DB";

                return (
                  <button
                    key={cell.date}
                    type="button"
                    onMouseEnter={() => setSelected(cell)}
                    onClick={() => setSelected(cell)}
                    title={`${cell.label}: ONI ${cell.oni_anomaly_c >= 0 ? "+" : ""}${cell.oni_anomaly_c.toFixed(2)}°C`}
                    className="flex h-6 items-center justify-center focus:outline-none"
                  >
                    <span
                      className="rounded-full transition-all"
                      style={{
                        width: `${radiusPx}px`,
                        height: `${radiusPx}px`,
                        backgroundColor: dotColor,
                        opacity: 0.35 + cell.intensity * 0.65,
                        boxShadow: isSelected
                          ? `0 0 14px ${dotColor}, 0 0 0 2px #F4F6F8`
                          : cell.intensity > 0.55
                          ? `0 0 10px ${dotColor}`
                          : "none",
                      }}
                    />
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </HudFrame>
  );
}
