import { useMemo, useState } from "react";
import type { PipelineRunBundle, PipelineStageRecord, ToolTraceStep } from "../types/enso";
import { PipelineInspector } from "./PipelineInspector";
import { PipelineNodeGraph } from "./PipelineNodeGraph";
import { PipelineTopBar } from "./PipelineTopBar";

interface PipelinePageProps {
  bundle: PipelineRunBundle;
  activeStageId: string | null;
  isStreaming: boolean;
  onRunPipeline: () => void;
  onOpenTrace: () => void;
  useLlm: boolean;
  onAppendTrace: (steps: ToolTraceStep[]) => void;
  onGoToPage1: () => void;
}

export function PipelinePage({
  bundle,
  activeStageId,
  isStreaming,
  onRunPipeline,
  onOpenTrace,
  useLlm,
  onAppendTrace,
  onGoToPage1,
}: PipelinePageProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string>("feature_engine");
  const [layoutMode, setLayoutMode] = useState<"fan" | "tree">("fan");
  const [zoom, setZoom] = useState<number>(1.0);
  const [filterActiveOnly, setFilterActiveOnly] = useState<boolean>(false);
  const [showLegend, setShowLegend] = useState<boolean>(false);

  const allNodes = useMemo(
    () => bundle.nodes || bundle.stages || [],
    [bundle.nodes, bundle.stages]
  );

  const selectedNode: PipelineStageRecord = useMemo(() => {
    const found = allNodes.find((n) => n.id === selectedNodeId);
    if (found) return found;
    return (
      allNodes.find((n) => n.id === "ridge_inference") ||
      allNodes[0] || {
        id: "feature_engine",
        label: "Feature Engineering Vector",
        category: "Feature Engineering",
        status: "ok",
        started_at: "",
        finished_at: "",
        duration_ms: 0,
        source: "local_artifact",
        summary: "24 engineered features",
        metrics: { feature_count: 24 },
        payload_preview: {},
        diagnostics: [],
      }
    );
  }, [allNodes, selectedNodeId]);

  const handleExportSnapshot = () => {
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `grim_pipeline_${bundle.run_id || "latest"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="pipeline-canvas-bg h-screen w-screen flex flex-col overflow-hidden pb-11">
      <PipelineTopBar
        layoutMode={layoutMode}
        onToggleLayout={() => setLayoutMode((m) => (m === "fan" ? "tree" : "fan"))}
        onZoomIn={() => setZoom((z) => Math.min(1.25, Number((z + 0.08).toFixed(2))))}
        onZoomOut={() => setZoom((z) => Math.max(0.75, Number((z - 0.08).toFixed(2))))}
        onResetFit={() => {
          setZoom(1.0);
          setFilterActiveOnly(false);
        }}
        filterActiveOnly={filterActiveOnly}
        onToggleFilter={() => setFilterActiveOnly((f) => !f)}
        showLegend={showLegend}
        onToggleLegend={() => setShowLegend((s) => !s)}
        onExportSnapshot={handleExportSnapshot}
        onRunPipeline={onRunPipeline}
        isStreaming={isStreaming}
        dataSource={bundle.data_source}
        openrouterConfigured={Boolean(bundle.openrouter?.configured)}
        modelName={bundle.openrouter?.model || "nvidia/nemotron-3.5-lightning:free"}
        reportTimestampIst={bundle.fetched_at_ist}
        reportTimestampUtc={bundle.fetched_at_utc}
        onGoToPage1={onGoToPage1}
      />

      {/* Main 68% Left Node Graph + 32% Right Inspector */}
      <div className="mx-auto flex-1 w-full max-w-[1680px] px-4 pb-2 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0 overflow-hidden">
        <div className="lg:col-span-8 h-full min-h-0 flex flex-col overflow-hidden">
          <PipelineNodeGraph
            bundle={bundle}
            activeStageId={activeStageId}
            selectedNodeId={selectedNode.id}
            onSelectNode={setSelectedNodeId}
            zoom={zoom}
            layoutMode={layoutMode}
            filterActiveOnly={filterActiveOnly}
            showLegend={showLegend}
            isStreaming={isStreaming}
          />
        </div>

        <div className="lg:col-span-4 h-full min-h-0 overflow-hidden">
          <PipelineInspector
            bundle={bundle}
            selectedNode={selectedNode}
            isStreaming={isStreaming}
            onRunPipeline={onRunPipeline}
            onOpenTrace={onOpenTrace}
            useLlm={useLlm}
            onAppendTrace={onAppendTrace}
          />
        </div>
      </div>
    </div>
  );
}
