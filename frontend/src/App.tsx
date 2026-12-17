import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useDragControls } from "framer-motion";
import { AlertCircle } from "lucide-react";
import {
  fetchDashboardBootstrap,
  fetchLatestPipeline,
  fetchRegionsImpacts,
  runPipelineSync,
  streamPipelineRun,
} from "./api/client";
import { AssistantPanel } from "./components/AssistantPanel";
import { BottomTicker } from "./components/BottomTicker";
import { DiagnosticsModal } from "./components/DiagnosticsModal";
import { DualAlertCard } from "./components/DualAlertCard";
import { HeatZoneTrajectoryChart } from "./components/HeatZoneTrajectoryChart";
import { ImpactAtlasPage } from "./components/ImpactAtlasPage";
import { ImpactedRegionsTable } from "./components/ImpactedRegionsTable";
import { MlLabModal } from "./components/MlLabModal";
import { MonthlyImpactMatrix } from "./components/MonthlyImpactMatrix";
import { OceanicTelemetryCurve } from "./components/OceanicTelemetryCurve";
import { PeakAnomalyStreamChart } from "./components/PeakAnomalyStreamChart";
import { PipelinePage } from "./components/PipelinePage";
import { RegionPopupModal } from "./components/RegionPopupModal";
import { SlideNavDock, type SlideIndex } from "./components/SlideNavDock";
import { StatisticalPeakPanel } from "./components/StatisticalPeakPanel";
import { TacticalGlobeCanvas } from "./components/TacticalGlobeCanvas";
import { TacticalLeftIdentity } from "./components/TacticalLeftIdentity";
import { ToolTraceDrawer } from "./components/ToolTraceDrawer";
import { TopNav } from "./components/TopNav";
import { SEED_PIPELINE_BUNDLE, SEED_REGIONAL_IMPACTS } from "./data/fallbackData";
import type {
  EnsoRegionProfile,
  PipelineRunBundle,
  PipelineStageRecord,
  RegionalImpactsResponse,
  ToolTraceStep,
} from "./types/enso";

