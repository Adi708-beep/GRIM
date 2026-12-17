import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  ChevronRight,
  CloudRain,
  FileDown,
  Globe,
  GripVertical,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Sprout,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { ImpactRegionDetail, RegionalImpactsResponse } from "../types/enso";
import { generateRegionalPdfReport } from "../utils/pdfReportGenerator";
import {
  RegionDeepDiveModal,
  VegetationHealthSvg,
  WeatherForecastSvg,
} from "./RegionDeepDiveModal";
import { type AtlasLayerMode, ReliefImpactMap } from "./ReliefImpactMap";

interface ImpactAtlasPageProps {
  atlasData: RegionalImpactsResponse;
  onRefreshLive: () => void;
  isStreaming: boolean;
}

const LAYER_CYCLE: AtlasLayerMode[] = ["relief", "ndvi", "sst", "precip"];

export function ImpactAtlasPage({
  atlasData,
  onRefreshLive,
  isStreaming,
}: ImpactAtlasPageProps) {
  const [selectedId, setSelectedId] = useState<string>("india_bob");
  const [layerMode, setLayerMode] = useState<AtlasLayerMode>("relief");
  const [tilt3D, setTilt3D] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1.0);
  const [resetCount, setResetCount] = useState<number>(0);
  const [detailOpen, setDetailOpen] = useState<boolean>(false);
  const [generatingPdf, setGeneratingPdf] = useState<boolean>(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [activeRailTab, setActiveRailTab] = useState<string>("map");

  const regions = atlasData.regions;
  const selectedRegion: ImpactRegionDetail = useMemo(
    () => regions.find((r) => r.id === selectedId) || regions[0],
    [regions, selectedId]
  );

  const handleSelectRegion = (reg: ImpactRegionDetail) => {
    setSelectedId(reg.id);
    if (zoom < 1.12) setZoom(1.18);
  };

  const handleResetView = () => {
    setZoom(1.0);
    setTilt3D(false);
    setLayerMode("relief");
    setResetCount((c) => c + 1);
  };

  const handleCycleLayer = () => {
    const idx = LAYER_CYCLE.indexOf(layerMode);
    setLayerMode(LAYER_CYCLE[(idx + 1) % LAYER_CYCLE.length]);
  };

  const handleGeneratePdf = async () => {
    setGeneratingPdf(true);
    setPdfNotice(null);
    try {
      const fname = await generateRegionalPdfReport(
        selectedRegion,
        atlasData,
        "grim-atlas-map-capture",
        "grim-pdf-offscreen-charts"
      );
      setPdfNotice(`Saved ${fname}`);
      window.setTimeout(() => setPdfNotice(null), 5000);
    } catch (err) {
      setPdfNotice(
        `PDF export error: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    } finally {
      setGeneratingPdf(false);
    }
  };

  // Category breakdown list matching left stats column in reference
  const categories = [
    { label: "Vegetation Stress", val: Math.abs(selectedRegion.vegetationLossPct).toFixed(1), extra: `${selectedRegion.areaMha}M ha`, color: "#5B4DFF" },
    { label: "Monsoon Rainfall", val: `${selectedRegion.precipAnomalyPct >= 0 ? "+" : ""}${selectedRegion.precipAnomalyPct}`, extra: "precip %", color: "#EC4899" },
    { label: "Crop Yield Loss", val: Math.abs(selectedRegion.cropYieldLossPct).toFixed(1), extra: selectedRegion.cropYieldRisk, color: "#6366F1" },
    { label: "Freshwater / Soil", val: selectedRegion.lossBreakdown.freshwater, extra: `${selectedRegion.currentWeather.soilMoisturePct}%`, color: "#14B8A6" },
    { label: "Wildfire / Heat", val: selectedRegion.lossBreakdown.wildfire, extra: `${selectedRegion.tempAnomalyC >= 0 ? "+" : ""}${selectedRegion.tempAnomalyC}°C`, color: "#F59E0B" },
    { label: "Coastal / Marine", val: selectedRegion.lossBreakdown.coastalMarine, extra: `${selectedRegion.sstAnomalyC >= 0 ? "+" : ""}${selectedRegion.sstAnomalyC}°C`, color: "#60A5FA" },
    { label: "Hydropower / Energy", val: selectedRegion.lossBreakdown.energyHydro, extra: "share %", color: "#8B5CF6" },
    { label: "Flood / Excess Rain", val: selectedRegion.droughtIndex > 0 ? "High" : "Low", extra: `SPI ${selectedRegion.droughtIndex}`, color: "#94A3B8" },
  ];

  const bars = atlasData.global_summary.globalLossBars;
  const maxBar = Math.max(40, ...bars.map((b) => b.value));
  const exposedPopDisplay = (
    selectedRegion.affectedPopulationM * 1_000_000
  ).toLocaleString("en-US");

  const railButtons = [
    { id: "map", label: "Map Atlas", icon: Globe, onClick: () => setActiveRailTab("map") },
    {
      id: "analytics",
      label: "Regional Analytics",
      icon: BarChart3,
      onClick: () => {
        setActiveRailTab("analytics");
        setDetailOpen(true);
      },
    },
    {
      id: "layers",
      label: `Cycle Layer (${layerMode})`,
      icon: Layers,
      onClick: () => {
        setActiveRailTab("layers");
        handleCycleLayer();
      },
    },
    {
      id: "vegetation",
      label: "Vegetation & Crops",
      icon: Sprout,
      onClick: () => {
        setActiveRailTab("vegetation");
        setLayerMode("ndvi");
        setDetailOpen(true);
      },
    },
    {
      id: "weather",
      label: "Weather Forecast",
      icon: CloudRain,
      onClick: () => {
        setActiveRailTab("weather");
        setLayerMode("precip");
        setDetailOpen(true);
      },
    },
    {
      id: "pdf",
      label: "Generate PDF Report",
      icon: FileDown,
      onClick: () => void handleGeneratePdf(),
    },
  ];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-white font-clean text-[#1E2433] flex">
      {/* 1. THIN LEFT ICON RAIL (~54px) */}
      <nav className="w-14 shrink-0 border-r border-[#EEF2F7] py-4 flex flex-col items-center justify-between bg-[#FCFDFF]">
        {/* Top Purple Brand Orb */}
        <button
          type="button"
          onClick={handleResetView}
          title="GRIM Impact Atlas Home"
          className="h-8 w-8 rounded-full shadow-md shadow-indigo-500/30"
          style={{
            background:
              "radial-gradient(circle at 30% 30%, #A78BFA 0%, #5B4DFF 55%, #3730A3 100%)",
          }}
        />

        {/* Center Minimal Icons */}
        <div className="flex flex-col items-center gap-3">
          {railButtons.map((btn) => {
            const Icon = btn.icon;
            const active = activeRailTab === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={btn.onClick}
                title={btn.label}
                className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  active
                    ? "bg-[#EEF2FF] text-[#5B4DFF]"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                }`}
              >
                {active && (
                  <span className="absolute -left-2.5 h-5 w-1 rounded-r-full bg-[#5B4DFF]" />
                )}
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
        </div>

        {/* Bottom Analyst Avatar & Notification Bell */}
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={onRefreshLive}
            disabled={isStreaming}
            title="Refresh Live NOAA & Ridge Forecast"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#5B4DFF] to-[#EC4899] text-[10px] font-bold text-white shadow-sm"
          >
            GR
          </button>
          <button
            type="button"
            onClick={() => setDetailOpen(true)}
            title={`Provenance: ${atlasData.data_provenance}`}
            className="relative text-slate-400 hover:text-[#5B4DFF]"
          >
            <Bell className="h-4 w-4" />
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#EC4899]" />
          </button>
        </div>
      </nav>

      {/* FULL-SCREEN MAIN CONTENT: LEFT STATS + WIDE RIGHT-EDGE 3D RELIEF MAP */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 sm:p-4 min-h-0 overflow-hidden">
        {/* 2. LEFT STATS COLUMN (3 cols) */}
        <section className="lg:col-span-3 flex flex-col justify-between gap-2 min-h-0 overflow-y-auto pr-1">
          <div>
            <h2 className="text-base font-medium text-[#1E2433] tracking-tight">
              Global impact statistics
            </h2>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
              <span>Affected regional exposure</span>
              <button
                type="button"
                onClick={() => setDetailOpen(true)}
                className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wider text-[#5B4DFF] hover:underline"
              >
                DETAIL <ChevronRight className="h-3 w-3" />
              </button>
            </div>
            <p className="mt-0.5 text-3xl font-semibold tracking-tight tabular-nums text-[#1E2433]">
              {exposedPopDisplay}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {selectedRegion.name} • {atlasData.phase_driver} ({atlasData.latest_oni_c >= 0 ? "+" : ""}
              {atlasData.latest_oni_c.toFixed(2)} °C)
            </p>
          </div>

          {/* 4 Integrated KPI Tiles (moved cleanly from removed right bar) */}
          <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[#F8FAFC] border border-[#EDF1F8] p-2 text-center">
            <div>
              <p className="text-[9px] text-slate-400 uppercase">Area</p>
              <p className="text-xs font-bold tabular-nums text-[#1E2433]">
                {selectedRegion.areaMha}M
              </p>
            </div>
            <div>
              <p className="text-[9px] text-slate-400 uppercase">Veg Loss</p>
              <p className="text-xs font-bold tabular-nums text-[#EC4899]">
                {selectedRegion.vegetationLossPct}%
              </p>
            </div>
            <div>
              <p className="text-[9px] text-slate-400 uppercase">Crop Delta</p>
              <p className="text-xs font-bold tabular-nums text-[#1E2433]">
                {selectedRegion.cropYieldLossPct}%
              </p>
            </div>
            <div>
              <p className="text-[9px] text-slate-400 uppercase">Skill</p>
              <p className="text-xs font-bold tabular-nums text-[#5B4DFF]">
                {selectedRegion.confidencePct}%
              </p>
            </div>
          </div>

          {/* Estimated Agro-Ecological Loss + Alternating Rounded Indigo/Pink Bar Chart */}
          <div className="rounded-2xl bg-[#F9FAFD] border border-[#EDF1F8] p-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-slate-500">
                  Estimated agro-ecological loss
                </p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-lg font-bold tabular-nums text-[#1E2433]">
                    ${selectedRegion.estimatedLossUsdB}B
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600">
                    {atlasData.latest_oni_c >= 0 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {Math.abs(selectedRegion.cropYieldLossPct)}%
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                Global ${atlasData.global_summary.estimatedAgroLossUsdB}B
              </span>
            </div>

            {/* 14-Bar Alternating Rounded Indigo & Pink Chart */}
            <div className="mt-2 flex items-end justify-between gap-1 h-12 px-0.5">
              {bars.map((b, i) => {
                const hPct = Math.max(22, Math.round((b.value / maxBar) * 100));
                const isPink = i % 2 === 1;
                return (
                  <div
                    key={b.label}
                    title={`${b.label}: ONI ${b.oni >= 0 ? "+" : ""}${b.oni} C`}
                    className="flex-1 flex flex-col justify-end h-full"
                  >
                    <motion.div
                      initial={{ height: "20%" }}
                      animate={{ height: `${hPct}%` }}
                      transition={{ type: "spring", stiffness: 220, damping: 22 }}
                      className="w-full rounded-full"
                      style={{
                        backgroundColor: isPink ? "#F472B6" : "#5B4DFF",
                        opacity: i === bars.length - 1 ? 1 : 0.85,
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* 8-Category Breakdown List */}
          <div className="space-y-1 text-[11px]">
            {categories.map((cat) => (
              <div key={cat.label} className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-slate-600 truncate">
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="truncate">{cat.label}</span>
                </span>
                <div className="flex items-center gap-3 font-mono text-[10.5px] tabular-nums shrink-0">
                  <span className="text-slate-400">{cat.extra}</span>
                  <span className="font-semibold text-[#1E2433] w-9 text-right">{cat.val}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Bottom-Left Summary Card + Regional Deep-Dive Trigger */}
          <div className="rounded-2xl bg-white border border-[#E5EAF3] p-3 shadow-[0_10px_28px_rgba(30,41,59,0.07)]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10.5px] font-medium text-slate-500">
                  Vegetation Loss ({selectedRegion.cropYieldRisk} Risk)
                </p>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-bold tabular-nums text-[#1E2433]">
                    {selectedRegion.vegetationLossPct}% NDVI
                  </span>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[9.5px] font-mono text-slate-400">
                  RIDGE t+1 ({atlasData.ridge_prediction.target_month.slice(0, 7)})
                </p>
                <p className="text-xs font-bold tabular-nums text-[#5B4DFF]">
                  {atlasData.ridge_prediction.predicted_oni_next_month >= 0 ? "+" : ""}
                  {atlasData.ridge_prediction.predicted_oni_next_month.toFixed(2)} °C (
                  {atlasData.ridge_prediction.predicted_phase})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDetailOpen(true)}
              className="mt-2 w-full rounded-xl border border-[#DDE3F0] bg-[#F8FAFC] hover:bg-[#EEF2FF] hover:text-[#5B4DFF] py-1.5 text-[11px] font-semibold text-slate-700 transition-colors"
            >
              Inspect {selectedRegion.shortName} Weather, Crops &amp; Precautions
            </button>
          </div>
        </section>

        {/* 3. FULL-WIDTH RIGHT-FILLING 3D TOPOGRAPHIC RELIEF MAP + DRAG TRAY (9 cols) */}
        <section className="lg:col-span-9 relative flex flex-col gap-2 min-h-0 overflow-hidden pb-11">
          {/* Top Status, Map Controls & PDF Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 shrink-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono font-semibold border ${
                  atlasData.data_provenance === "live_noaa"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-amber-50 border-amber-200 text-amber-700"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    atlasData.data_provenance === "live_noaa" ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {atlasData.data_provenance.toUpperCase()}
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                Sync: {atlasData.fetched_at_ist}
              </span>
              {pdfNotice && (
                <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-medium text-[#5B4DFF]">
                  {pdfNotice}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Compact Inline Map Controls (moved cleanly out of right-edge sidebar) */}
              <div className="inline-flex items-center gap-0.5 rounded-xl border border-[#DDE3F0] bg-[#F8FAFC] p-0.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.18).toFixed(2))))}
                  title="Zoom Out"
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-[#5B4DFF]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.1, Number((z + 0.18).toFixed(2))))}
                  title="Zoom In"
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-[#5B4DFF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setTilt3D((t) => !t)}
                  title="Toggle 3D Perspective Tilt"
                  className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition-colors ${
                    tilt3D
                      ? "bg-[#5B4DFF] text-white"
                      : "text-slate-600 hover:bg-white hover:text-[#5B4DFF]"
                  }`}
                >
                  3D
                </button>
                <button
                  type="button"
                  onClick={handleCycleLayer}
                  title={`Cycle Map Layer (${layerMode})`}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 hover:bg-white hover:text-[#5B4DFF]"
                >
                  <Layers className="h-3 w-3" />
                  {layerMode}
                </button>
                <button
                  type="button"
                  onClick={handleResetView}
                  title="Reset Global View"
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-[#5B4DFF]"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setDetailOpen(true)}
                className="rounded-xl border border-[#DDE3F0] bg-[#F8FAFC] hover:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#1E2433] transition-colors"
              >
                Weather &amp; Crop Charts
              </button>
              <button
                type="button"
                onClick={() => void handleGeneratePdf()}
                disabled={generatingPdf}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B4DFF] hover:bg-[#4F46E5] px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 disabled:opacity-60 transition-colors"
              >
                <FileDown className="h-3.5 w-3.5" />
                <span>{generatingPdf ? "Generating PDF..." : "Generate PDF Report"}</span>
              </button>
            </div>
          </div>

          {/* Interactive Full-Width 3D Shaded-Relief Map */}
          <div className="relative flex-1 min-h-0">
            <ReliefImpactMap
              regions={regions}
              selectedRegion={selectedRegion}
              onSelectRegion={handleSelectRegion}
              onOpenDetail={() => setDetailOpen(true)}
              layerMode={layerMode}
              tilt3D={tilt3D}
              zoom={zoom}
              resetSignal={resetCount}
            />
          </div>

          {/* Floating Draggable Affected Regions Tray */}
          <div
            data-no-slide-swipe="true"
            className="shrink-0 rounded-2xl bg-[#F8FAFC] border border-[#E5EAF3] px-3 py-2 flex items-center gap-2 overflow-x-auto"
          >
            <div className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-slate-200">
              <GripVertical className="h-3.5 w-3.5 text-[#5B4DFF]" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Drag to Map
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-1">
              {regions.map((reg) => {
                const active = reg.id === selectedRegion.id;
                return (
                  <div
                    key={reg.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/grim-region-id", reg.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onClick={() => handleSelectRegion(reg)}
                    title={`Drag ${reg.shortName} onto map or click to focus`}
                    className={`cursor-grab active:cursor-grabbing shrink-0 inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-medium border transition-all ${
                      active
                        ? "bg-[#5B4DFF] border-[#5B4DFF] text-white shadow-sm shadow-indigo-500/30"
                        : "bg-white border-slate-200 text-slate-700 hover:border-[#5B4DFF]/60"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: active ? "#FFFFFF" : reg.accentColor }}
                    />
                    <span>{reg.shortName}</span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleResetView}
              className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-600 hover:text-[#5B4DFF]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </section>
      </div>

      {/* Offscreen Crisp Light #FFFFFF Charts Stage in document.body portal for clean PDF Capture */}
      {typeof document !== "undefined" &&
        createPortal(
          <div
            id="grim-pdf-offscreen-charts"
            style={{
              position: "fixed",
              left: "-9999px",
              top: 0,
              width: "900px",
              backgroundColor: "#FFFFFF",
              padding: "16px",
              color: "#1E2433",
              pointerEvents: "none",
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-xl p-3 bg-white">
                <p className="text-xs font-bold mb-1">
                  {selectedRegion.shortName} — 6-Month Predicted Weather (Temp °C / Rain %)
                </p>
                <WeatherForecastSvg region={selectedRegion} />
              </div>
              <div className="border border-slate-200 rounded-xl p-3 bg-white">
                <p className="text-xs font-bold mb-1">
                  {selectedRegion.shortName} — 12-Month Vegetation NDVI Anomaly
                </p>
                <VegetationHealthSvg region={selectedRegion} />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Interactive Region Deep-Dive Modal scoped cleanly inside Page 3 ONLY */}
      <RegionDeepDiveModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        region={selectedRegion}
        atlasData={atlasData}
        onGeneratePdf={() => void handleGeneratePdf()}
        generatingPdf={generatingPdf}
      />
    </div>
  );
}
