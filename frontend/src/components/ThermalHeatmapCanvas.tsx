import { useEffect, useRef, useState } from "react";
import { Thermometer } from "lucide-react";
import type { SstGridPayload } from "../types/enso";

interface ThermalHeatmapCanvasProps {
  sstGrid: SstGridPayload;
}

function interpolateThermalRgb(val: number): [number, number, number] {
  // Smooth color ramp: -2.5 (ice-blue) -> 0 (deep slate) -> +1.5 (orange) -> +3.0 (scarlet)
  const clamped = Math.max(-2.5, Math.min(3.0, val));
  if (clamped < 0) {
    const t = (clamped + 2.5) / 2.5; // 0 at -2.5, 1 at 0
    const r = Math.round(56 + (26 - 56) * t);
    const g = Math.round(189 + (34 - 189) * t);
    const b = Math.round(248 + (52 - 248) * t);
    return [r, g, b];
  }
  if (clamped < 1.3) {
    const t = clamped / 1.3;
    const r = Math.round(26 + (255 - 26) * t);
    const g = Math.round(34 + (152 - 34) * t);
    const b = Math.round(52 + (45 - 52) * t);
    return [r, g, b];
  }
  const t = (clamped - 1.3) / 1.7;
  const r = Math.round(255);
  const g = Math.round(152 + (62 - 152) * t);
  const b = Math.round(45 + (62 - 45) * t);
  return [r, g, b];
}

export function ThermalHeatmapCanvas({ sstGrid }: ThermalHeatmapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    lat: number;
    lon: number;
    val: number;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sstGrid.grid.length || !sstGrid.grid[0].length) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const rows = sstGrid.grid.length;
    const cols = sstGrid.grid[0].length;
    const img = ctx.createImageData(width, height);

    for (let y = 0; y < height; y++) {
      // Top row corresponds to max lat (north), bottom row to min lat (south)
      const latRatio = 1 - y / (height - 1);
      const fy = latRatio * (rows - 1);
      const r0 = Math.floor(fy);
      const r1 = Math.min(rows - 1, r0 + 1);
      const wy = fy - r0;

      for (let x = 0; x < width; x++) {
        const fx = (x / (width - 1)) * (cols - 1);
        const c0 = Math.floor(fx);
        const c1 = Math.min(cols - 1, c0 + 1);
        const wx = fx - c0;

        const v00 = sstGrid.grid[r0][c0];
        const v01 = sstGrid.grid[r0][c1];
        const v10 = sstGrid.grid[r1][c0];
        const v11 = sstGrid.grid[r1][c1];

        const interp =
          v00 * (1 - wx) * (1 - wy) +
          v01 * wx * (1 - wy) +
          v10 * (1 - wx) * wy +
          v11 * wx * wy;

        const [r, g, b] = interpolateThermalRgb(interp);
        const idx = (y * width + x) * 4;
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 240;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [sstGrid]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !sstGrid.lats.length || !sstGrid.lons.length) return;
    const rect = canvas.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const yPct = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));

    const rIdx = Math.round(yPct * (sstGrid.lats.length - 1));
    const cIdx = Math.round(xPct * (sstGrid.lons.length - 1));
    setHoverInfo({
      lat: sstGrid.lats[rIdx],
      lon: sstGrid.lons[cIdx],
      val: sstGrid.grid[rIdx]?.[cIdx] ?? 0,
    });
  };

  return (
    <div className="grim-glass rounded-3xl p-5 md:p-6 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Thermometer className="h-4 w-4 text-orange-300" />
          <h3 className="font-display text-sm font-bold text-white">
            Ocean SST Anomaly Thermal Contour
          </h3>
        </div>
        <span className="font-mono text-[10px] text-slate-400">
          {hoverInfo
            ? `${hoverInfo.lat >= 0 ? `${hoverInfo.lat}°N` : `${Math.abs(hoverInfo.lat)}°S`}, ${
                hoverInfo.lon <= 180 ? `${hoverInfo.lon}°E` : `${360 - hoverInfo.lon}°W`
              }: ${hoverInfo.val >= 0 ? "+" : ""}${hoverInfo.val.toFixed(2)} °C`
            : "Hover contour for cell readout"}
        </span>
      </div>

      <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0B0E17]">
        <canvas
          ref={canvasRef}
          width={360}
          height={130}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverInfo(null)}
          className="w-full h-36 block cursor-crosshair"
        />
        <div className="flex justify-between px-3 py-1.5 text-[10px] font-mono text-slate-400 bg-[#080A11]/90 border-t border-white/[0.06]">
          <span>40°E (W. Indian)</span>
          <span>120°E (Maritime)</span>
          <span>180° (Date Line)</span>
          <span>80°W (Peru Coast)</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
        <div className="flex items-center gap-2">
          <span>-2.5°C</span>
          <div className="h-2 w-28 rounded-full grim-sunset-bar" />
          <span>+3.0°C</span>
        </div>
        <span className="truncate max-w-md" title={sstGrid.provenance}>
          Provenance: {sstGrid.provenance}
        </span>
      </div>
    </div>
  );
}