export default function App() {
  const [activeSlide, setActiveSlide] = useState<SlideIndex>(0);
  const [bundle, setBundle] = useState<PipelineRunBundle>(SEED_PIPELINE_BUNDLE);
  const [atlasData, setAtlasData] = useState<RegionalImpactsResponse>(SEED_REGIONAL_IMPACTS);
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [activeStageId, setActiveStageId] = useState<string | null>(null);
  const [useLlm, setUseLlm] = useState<boolean>(true);

  const [selectedRegion, setSelectedRegion] = useState<EnsoRegionProfile | null>(null);
  const [focusTrigger, setFocusTrigger] = useState<number>(0);

  const [assistantOpen, setAssistantOpen] = useState<boolean>(false);
  const [labOpen, setLabOpen] = useState<boolean>(false);
  const [diagOpen, setDiagOpen] = useState<boolean>(false);
  const [traceOpen, setTraceOpen] = useState<boolean>(false);
  const [extraTrace, setExtraTrace] = useState<ToolTraceStep[]>([]);

  const cleanupStreamRef = useRef<(() => void) | null>(null);
  const wheelCooldownRef = useRef<number>(0);
  const dragControls = useDragControls();

  // Bootstrap real backend state on load: dashboard + latest real pipeline run + Page 3 regional atlas
  useEffect(() => {
    let active = true;
    Promise.all([
      fetchDashboardBootstrap(false),
      fetchLatestPipeline().catch(() => null),
      fetchRegionsImpacts().catch(() => null),
    ])
      .then(([dash, latestPipe, impacts]) => {
        if (!active) return;
        setBundle((prev) => ({
          ...prev,
          ...dash,
          ...(latestPipe && latestPipe.ok ? latestPipe : {}),
          openrouter: dash.openrouter || prev.openrouter,
          replay_catalog: dash.replay_catalog || prev.replay_catalog,
        }));
        if (impacts && impacts.ok) {
          setAtlasData(impacts);
        }
        setBackendOnline(true);
        setApiError(null);
      })
      .catch((err) => {
        if (!active) return;
        setBackendOnline(false);
        setApiError(
          err instanceof Error
            ? `Backend offline (${err.message}). Displaying verified local seed.`
            : "Backend offline. Displaying verified local seed."
        );
      });
    return () => {
      active = false;
      cleanupStreamRef.current?.();
    };
  }, []);

  // Re-sync Page 3 impacts whenever user navigates to Slide 2
  useEffect(() => {
    if (activeSlide !== 2) return;
    let active = true;
    fetchRegionsImpacts()
      .then((impacts) => {
        if (active && impacts && impacts.ok) {
          setAtlasData(impacts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeSlide]);

  // Keyboard navigation: ArrowLeft / ArrowRight and keys 1 / 2 / 3
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowRight") {
        setActiveSlide((s) => Math.min(2, s + 1) as SlideIndex);
      } else if (e.key === "ArrowLeft") {
        setActiveSlide((s) => Math.max(0, s - 1) as SlideIndex);
      } else if (e.key === "1") {
        setActiveSlide(0);
      } else if (e.key === "2") {
        setActiveSlide(1);
      } else if (e.key === "3") {
        setActiveSlide(2);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Trackpad two-finger horizontal wheel swipe with cooldown debounce
  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    const now = performance.now();
    if (now < wheelCooldownRef.current) return;
    if (Math.abs(e.deltaX) > 38 && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2) {
      if (e.deltaX > 0) {
        setActiveSlide((s) => Math.min(2, s + 1) as SlideIndex);
      } else {
        setActiveSlide((s) => Math.max(0, s - 1) as SlideIndex);
      }
      wheelCooldownRef.current = now + 520;
    }
  }, []);

  const handleSelectRegion = useCallback((region: EnsoRegionProfile) => {
    setSelectedRegion(region);
    setFocusTrigger((n) => n + 1);
  }, []);

  // Real execution-driven SSE pipeline run (updates both Page 1 HUD and Page 2 graph in real time)
  const handleRunLivePipeline = useCallback(() => {
    if (isStreaming) return;
    cleanupStreamRef.current?.();
    setIsStreaming(true);
    setApiError(null);
    setActiveStageId("noaa_oni");

    const query =
      "Capture the current date and live Pacific/global El Nino status, predict next month's ONI and phase, and explain India monsoon implications and caveats.";

    // Mark all stages pending at start of real execution
    setBundle((prev) => ({
      ...prev,
      stages: (prev.stages || []).map((s) => ({ ...s, status: "pending" })),
      nodes: (prev.nodes || []).map((n) => ({ ...n, status: "pending" })),
    }));

    const stop = streamPipelineRun(useLlm, query, {
      onStageStart: ({ id }) => {
        setActiveStageId(id);
        setBundle((prev) => ({
          ...prev,
          stages: (prev.stages || []).map((s) =>
            s.id === id ? { ...s, status: "active" } : s
          ),
          nodes: (prev.nodes || []).map((n) =>
            n.id === id ? { ...n, status: "active" } : n
          ),
        }));
      },
      onStageComplete: (stage: PipelineStageRecord) => {
        setBundle((prev) => {
          const upsert = (list: PipelineStageRecord[]) => {
            const exists = list.some((x) => x.id === stage.id);
            return exists
              ? list.map((x) => (x.id === stage.id ? stage : x))
              : [...list, stage];
          };
          return {
            ...prev,
            stages: upsert(prev.stages || []),
            nodes: upsert(prev.nodes || []),
          };
        });
      },
      onPipelineComplete: (completed: PipelineRunBundle) => {
        setBundle((prev) => ({
          ...prev,
          ...completed,
          replay_catalog: completed.replay_catalog || prev.replay_catalog,
        }));
        setBackendOnline(true);
        setExtraTrace(completed.tool_trace || []);
        setActiveStageId(null);
        setIsStreaming(false);

        setSelectedRegion((curr) => {
          if (!curr) return null;
          return completed.regions?.find((r) => r.id === curr.id) || curr;
        });

        fetchRegionsImpacts()
          .then((impacts) => {
            if (impacts && impacts.ok) setAtlasData(impacts);
          })
          .catch(() => {});
      },
      onError: (errMsg) => {
        // Fallback to synchronous POST /api/pipeline/run if SSE fails
        runPipelineSync(query, useLlm)
          .then((res) => {
            setBundle((prev) => ({
              ...prev,
              ...res,
              replay_catalog: res.replay_catalog || prev.replay_catalog,
            }));
            setBackendOnline(true);
            setExtraTrace(res.tool_trace || []);
            fetchRegionsImpacts()
              .then((impacts) => {
                if (impacts && impacts.ok) setAtlasData(impacts);
              })
              .catch(() => {});
          })
          .catch((syncErr) => {
            setApiError(
              syncErr instanceof Error ? syncErr.message : errMsg || "Pipeline execution failed"
            );
          })
          .finally(() => {
            setActiveStageId(null);
            setIsStreaming(false);
          });
      },
    });

    cleanupStreamRef.current = stop;
  }, [isStreaming, useLlm]);

  const combinedTrace = extraTrace.length > 0 ? extraTrace : bundle.tool_trace || [];
  const openrouterConfigured = Boolean(bundle.openrouter?.configured);

  return (
    <div
      onWheel={handleWheel}
      className="relative h-screen w-screen overflow-hidden select-none bg-[#050607] text-[#F4F6F8]"
    >
      {/* Horizontal 3-Slide Deck Track */}
      <motion.div
        drag="x"
        dragListener={false}
        dragControls={dragControls}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.12}
        onPointerDown={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest("[data-no-slide-swipe='true'], input, textarea, select, button")) {
            return;
          }
          dragControls.start(e);
        }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -75 || info.velocity.x < -380) {
            setActiveSlide((s) => Math.min(2, s + 1) as SlideIndex);
          } else if (info.offset.x > 75 || info.velocity.x > 380) {
            setActiveSlide((s) => Math.max(0, s - 1) as SlideIndex);
          }
        }}
        animate={{ x: `-${activeSlide * 100}vw` }}
        transition={{ type: "spring", stiffness: 240, damping: 28 }}
        className="flex h-screen w-[300vw]"
      >
        {/* =================================================================
            SLIDE 0 (PAGE 1): TACTICAL TELEMETRY HUD + 3D ROTATING GLOBE
            ================================================================= */}
        <section className="hud-canvas-bg relative h-screen w-screen shrink-0 flex flex-col justify-between overflow-y-auto lg:overflow-hidden">
          {/* Vertical HUD Ruler Ticks */}
          <div className="pointer-events-none fixed inset-y-16 left-1 z-10 hidden 2xl:flex flex-col justify-between opacity-35">
            {Array.from({ length: 16 }).map((_, i) => (
              <span key={i} className="h-[1px] w-2 bg-[#F4F6F8]" />
            ))}
          </div>
          <div className="pointer-events-none fixed inset-y-16 right-1 z-10 hidden 2xl:flex flex-col justify-between opacity-35">
            {Array.from({ length: 16 }).map((_, i) => (
              <span key={i} className="h-[1px] w-2 bg-[#F4F6F8]" />
            ))}
          </div>

          <TopNav
            dataSource={bundle.data_source}
            openrouterConfigured={openrouterConfigured}
            useLlm={useLlm}
            onToggleLlm={setUseLlm}
            loadingLive={isStreaming}
            onRefreshLive={handleRunLivePipeline}
            onOpenAssistant={() => setAssistantOpen(true)}
            onOpenLab={() => setLabOpen(true)}
            onOpenDiagnostics={() => setDiagOpen(true)}
            onOpenTrace={() => setTraceOpen(true)}
            traceCount={combinedTrace.length}
            reportTimestampIst={bundle.fetched_at_ist}
            reportTimestampUtc={bundle.fetched_at_utc}
          />

          {(!backendOnline || apiError) && (
            <div className="mx-auto mt-1 w-full max-w-[1680px] px-3 lg:px-5 shrink-0">
              <div className="flex items-center gap-2 border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 px-3 py-1 font-mono text-[10px] text-[#FFB703]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {apiError ||
                    "FastAPI backend offline. Start `uv run uvicorn backend.main:app --reload --port 8000`."}
                </span>
              </div>
            </div>
          )}

          {/* Main 3-Column Tactical Grid fitted cleanly inside 100vh on desktop */}
          <main className="mx-auto w-full max-w-[1680px] flex-1 min-h-0 px-3 py-2 lg:px-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 h-full min-h-0 items-stretch">
              {/* LEFT COLUMN */}
              <div className="lg:col-span-3 flex flex-col gap-2 min-h-0 lg:overflow-y-auto pr-0.5">
                <TacticalLeftIdentity
                  obs={bundle.pacific_observations}
                  prediction={bundle.prediction}
                  regions={bundle.regions}
                  history13={bundle.history_13}
                />
                <HeatZoneTrajectoryChart
                  history13={bundle.history_13}
                  prediction={bundle.prediction}
                />
                <ImpactedRegionsTable
                  regions={bundle.regions}
                  selectedRegionId={selectedRegion?.id}
                  onSelectRegion={handleSelectRegion}
                />
                <PeakAnomalyStreamChart peakStream={bundle.peak_stream} />
              </div>

              {/* CENTER 3D GLOBE STAGE (isolated from slide-swipe drag) */}
              <div
                data-no-slide-swipe="true"
                className="lg:col-span-6 relative hud-panel bg-[#060709]/80 p-2 flex flex-col justify-between min-h-[420px] lg:h-full lg:min-h-0"
              >
                <span className="hud-corner-tl" />
                <span className="hud-corner-tr" />
                <span className="hud-corner-bl" />
                <span className="hud-corner-br" />

                <TacticalGlobeCanvas
                  regions={bundle.regions}
                  selectedRegion={selectedRegion}
                  focusTrigger={focusTrigger}
                  latestOni={bundle.pacific_observations.latest_oni_c}
                  latestMonth={bundle.latest_month}
                  dataSource={bundle.data_source}
                  onSelectRegion={handleSelectRegion}
                />

                <RegionPopupModal
                  region={selectedRegion}
                  onClose={() => setSelectedRegion(null)}
                  onFocusGlobe={(reg) => handleSelectRegion(reg)}
                />
              </div>

              {/* RIGHT COLUMN */}
              <div className="lg:col-span-3 flex flex-col gap-2 min-h-0 lg:overflow-y-auto pr-0.5">
                <DualAlertCard
                  data={bundle}
                  onOpenAssistant={() => setAssistantOpen(true)}
                />
                <OceanicTelemetryCurve
                  history13={bundle.history_13}
                  prediction={bundle.prediction}
                  regions={bundle.regions}
                />
                <StatisticalPeakPanel
                  benchmarks={bundle.benchmarks}
                  obs={bundle.pacific_observations}
                  prediction={bundle.prediction}
                />
                <MonthlyImpactMatrix matrix={bundle.impact_matrix} />
              </div>
            </div>
          </main>

          <BottomTicker
            regions={bundle.regions}
            reportTimestampIst={bundle.fetched_at_ist}
            onSelectRegion={handleSelectRegion}
            onOpenTrace={() => setTraceOpen(true)}
          />
        </section>

        {/* =================================================================
            SLIDE 1 (PAGE 2): REAL EXECUTION-DRIVEN PIPELINE NODE GRAPH
            ================================================================= */}
        <section className="relative h-screen w-screen shrink-0 overflow-hidden">
          <PipelinePage
            bundle={bundle}
            activeStageId={activeStageId}
            isStreaming={isStreaming}
            onRunPipeline={handleRunLivePipeline}
            onOpenTrace={() => setTraceOpen(true)}
            useLlm={useLlm}
            onAppendTrace={(steps) => setExtraTrace(steps)}
            onGoToPage1={() => setActiveSlide(0)}
          />
        </section>

        {/* =================================================================
            SLIDE 2 (PAGE 3): LIGHT-MODE 3D TOPOGRAPHIC IMPACT ATLAS + PDF
            ================================================================= */}
        <section className="relative h-screen w-screen shrink-0 overflow-hidden">
          <ImpactAtlasPage
            atlasData={atlasData}
            onRefreshLive={handleRunLivePipeline}
            isStreaming={isStreaming}
          />
        </section>
      </motion.div>

      {/* Bottom Center Floating Slide Pagination Dots */}
      <SlideNavDock activeSlide={activeSlide} onSelectSlide={setActiveSlide} />

      {/* Shared Slide-Over Drawers & Modals */}
      <AssistantPanel
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        data={bundle}
        useLlm={useLlm}
        trace={combinedTrace}
        onAppendTrace={(steps) => setExtraTrace(steps)}
      />

      <MlLabModal
        open={labOpen}
        onClose={() => setLabOpen(false)}
        data={bundle}
      />

      <ToolTraceDrawer
        open={traceOpen}
        onClose={() => setTraceOpen(false)}
        trace={combinedTrace}
        llmError={bundle.llm_tool_error || bundle.llm_explanation_error}
      />

      <DiagnosticsModal
        open={diagOpen}
        onClose={() => setDiagOpen(false)}
        data={bundle}
      />
    </div>
  );
}
