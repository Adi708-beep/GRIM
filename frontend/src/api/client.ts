import type {
  AssistantChatResponse,
  CustomHistoryResult,
  EnsoRegionProfile,
  GrimDashboardData,
  HistoricalReplayResult,
  MonthlyObservation,
  PipelineRunBundle,
  PipelineStageRecord,
  RegionalImpactsResponse,
  ReplayCatalog,
  SstGridPayload,
} from "../types/enso";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(text || `HTTP ${resp.status}`);
  }
  return resp.json() as Promise<T>;
}

export function fetchDashboardBootstrap(live = false): Promise<GrimDashboardData> {
  return apiFetch<GrimDashboardData>(`/api/dashboard?live=${live ? "true" : "false"}`);
}

export function runLiveForecast(
  query: string,
  useLlm = true
): Promise<GrimDashboardData> {
  return apiFetch<GrimDashboardData>("/api/forecast/live", {
    method: "POST",
    body: JSON.stringify({ query, use_llm: useLlm }),
  });
}

export function fetchLiveStatus(live = true): Promise<Record<string, unknown>> {
  return apiFetch(`/api/status?live=${live ? "true" : "false"}`);
}

export function fetchLiveSstGrid(live = false): Promise<SstGridPayload> {
  return apiFetch<SstGridPayload>(`/api/sst-grid?live=${live ? "true" : "false"}`);
}

export function fetchRegionsMetadata(live = false): Promise<{
  ok: boolean;
  latest_month: string;
  data_source: string;
  regions: EnsoRegionProfile[];
}> {
  return apiFetch(`/api/regions?live=${live ? "true" : "false"}`);
}

export function predictFromCustomHistory(
  history: MonthlyObservation[],
  useLlm = false,
  question?: string
): Promise<CustomHistoryResult> {
  return apiFetch<CustomHistoryResult>("/api/forecast/history", {
    method: "POST",
    body: JSON.stringify({ history, use_llm: useLlm, question }),
  });
}

export function fetchReplayOptions(): Promise<ReplayCatalog> {
  return apiFetch<ReplayCatalog>("/api/replay/options");
}

export function runHistoricalReplay(originDate: string): Promise<HistoricalReplayResult> {
  return apiFetch<HistoricalReplayResult>("/api/forecast/replay", {
    method: "POST",
    body: JSON.stringify({ origin_date: originDate }),
  });
}

export function sendAssistantMessage(
  question: string,
  useLiveTools: boolean,
  context?: Record<string, unknown>
): Promise<AssistantChatResponse> {
  return apiFetch<AssistantChatResponse>("/api/assistant", {
    method: "POST",
    body: JSON.stringify({
      question,
      use_live_tools: useLiveTools,
      context,
    }),
  });
}

export function fetchOpenRouterHealth(): Promise<{
  configured: boolean;
  model: string;
  base_url: string;
  auth: { ok: boolean; status_code?: number; error?: string };
}> {
  return apiFetch("/api/openrouter/status");
}

export function fetchLatestPipeline(): Promise<PipelineRunBundle> {
  return apiFetch<PipelineRunBundle>("/api/pipeline/latest");
}

export function fetchRegionsImpacts(
  phase?: string,
  oni?: number
): Promise<RegionalImpactsResponse> {
  const params = new URLSearchParams();
  if (phase) params.set("phase", phase);
  if (typeof oni === "number") params.set("oni", String(oni));
  const qs = params.toString();
  return apiFetch<RegionalImpactsResponse>(`/api/regions/impacts${qs ? `?${qs}` : ""}`);
}

export function runPipelineSync(
  query: string,
  useLlm = true
): Promise<PipelineRunBundle> {
  return apiFetch<PipelineRunBundle>("/api/pipeline/run", {
    method: "POST",
    body: JSON.stringify({ query, use_llm: useLlm }),
  });
}

export interface PipelineStreamCallbacks {
  onStageStart?: (stage: { id: string; label: string; started_at: string }) => void;
  onStageComplete?: (stage: PipelineStageRecord) => void;
  onPipelineComplete?: (bundle: PipelineRunBundle) => void;
  onError?: (err: string) => void;
}

export function streamPipelineRun(
  useLlm: boolean,
  query: string,
  callbacks: PipelineStreamCallbacks
): () => void {
  const params = new URLSearchParams({
    use_llm: useLlm ? "true" : "false",
    query,
  });
  const url = `${API_BASE}/api/pipeline/stream?${params.toString()}`;
  const es = new EventSource(url);
  let finished = false;

  es.addEventListener("stage_start", (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data);
      callbacks.onStageStart?.(data);
    } catch {
      // ignore parse errors
    }
  });

  es.addEventListener("stage_complete", (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent).data) as PipelineStageRecord;
      callbacks.onStageComplete?.(data);
    } catch {
      // ignore parse errors
    }
  });

  es.addEventListener("pipeline_complete", (ev) => {
    finished = true;
    try {
      const data = JSON.parse((ev as MessageEvent).data) as PipelineRunBundle;
      callbacks.onPipelineComplete?.(data);
    } catch (err) {
      callbacks.onError?.(err instanceof Error ? err.message : "Invalid pipeline payload");
    } finally {
      es.close();
    }
  });

  es.addEventListener("pipeline_error", (ev) => {
    finished = true;
    try {
      const data = JSON.parse((ev as MessageEvent).data);
      callbacks.onError?.(data?.error || "Pipeline execution failed");
    } catch {
      callbacks.onError?.("Pipeline execution failed");
    } finally {
      es.close();
    }
  });

  es.onerror = () => {
    if (!finished) {
      es.close();
      callbacks.onError?.("SSE stream connection interrupted");
    }
  };

  return () => {
    finished = true;
    es.close();
  };
}
