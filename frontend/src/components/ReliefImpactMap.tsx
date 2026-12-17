import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Compass } from "lucide-react";
import { feature } from "topojson-client";
import land110m from "world-atlas/land-110m.json";
import type { ImpactRegionDetail } from "../types/enso";

export type AtlasLayerMode = "relief" | "ndvi" | "sst" | "precip";

interface ReliefImpactMapProps {
  regions: ImpactRegionDetail[];
  selectedRegion: ImpactRegionDetail;
  onSelectRegion: (region: ImpactRegionDetail) => void;
  onOpenDetail: (region: ImpactRegionDetail) => void;
  layerMode: AtlasLayerMode;
  tilt3D: boolean;
  zoom: number;
  resetSignal?: number;
  mapCaptureId?: string;
}

const SVG_W = 1000;
const SVG_H = 520;
const SVG_ASPECT = SVG_W / SVG_H;

// Equirectangular projection centered cleanly across 0° longitude with full global coverage
function projectLon(lon: number): number {
  return ((lon + 180) / 360) * SVG_W;
}

function projectLat(lat: number): number {
  return ((84 - lat) / 144) * SVG_H;
}

function buildWorldLandPaths(): string[] {
  const topo = land110m as unknown as {
    type: "Topology";
    objects: { land: unknown };
  };
  const geo = feature(topo as never, topo.objects.land as never) as unknown as {
    type: string;
    features?: Array<{ geometry: { type: string; coordinates: unknown } }>;
    geometry?: { type: string; coordinates: unknown };
  };

  const paths: string[] = [];

  const ringToPath = (ring: number[][]): string => {
    if (!ring.length) return "";
    const segments: string[] = [];
    let current = "";
    let prevLon = ring[0][0];
    let hasWrap = false;

    for (let i = 0; i < ring.length; i++) {
      const [lon, lat] = ring[i];
      const clampedLat = Math.max(-60, Math.min(84, lat));
      const x = projectLon(lon);
      const y = projectLat(clampedLat);
      if (i === 0) {
        current = `M${x.toFixed(1)},${y.toFixed(1)}`;
      } else if (Math.abs(lon - prevLon) > 160) {
        hasWrap = true;
        segments.push(current);
        current = `M${x.toFixed(1)},${y.toFixed(1)}`;
      } else {
        current += ` L${x.toFixed(1)},${y.toFixed(1)}`;
      }
      prevLon = lon;
    }
    segments.push(current);
    return hasWrap ? segments.join(" ") : `${segments[0]} Z`;
  };

  const addGeom = (geom: { type: string; coordinates: unknown }) => {
    if (geom.type === "Polygon") {
      const rings = geom.coordinates as number[][][];
      const combined = rings.map(ringToPath).join(" ");
      if (combined) paths.push(combined);
    } else if (geom.type === "MultiPolygon") {
      const polys = geom.coordinates as number[][][][];
      polys.forEach((rings) => {
        const combined = rings.map(ringToPath).join(" ");
        if (combined) paths.push(combined);
      });
    }
  };

  if (geo.type === "FeatureCollection" && geo.features) {
    geo.features.forEach((f) => addGeom(f.geometry));
  } else if (geo.geometry) {
    addGeom(geo.geometry);
  }
  return paths;
}

// Layered hexagonal/cluster dots matching the purple reference clusters
const HEX_OFFSETS: Array<[number, number, number]> = [
  [0, 0, 4.2],
  [-8, -5, 3.2],
  [8, -5, 3.2],
  [-8, 5, 3.2],
  [8, 5, 3.2],
  [0, -10, 2.7],
  [0, 10, 2.7],
  [-15, 0, 2.3],
  [15, 0, 2.3],
];

const FEATURED_CALLOUT_IDS = new Set([
  "nino34",
  "india_bob",
  "indonesia",
  "peru_ecuador",
  "australia",
  "amazon_brazil",
  "sw_us",
]);

