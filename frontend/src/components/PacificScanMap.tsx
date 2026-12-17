import { motion } from "framer-motion";
import { Compass, MapPin } from "lucide-react";
import type { SstGridPayload, SstMarker } from "../types/enso";

interface PacificScanMapProps {
  sstGrid: SstGridPayload;
  selectedMarkerId: string;
  onSelectMarker: (marker: SstMarker) => void;
}

// Convert geo coords (lon 40..280E, lat -24..+24) to SVG viewBox (0..900, 0..360)
function projectLon(lon: number): number {
  return ((lon - 35) / 255) * 860 + 20;
}

function projectLat(lat: number): number {
  return ((24 - lat) / 48) * 320 + 20;
}

function anomalyColor(val: number): string {
  if (val >= 1.5) return "#FF4D4D";
  if (val >= 0.5) return "#FF8A3D";
  if (val > -0.5) return "#94A3B8";
  if (val > -1.5) return "#60A5FA";
  return "#38BDF8";
}

export function PacificScanMap({
  sstGrid,
  selectedMarkerId,
  onSelectMarker,
}: PacificScanMapProps) {
  const activeMarker =
    sstGrid.markers.find((m) => m.id === selectedMarkerId) || sstGrid.markers[0];

  // Niño 3.4 box: 5N..-5S, 190E..240E (170W..120W)
  const n34X = projectLon(190);
  const n34W = projectLon(240) - n34X;
  const n34Y = projectLat(5);
  const n34H = projectLat(-5) - n34Y;

  return (
    <div className="grim-glass rounded-3xl p-5 md:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-sky-300" />
            <h2 className="font-display text-base font-bold text-white">
              Equatorial Pacific & Indian Ocean Telemetry Map
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Click any ocean buoy/box marker to inspect Niño 3.4, coastal, and IOD basin anomalies
          </p>
        </div>
        <span className="rounded-full bg-white/[0.06] border border-white/[0.09] px-3 py-1 text-[10px] font-mono text-slate-300">
          40°E – 80°W • 24°S – 24°N
        </span>
      </div>

      {/* Interactive Dark Geospatial SVG */}
      <div className="relative rounded-2xl bg-[#07090F] border border-white/[0.07] overflow-hidden">
        <svg
          viewBox="0 0 900 360"
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Equatorial Pacific and Indian Ocean Monitoring Map"
        >
          <defs>
            <radialGradient id="ninoGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FF5A4E" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#FF5A4E" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="ninaGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
            </radialGradient>
            <pattern id="gridDots" width="30" height="30" patternUnits="userSpaceOnUse">
              <circle cx="15" cy="15" r="0.9" fill="rgba(148,163,184,0.16)" />
            </pattern>
          </defs>

          <rect width="900" height="360" fill="#07090F" />
          <rect width="900" height="360" fill="url(#gridDots)" />

          {/* Equator & ±10° Lines */}
          <line
            x1="20"
            y1={projectLat(0)}
            x2="880"
            y2={projectLat(0)}
            stroke="rgba(148,163,184,0.22)"
            strokeDasharray="5 5"
          />
          <text x="26" y={projectLat(0) - 6} fill="#64748B" fontSize="9" fontFamily="JetBrains Mono">
            0° EQUATOR
          </text>
          <line
            x1="20"
            y1={projectLat(10)}
            x2="880"
            y2={projectLat(10)}
            stroke="rgba(148,163,184,0.08)"
          />
          <line
            x1="20"
            y1={projectLat(-10)}
            x2="880"
            y2={projectLat(-10)}
            stroke="rgba(148,163,184,0.08)"
          />

          {/* Simplified Stylized Landmasses (East Africa, India, SE Asia / Maritime Continent, Australia, Americas) */}
          {/* India & South Asia */}
          <path
            d={`M ${projectLon(68)},${projectLat(24)} L ${projectLon(89)},${projectLat(24)} L ${projectLon(87)},${projectLat(18)} L ${projectLon(78)},${projectLat(8)} L ${projectLon(72)},${projectLat(19)} Z`}
            fill="#141926"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
          />
          {/* SE Asia / Indonesia / Maritime Continent */}
          <path
            d={`M ${projectLon(96)},${projectLat(20)} L ${projectLon(109)},${projectLat(18)} L ${projectLon(105)},${projectLat(2)} L ${projectLon(97)},${projectLat(4)} Z`}
            fill="#141926"
            stroke="rgba(255,255,255,0.1)"
          />
          <path
            d={`M ${projectLon(112)},${projectLat(2)} L ${projectLon(142)},${projectLat(-2)} L ${projectLon(146)},${projectLat(-9)} L ${projectLon(114)},${projectLat(-8)} Z`}
            fill="#141926"
            stroke="rgba(255,255,255,0.1)"
          />
          {/* Northern Australia */}
          <path
            d={`M ${projectLon(114)},${projectLat(-20)} L ${projectLon(130)},${projectLat(-12)} L ${projectLon(143)},${projectLat(-11)} L ${projectLon(152)},${projectLat(-23)} L ${projectLon(114)},${projectLat(-24)} Z`}
            fill="#141926"
            stroke="rgba(255,255,255,0.11)"
          />
          {/* East Africa edge */}
          <path
            d={`M ${projectLon(35)},${projectLat(18)} L ${projectLon(51)},${projectLat(12)} L ${projectLon(42)},${projectLat(-2)} L ${projectLon(40)},${projectLat(-22)} L ${projectLon(35)},${projectLat(-22)} Z`}
            fill="#141926"
            stroke="rgba(255,255,255,0.11)"
          />
          {/* Central & Western South America edge */}
          <path
            d={`M ${projectLon(258)},${projectLat(22)} L ${projectLon(282)},${projectLat(12)} L ${projectLon(280)},${projectLat(-4)} L ${projectLon(287)},${projectLat(-22)} L ${projectLon(290)},${projectLat(-24)} L ${projectLon(290)},${projectLat(24)} Z`}
            fill="#141926"
            stroke="rgba(255,255,255,0.11)"
          />

          {/* Niño 3.4 Official Bounding Box */}
          <rect
            x={n34X}
            y={n34Y}
            width={n34W}
            height={n34H}
            rx="6"
            fill="rgba(255,138,61,0.10)"
            stroke="#FFB703"
            strokeWidth="1.4"
            strokeDasharray="4 3"
          />
          <text
            x={n34X + 6}
            y={n34Y - 6}
            fill="#FFB703"
            fontSize="9.5"
            fontFamily="JetBrains Mono"
            fontWeight="600"
          >
            NIÑO 3.4 (ONI REGION)
          </text>

          {/* Interactive Region Markers */}
          {sstGrid.markers.map((marker) => {
            const cx = projectLon(marker.lon);
            const cy = projectLat(marker.lat);
            const color = anomalyColor(marker.anomaly_c);
            const isSelected = marker.id === activeMarker?.id;
            const isWarm = marker.anomaly_c >= 0.5;

            return (
              <g
                key={marker.id}
                className="cursor-pointer"
                onClick={() => onSelectMarker(marker)}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 34 : 24}
                  fill={isWarm ? "url(#ninoGlow)" : "url(#ninaGlow)"}
                />
                {isSelected && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={14}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                    strokeDasharray="3 2"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 7.5 : 5.5}
                  fill={color}
                  stroke="#07090F"
                  strokeWidth="2"
                />
                <text
                  x={cx}
                  y={cy + 18}
                  textAnchor="middle"
                  fill={isSelected ? "#FFFFFF" : "#CBD5E1"}
                  fontSize="9"
                  fontFamily="JetBrains Mono"
                >
                  {marker.anomaly_c >= 0 ? "+" : ""}
                  {marker.anomaly_c.toFixed(2)}°C
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Region Detail Pill + Quick Region Selector */}
      {activeMarker && (
        <motion.div
          key={activeMarker.id}
          initial={{ opacity: 0.4, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0D1019] border border-white/[0.08] px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <MapPin className="h-4 w-4 text-amber-300 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-white">
                {activeMarker.name}{" "}
                <span className="font-mono text-slate-400 font-normal">
                  ({activeMarker.region})
                </span>
              </p>
              <p className="text-[11px] text-slate-400">
                {activeMarker.metric_label} • Status:{" "}
                <span className="text-slate-200">{activeMarker.status}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              className="font-mono text-base font-bold tabular-nums"
              style={{ color: anomalyColor(activeMarker.anomaly_c) }}
            >
              {activeMarker.anomaly_c >= 0 ? "+" : ""}
              {activeMarker.anomaly_c.toFixed(2)} °C
            </span>
          </div>
        </motion.div>
      )}
    </div>
  );
}
