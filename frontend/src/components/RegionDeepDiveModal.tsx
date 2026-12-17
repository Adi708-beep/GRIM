import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CloudRain,
  FileDown,
  Flame,
  ShieldCheck,
  Sprout,
  Thermometer,
  Wind,
  X,
} from "lucide-react";
import type { ImpactRegionDetail, RegionalImpactsResponse } from "../types/enso";

interface RegionDeepDiveModalProps {
  open: boolean;
  onClose: () => void;
  region: ImpactRegionDetail;
  atlasData: RegionalImpactsResponse;
  onGeneratePdf: () => void;
  generatingPdf: boolean;
}

export function WeatherForecastSvg({ region }: { region: ImpactRegionDetail }) {
  const pts = region.predictedWeather6m;
  const W = 440;
  const H = 165;
  const padL = 34;
  const padR = 34;
  const padT = 18;
  const padB = 26;

  const tVals = pts.map((p) => p.tempAnomalyC);
  const pVals = pts.map((p) => p.precipAnomalyPct);
  const minT = Math.min(-1.5, ...tVals);
  const maxT = Math.max(2.6, ...tVals);
  const minP = Math.min(-40, ...pVals);
  const maxP = Math.max(60, ...pVals);

  const xAt = (i: number) => padL + (i / Math.max(1, pts.length - 1)) * (W - padL - padR);
  const yTemp = (v: number) => padT + ((maxT - v) / Math.max(0.1, maxT - minT)) * (H - padT - padB);
  const yPrecip = (v: number) => padT + ((maxP - v) / Math.max(1, maxP - minP)) * (H - padT - padB);

  const tPath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${xAt(i)},${yTemp(p.tempAnomalyC)}`).join(" ");
  const pPath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${xAt(i)},${yPrecip(p.precipAnomalyPct)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-40 block bg-white">
      <line x1={padL} y1={yTemp(0)} x2={W - padR} y2={yTemp(0)} stroke="#E2E8F0" strokeDasharray="3 3" />
      <path d={pPath} fill="none" stroke="#5B4DFF" strokeWidth="2.4" />
      <path d={tPath} fill="none" stroke="#EC4899" strokeWidth="2.4" />
      {pts.map((p, i) => (
        <g key={p.month}>
          <circle cx={xAt(i)} cy={yPrecip(p.precipAnomalyPct)} r="3.5" fill="#5B4DFF" />
          <circle cx={xAt(i)} cy={yTemp(p.tempAnomalyC)} r="3.5" fill="#EC4899" />
          <text
            x={xAt(i)}
            y={H - 8}
            textAnchor="middle"
            fill="#64748B"
            fontSize="9.5"
            fontFamily="Inter, sans-serif"
          >
            {p.month}
          </text>
        </g>
      ))}
      <text x={4} y={14} fill="#EC4899" fontSize="9" fontWeight="600">
        Temp °C
      </text>
      <text x={W - 4} y={14} textAnchor="end" fill="#5B4DFF" fontSize="9" fontWeight="600">
        Rain %
      </text>
    </svg>
  );
}

export function VegetationHealthSvg({ region }: { region: ImpactRegionDetail }) {
  const pts = region.vegetationSeries;
  const W = 440;
  const H = 165;
  const padL = 34;
  const padR = 18;
  const padT = 18;
  const padB = 26;

  const ndviVals = pts.map((p) => p.ndviAnomaly);
  const minN = Math.min(-0.25, ...ndviVals);
  const maxN = Math.max(0.2, ...ndviVals);

  const xAt = (i: number) => padL + (i / Math.max(1, pts.length - 1)) * (W - padL - padR);
  const yAt = (v: number) => padT + ((maxN - v) / Math.max(0.05, maxN - minN)) * (H - padT - padB);

  const path = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${xAt(i)},${yAt(p.ndviAnomaly)}`).join(" ");
  const baseY = yAt(0);
  const area = `${path} L ${xAt(pts.length - 1)},${baseY} L ${xAt(0)},${baseY} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-40 block bg-white">
      <line x1={padL} y1={baseY} x2={W - padR} y2={baseY} stroke="#CBD5E1" strokeDasharray="3 3" />
      <path d={area} fill="rgba(91, 77, 255, 0.14)" />
      <path d={path} fill="none" stroke="#5B4DFF" strokeWidth="2.3" />
      {pts.map((p, i) => (
        <g key={p.month}>
          <circle
            cx={xAt(i)}
            cy={yAt(p.ndviAnomaly)}
            r="3"
            fill={p.ndviAnomaly < 0 ? "#EC4899" : "#10B981"}
          />
          {i % 2 === 0 && (
            <text
              x={xAt(i)}
              y={H - 8}
              textAnchor="middle"
              fill="#64748B"
              fontSize="8.5"
              fontFamily="Inter, sans-serif"
            >
              {p.month.slice(2)}
            </text>
          )}
        </g>
      ))}
      <text x={4} y={14} fill="#5B4DFF" fontSize="9" fontWeight="600">
        NDVI Anom
      </text>
    </svg>
  );
}

export function RegionDeepDiveModal({
  open,
  onClose,
  region,
  atlasData,
  onGeneratePdf,
  generatingPdf,
}: RegionDeepDiveModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const sectorRows = [
    { label: "Agriculture & Crops", pct: region.lossBreakdown.agriculture, color: "#5B4DFF" },
    { label: "Vegetation & Forestry", pct: region.lossBreakdown.vegetation, color: "#EC4899" },
    { label: "Freshwater & Soil", pct: region.lossBreakdown.freshwater, color: "#3B82F6" },
    { label: "Hydropower & Energy", pct: region.lossBreakdown.energyHydro, color: "#F59E0B" },
    { label: "Coastal & Marine", pct: region.lossBreakdown.coastalMarine, color: "#14B8A6" },
    { label: "Wildfire & Heat Stress", pct: region.lossBreakdown.wildfire, color: "#EF4444" },
  ];

  return (
    <AnimatePresence>
      {open && (
        <div
          data-no-slide-swipe="true"
          onClick={onClose}
          className="absolute inset-0 z-50 flex items-center justify-center p-3 sm:p-6 pb-14 bg-slate-900/45 backdrop-blur-sm font-clean"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[86vh] overflow-y-auto rounded-[24px] bg-white border border-[#DDE3F0] p-6 text-[#1E2433] shadow-[0_24px_80px_rgba(15,23,42,0.22)] space-y-5"
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5EAF3] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 font-semibold text-[#5B4DFF]">
                    {atlasData.phase_driver} Driver ({atlasData.latest_oni_c >= 0 ? "+" : ""}
                    {atlasData.latest_oni_c.toFixed(2)} °C)
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] text-slate-600">
                    {region.lat.toFixed(1)}°, {region.lon.toFixed(1)}°
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] text-emerald-700">
                    Source: {atlasData.data_provenance}
                  </span>
                </div>
                <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[#111827]">
                  {region.name} — Regional Weather, Vegetation &amp; Loss Deep-Dive
                </h2>
                <p className="text-xs text-slate-500">{region.countryOrBasin}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onGeneratePdf}
                  disabled={generatingPdf}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B4DFF] hover:bg-[#4F46E5] px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 disabled:opacity-60 transition-colors"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>{generatingPdf ? "Generating PDF..." : "Generate PDF Report"}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-slate-500 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Row 1: Current Weather & Ocean Telemetry */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Thermometer className="h-3.5 w-3.5 text-[#EC4899]" />
                  <span>Temp / Anom</span>
                </div>
                <p className="mt-1 text-base font-bold tabular-nums">
                  {region.currentWeather.tempC}°C{" "}
                  <span className="text-xs text-[#EC4899]">
                    ({region.tempAnomalyC >= 0 ? "+" : ""}
                    {region.tempAnomalyC}°)
                  </span>
                </p>
              </div>

              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <CloudRain className="h-3.5 w-3.5 text-[#5B4DFF]" />
                  <span>Precip Depart</span>
                </div>
                <p className="mt-1 text-base font-bold tabular-nums">
                  {region.precipAnomalyPct >= 0 ? "+" : ""}
                  {region.precipAnomalyPct}%
                </p>
              </div>

              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Sprout className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Vegetation Loss</span>
                </div>
                <p className="mt-1 text-base font-bold tabular-nums text-[#EC4899]">
                  {region.vegetationLossPct}%
                </p>
              </div>

              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Wind className="h-3.5 w-3.5 text-sky-500" />
                  <span>Humidity / Wind</span>
                </div>
                <p className="mt-1 text-base font-bold tabular-nums">
                  {region.currentWeather.humidityPct}% • {region.currentWeather.windKmh}km/h
                </p>
              </div>

              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <Flame className="h-3.5 w-3.5 text-amber-500" />
                  <span>Drought SPI / Fire</span>
                </div>
                <p className="mt-1 text-base font-bold tabular-nums">
                  {region.droughtIndex} • {region.wildfireRisk.split(" ")[0]}
                </p>
              </div>

              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#5B4DFF]" />
                  <span>Ridge Skill</span>
                </div>
                <p className="mt-1 text-base font-bold tabular-nums text-[#5B4DFF]">
                  {region.confidencePct}%
                </p>
              </div>
            </div>

            {/* Row 2: Predicted 6-Month Weather Chart + 12-Month Vegetation NDVI Chart */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#E5EAF3] bg-[#FBFDFF] p-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Predicted Weather Trajectory (Next 6 Months)
                  </h3>
                  <span className="font-mono text-[10px] text-slate-500">
                    Temp (°C) &amp; Rainfall (%)
                  </span>
                </div>
                <WeatherForecastSvg region={region} />
              </div>

              <div className="rounded-2xl border border-[#E5EAF3] bg-[#FBFDFF] p-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Vegetation Health &amp; NDVI Anomaly (12-Month Series)
                  </h3>
                  <span className="font-mono text-[10px] text-slate-500">
                    Latest VCI: {region.vegetationSeries[region.vegetationSeries.length - 1]?.vci ?? 50}
                  </span>
                </div>
                <VegetationHealthSvg region={region} />
              </div>
            </div>

            {/* Row 3: Affected Crops Table + Sector Loss Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 rounded-2xl border border-[#E5EAF3] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-3">
                  Affected Crops &amp; Projected Economic Exposure
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-2">Crop / Commodity</th>
                        <th className="py-2 px-2 text-right">Exposed (M ha)</th>
                        <th className="py-2 px-2 text-right">Yield Delta</th>
                        <th className="py-2 px-2 text-right">Loss ($M)</th>
                        <th className="py-2 pl-2 text-right">Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {region.affectedCrops.map((crop) => (
                        <tr key={crop.crop}>
                          <td className="py-2 pr-2 font-semibold text-slate-800">{crop.crop}</td>
                          <td className="py-2 px-2 text-right text-slate-600">{crop.areaMha}</td>
                          <td
                            className={`py-2 px-2 text-right font-bold ${
                              crop.yieldImpactPct < 0 ? "text-[#EC4899]" : "text-emerald-600"
                            }`}
                          >
                            {crop.yieldImpactPct >= 0 ? "+" : ""}
                            {crop.yieldImpactPct}%
                          </td>
                          <td className="py-2 px-2 text-right font-mono">${crop.economicLossMUsd}M</td>
                          <td className="py-2 pl-2 text-right">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                crop.riskLevel === "High"
                                  ? "bg-rose-100 text-rose-700"
                                  : crop.riskLevel === "Moderate"
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {crop.riskLevel}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-[#E5EAF3] p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Sector Loss Breakdown (${region.estimatedLossUsdB}B Est.)
                </h3>
                {sectorRows.map((s) => (
                  <div key={s.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600">{s.label}</span>
                      <span className="font-mono font-semibold text-slate-800">{s.pct}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${s.pct}%`, backgroundColor: s.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Row 4: Mechanisms + Precautions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B4DFF]">
                  ENSO Teleconnection Mechanism &amp; Analogues
                </h3>
                <p className="text-xs leading-relaxed text-slate-700">{region.effectsSummary}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {region.historicalAnalogues.map((an) => (
                    <span
                      key={an}
                      className="rounded-lg bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-mono text-slate-600"
                    >
                      {an}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Precautions &amp; Adaptation Recommendations
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {region.precautions.map((p, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="font-mono font-bold text-[#5B4DFF]">0{idx + 1}.</span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