export function ReliefImpactMap({
  regions,
  selectedRegion,
  onSelectRegion,
  onOpenDetail,
  layerMode,
  tilt3D,
  zoom,
  resetSignal = 0,
  mapCaptureId = "grim-atlas-map-capture",
}: ReliefImpactMapProps) {
  const landPaths = useMemo(() => buildWorldLandPaths(), []);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 960, h: 500 });
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingMap, setIsDraggingMap] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  // Measure actual stage dimensions so SVG and HTML overlay cards lock 1:1 on 1000:520 aspect
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (cw <= 0 || ch <= 0) return;
      let boxW = cw;
      let boxH = cw / SVG_ASPECT;
      if (boxH > ch) {
        boxH = ch;
        boxW = ch * SVG_ASPECT;
      }
      setStageBox({ w: Math.round(boxW), h: Math.round(boxH) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (resetSignal > 0) {
      setPan({ x: 0, y: 0 });
    }
  }, [resetSignal]);

  // Smooth pan toward selected region when zoomed > 1.05
  useEffect(() => {
    if (zoom <= 1.05) {
      setPan({ x: 0, y: 0 });
      return;
    }
    const targetX = projectLon(selectedRegion.lon);
    const targetY = projectLat(selectedRegion.lat);
    const offsetX = (SVG_W / 2 - targetX) * 0.45;
    const offsetY = (SVG_H / 2 - targetY) * 0.45;
    setPan({
      x: Math.max(-280, Math.min(280, offsetX)),
      y: Math.max(-150, Math.min(150, offsetY)),
    });
  }, [selectedRegion.id, selectedRegion.lat, selectedRegion.lon, zoom]);

  const ninoCore = regions.find((r) => r.id === "nino34") || regions[0];
  const corePt = {
    x: projectLon(ninoCore.lon),
    y: projectLat(ninoCore.lat),
  };

  const focusPt = {
    x: projectLon(selectedRegion.lon),
    y: projectLat(selectedRegion.lat),
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, [data-map-interactive='true']")) return;
    setIsDraggingMap(true);
    dragOriginRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingMap || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.x;
    const dy = e.clientY - dragOriginRef.current.y;
    setPan({
      x: Math.max(-320, Math.min(320, dragOriginRef.current.panX + dx)),
      y: Math.max(-180, Math.min(180, dragOriginRef.current.panY + dy)),
    });
  };

  const handlePointerUp = () => {
    setIsDraggingMap(false);
    dragOriginRef.current = null;
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropActive(false);
    const regionId = e.dataTransfer.getData("text/grim-region-id");
    if (!regionId) return;
    const found = regions.find((r) => r.id === regionId);
    if (found) {
      onSelectRegion(found);
    }
  };

  const layerColor = (reg: ImpactRegionDetail): string => {
    if (layerMode === "ndvi") {
      return reg.vegetationLossPct < -10 ? "#EC4899" : "#10B981";
    }
    if (layerMode === "sst") {
      return reg.sstAnomalyC >= 0.4 ? "#F97316" : "#3B82F6";
    }
    if (layerMode === "precip") {
      return reg.precipAnomalyPct < -10 ? "#F59E0B" : "#06B6D4";
    }
    return "#5B4DFF";
  };

  return (
    <div
      id={mapCaptureId}
      ref={stageRef}
      data-no-slide-swipe="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onDragOver={(e) => {
        e.preventDefault();
        setDropActive(true);
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={handleDrop}
      className={`relative h-full w-full overflow-hidden rounded-2xl bg-gradient-to-b from-[#FAFBFD] to-[#F3F5FA] border border-[#E8EDF6] select-none flex items-center justify-center transition-shadow ${
        isDraggingMap ? "cursor-grabbing" : "cursor-grab"
      } ${dropActive ? "ring-2 ring-[#5B4DFF] ring-offset-2" : ""}`}
    >
      {/* Top-Left Layer Badge */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 border border-[#E2E8F0] px-3 py-1 text-[11px] font-medium text-[#1E2433] shadow-sm">
          <Compass className="h-3.5 w-3.5 text-[#5B4DFF]" />
          <span>3D Topographic Impact Atlas</span>
          <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#5B4DFF]">
            {layerMode}
          </span>
        </span>
      </div>

      {/* Bottom-Left Layer Legend Pill */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-20 hidden sm:flex items-center gap-2 rounded-full bg-white/90 border border-[#E2E8F0] px-3 py-1 text-[10px] text-slate-500 shadow-sm">
        <span className="h-2 w-2 rounded-full bg-[#5B4DFF]" />
        <span>
          {layerMode === "relief"
            ? "Hydro-ecological teleconnections • Click hex nodes or drag chips"
            : layerMode === "ndvi"
            ? "NDVI Stress: Pink = vegetation loss, Emerald = greening"
            : layerMode === "sst"
            ? "SST Anomaly: Amber = basin warming, Blue = cooling"
            : "Precip Departure: Amber = deficit, Cyan = wet surge"}
        </span>
      </div>

      {/* Drop Zone Reticle Overlay during Drag */}
      {dropActive && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#5B4DFF]/5 backdrop-blur-[1px]">
          <div className="rounded-2xl border-2 border-dashed border-[#5B4DFF] bg-white/95 px-5 py-3 text-xs font-semibold text-[#5B4DFF] shadow-lg">
            Drop Region Card to Focus Telemetry &amp; Relief Camera
          </div>
        </div>
      )}

      {/* 3D Transform Viewport with locked 1000:520 overlay alignment */}
      <div
        data-relief-transform="true"
        className="relative shrink-0 transition-transform duration-500 ease-out"
        style={{
          width: `${stageBox.w}px`,
          height: `${stageBox.h}px`,
          transform: `${tilt3D ? "perspective(1150px) rotateX(16deg) scale(1.03)" : ""} translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: "center center",
        }}
      >
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="h-full w-full block"
          preserveAspectRatio="none"
        >
          <defs>
            {/* Sculpted 3D Hillshade Relief Gradients */}
            <linearGradient id="reliefBase" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="52%" stopColor="#E6EAF3" />
              <stop offset="100%" stopColor="#CFD6E6" />
            </linearGradient>

            <filter id="reliefExtrude" x="-8%" y="-8%" width="118%" height="122%">
              <feDropShadow dx="1.8" dy="4.2" stdDeviation="2.6" floodColor="#64748B" floodOpacity="0.28" />
            </filter>

            <filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <pattern id="topoLines" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
              <line x1="0" y1="0" x2="0" y2="14" stroke="#CBD5E1" strokeWidth="0.6" strokeOpacity="0.55" />
            </pattern>
          </defs>

          {/* Concentric Circular Radar / Degree Rings centered on active target (matching reference) */}
          <g className="transition-all duration-500">
            <circle cx={focusPt.x} cy={focusPt.y} r="105" fill="none" stroke="#E2E8F0" strokeWidth="1" />
            <circle cx={focusPt.x} cy={focusPt.y} r="175" fill="none" stroke="#CBD5E1" strokeWidth="1" strokeDasharray="3 5" />
            <circle cx={focusPt.x} cy={focusPt.y} r="255" fill="none" stroke="#E2E8F0" strokeWidth="1.2" />
            <circle cx={focusPt.x} cy={focusPt.y} r="345" fill="none" stroke="#EEF2F7" strokeWidth="18" strokeOpacity="0.7" />
            {Array.from({ length: 48 }).map((_, idx) => {
              const a = (idx / 48) * Math.PI * 2;
              const r1 = 168;
              const r2 = idx % 4 === 0 ? 184 : 176;
              return (
                <line
                  key={idx}
                  x1={focusPt.x + Math.cos(a) * r1}
                  y1={focusPt.y + Math.sin(a) * r1}
                  x2={focusPt.x + Math.cos(a) * r2}
                  y2={focusPt.y + Math.sin(a) * r2}
                  stroke="#CBD5E1"
                  strokeWidth="1"
                />
              );
            })}
          </g>

          {/* Equator Line */}
          <line
            x1="0"
            y1={projectLat(0)}
            x2={SVG_W}
            y2={projectLat(0)}
            stroke="#CBD5E1"
            strokeWidth="0.9"
            strokeDasharray="4 4"
            opacity="0.7"
          />

          {/* 3D Shaded Topographic Landmasses */}
          <g filter="url(#reliefExtrude)">
            {landPaths.map((d, idx) => (
              <path
                key={idx}
                d={d}
                fill="url(#reliefBase)"
                stroke="#F8FAFC"
                strokeWidth="0.9"
              />
            ))}
          </g>
          {/* Subtle Topographic Elevation Hatch Overlay */}
          <g opacity="0.45">
            {landPaths.map((d, idx) => (
              <path key={`topo-${idx}`} d={d} fill="url(#topoLines)" />
            ))}
          </g>

          {/* Curved Indigo Telemetry Arcs from Niño 3.4 Core to Impacted Regions */}
          {regions
            .filter((r) => r.id !== "nino34")
            .map((reg) => {
              const rx = projectLon(reg.lon);
              const ry = projectLat(reg.lat);
              const isSelected = reg.id === selectedRegion.id;
              const dx = rx - corePt.x;
              const dy = ry - corePt.y;
              const dist = Math.hypot(dx, dy);
              // Control point lifts gracefully above chord
              const mx = (corePt.x + rx) / 2;
              const my = (corePt.y + ry) / 2 - Math.min(115, dist * 0.28);
              const arcD = `M ${corePt.x.toFixed(1)},${corePt.y.toFixed(1)} Q ${mx.toFixed(1)},${my.toFixed(1)} ${rx.toFixed(1)},${ry.toFixed(1)}`;

              return (
                <g key={`arc-${reg.id}`}>
                  <path
                    d={arcD}
                    fill="none"
                    stroke={isSelected ? "#4F46E5" : "#6366F1"}
                    strokeWidth={isSelected ? 2.4 : 1.3}
                    strokeOpacity={isSelected ? 0.92 : 0.36}
                    filter={isSelected ? "url(#softGlow)" : undefined}
                  />
                  {isSelected && (
                    <circle r="3.4" fill="#EC4899">
                      <animateMotion dur="2.2s" repeatCount="indefinite" path={arcD} />
                    </circle>
                  )}
                </g>
              );
            })}

          {/* Purple-Indigo Hexagonal Hotspot Clusters */}
          {regions.map((reg) => {
            const cx = projectLon(reg.lon);
            const cy = projectLat(reg.lat);
            const isSelected = reg.id === selectedRegion.id;
            const dotHex = layerColor(reg);

            return (
              <g
                key={reg.id}
                data-map-interactive="true"
                onClick={() => onSelectRegion(reg)}
                className="cursor-pointer"
              >
                {/* Layer intensity halo */}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 34 : 22}
                  fill={dotHex}
                  opacity={layerMode === "relief" ? (isSelected ? 0.16 : 0.08) : 0.22}
                />

                {isSelected && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={20}
                    fill="none"
                    stroke="#5B4DFF"
                    strokeWidth="1.6"
                    strokeDasharray="3 3"
                  />
                )}

                {HEX_OFFSETS.map(([ox, oy, rad], i) => (
                  <circle
                    key={i}
                    cx={cx + ox}
                    cy={cy + oy}
                    r={isSelected ? rad * 1.15 : rad}
                    fill={dotHex}
                    opacity={Math.max(0.35, 1 - i * 0.08)}
                  />
                ))}
              </g>
            );
          })}
        </svg>

        {/* Floating White Callout Cards (pixel-locked to 1000:520 stage box) */}
        {regions
          .filter((r) => FEATURED_CALLOUT_IDS.has(r.id) || r.id === selectedRegion.id)
          .map((reg) => {
            const leftPct = (projectLon(reg.lon) / SVG_W) * 100;
            const topPct = (projectLat(reg.lat) / SVG_H) * 100;
            const isSelected = reg.id === selectedRegion.id;
            const placeBelow = reg.id === "peru_ecuador" || reg.id === "nino34";
            const metricDisplay =
              reg.id === "nino34"
                ? `${reg.sstAnomalyC >= 0 ? "+" : ""}${reg.sstAnomalyC.toFixed(2)} °C ONI`
                : layerMode === "precip"
                ? `${reg.precipAnomalyPct >= 0 ? "+" : ""}${reg.precipAnomalyPct.toFixed(0)}% Rain`
                : layerMode === "sst"
                ? `${reg.tempAnomalyC >= 0 ? "+" : ""}${reg.tempAnomalyC.toFixed(2)} °C Temp`
                : `${reg.vegetationLossPct.toFixed(1)}% Veg`;

            return (
              <motion.button
                key={`card-${reg.id}`}
                type="button"
                data-map-interactive="true"
                whileHover={{ scale: 1.04 }}
                onClick={() => onSelectRegion(reg)}
                onDoubleClick={() => onOpenDetail(reg)}
                style={{
                  left: `${Math.max(8, Math.min(92, leftPct))}%`,
                  top: `${Math.max(10, Math.min(86, placeBelow ? topPct + 4.5 : topPct - 4.5))}%`,
                }}
                className={`absolute -translate-x-1/2 ${
                  placeBelow ? "translate-y-0" : "-translate-y-full"
                } flex items-center gap-2 rounded-xl bg-white/95 px-2.5 py-1.5 text-left transition-all ${
                  isSelected
                    ? "border-2 border-[#5B4DFF] shadow-[0_12px_30px_rgba(91,77,255,0.28)] z-20"
                    : "border border-[#E2E8F0] shadow-[0_8px_22px_rgba(30,41,59,0.10)] z-10 hover:border-[#5B4DFF]/60"
                }`}
              >
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold text-white"
                  style={{ backgroundColor: reg.accentColor }}
                >
                  {reg.shortName.slice(0, 2).toUpperCase()}
                </span>
                <div className="leading-tight whitespace-nowrap">
                  <p className="text-[10px] font-medium text-slate-500">{reg.shortName}</p>
                  <p className="text-xs font-bold tabular-nums text-[#1E2433]">{metricDisplay}</p>
                </div>
              </motion.button>
            );
          })}
      </div>
    </div>
  );
}
