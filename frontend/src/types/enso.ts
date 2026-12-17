export type EnsoPhase = "El Nino" | "La Nina" | "Neutral";

export interface MonthlyObservation {
  date: string;
  year?: number;
  month: number;
  oni_anomaly_c: number;
  roni_anomaly_c: number;
  soi_3month: number;
}

export interface PacificObservations {
  latest_month: string;
  latest_oni_c: number;
  latest_roni_c: number;
  latest_soi_3m: number;
  latest_observed_phase: EnsoPhase;
  oni_3m_mean_c: number;
  oni_6m_mean_c: number;
  oni_3m_change_c: number;
  oni_6m_change_c: number;
  trend_description: string;
}

export interface DiagnosticAttempt {
  url: string;
  ok: boolean;
  status_code?: number | null;
  attempts?: number;
  error?: string;
}

export interface PacificAdvisory {
  ok: boolean;
  source: "live_noaa_advisory" | "live_web_advisory" | "unavailable" | "skipped" | string;
  fetched_at_utc?: string;
  fetched_at_ist?: string;
  current_date?: string;
  advisory_date: string;
  alert_status: string;
  pacific_summary: string;
  sources?: string[];
  diagnostics?: DiagnosticAttempt[];
  errors?: string[];
}

export interface PredictionResult {
  prediction_date: string;
  target_month: string;
  predicted_oni_next_month: number;
  predicted_phase: EnsoPhase;
  model: string;
  horizon_months: number;
  engineered_feature_count?: number;
  confidence_note: string;
}

export interface EngineeredFeature {
  name: string;
  value: number;
}

export interface EvidenceSnippet {
  rank: number;
  score: number;
  text: string;
}

export interface EvidencePayload {
  ok: boolean;
  source: string;
  query: string;
  snippets: EvidenceSnippet[];
}

export interface SstMarker {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  anomaly_c: number;
  metric_label: string;
  status: string;
}

export interface SstGridPayload {
  provenance: string;
  erddap_probe: {
    attempted: boolean;
    url: string;
    ok?: boolean;
    status_code?: number;
    error?: string;
  };
  latest_month: string;
  lats: number[];
  lons: number[];
  grid: number[][];
  markers: SstMarker[];
}

export interface EnsoRegionEffects {
  monsoon_rainfall: string;
  drought_flood_risk: string;
  agriculture: string;
  marine_ecosystems: string;
  water_resources: string;
}

export interface EnsoRegionProfile {
  id: string;
  code: string;
  name: string;
  sector_title: string;
  lat: number;
  lon: number;
  lon_360: number;
  coord_label: string;
  oni_anomaly_c: number;
  roni_anomaly_c: number;
  soi_3month: number;
  local_sst_c: number;
  phase: EnsoPhase;
  risk_index: number;
  climate_link: string;
  lead_time: string;
  status: string;
  ridge_forecast_oni_c: number;
  ridge_forecast_phase: EnsoPhase;
  caveat: string;
  effects: EnsoRegionEffects;
}

export interface PeakStreamPoint {
  offset: number;
  date: string;
  oni: number;
}

export interface PeakEpisodeStream {
  id: string;
  label: string;
  points: PeakStreamPoint[];
}

export interface ImpactMatrixCell {
  index: number;
  date: string;
  label: string;
  month: number;
  oni_anomaly_c: number;
  roni_anomaly_c: number;
  soi_3month: number;
  intensity: number;
}

export interface ModelMetricRow {
  model: string;
  split: string;
  MAE: number;
  RMSE: number;
  R2: number;
  n: number;
}

export interface SeasonalMetricRow {
  group: number | string;
  MAE: number;
  RMSE: number;
  n: number;
  model: string;
}

export interface BenchmarksPayload {
  chosen_model: string;
  feature_count: number;
  feature_order: string[];
  validation_leaderboard: ModelMetricRow[];
  test_metrics: ModelMetricRow | Record<string, never>;
  eval_by_month: SeasonalMetricRow[];
  eval_by_phase: SeasonalMetricRow[];
  eval_by_strength: SeasonalMetricRow[];
}

export interface ReplayPreset {
  label: string;
  origin_date: string;
  tag: string;
  note: string;
}

export interface ReplayCatalog {
  presets: ReplayPreset[];
  valid_origin_dates: string[];
  min_date: string | null;
  max_date: string | null;
}

export interface ToolTraceStep {
  round: number;
  tool: string;
  ok: boolean;
}

export interface GrimDashboardData {
  ok: boolean;
  mode: string;
  model_llm?: string | null;
  fetched_at_utc: string;
  fetched_at_ist: string;
  report_timestamp_display: string;
  current_date: string;
  data_source: "live_noaa" | "local_fallback" | string;
  sources_used?: Record<string, string>;
  live_fetch_errors?: string[];
  numeric_diagnostics?: Record<string, DiagnosticAttempt[]>;
  latest_month: string;
  predicted_target_month: string;
  history_13: MonthlyObservation[];
  extended_history: MonthlyObservation[];
  pacific_observations: PacificObservations;
  pacific_advisory: PacificAdvisory;
  prediction: PredictionResult;
  engineered_features: EngineeredFeature[];
  sst_grid: SstGridPayload;
  regions: EnsoRegionProfile[];
  peak_stream: PeakEpisodeStream[];
  impact_matrix: ImpactMatrixCell[];
  evidence: EvidencePayload;
  benchmarks: BenchmarksPayload;
  replay_catalog?: ReplayCatalog;
  openrouter?: {
    configured: boolean;
    model: string;
  };
  tool_trace?: ToolTraceStep[];
  llm_tool_error?: string | null;
  llm_explanation_error?: string | null;
  answer?: string;
  summary?: string;
}

export interface HistoricalReplayResult {
  ok: boolean;
  mode: string;
  origin_date: string;
  history_13: MonthlyObservation[];
  prediction: PredictionResult;
  engineered_features: EngineeredFeature[];
  actual_next_oni: number | null;
  actual_next_phase: EnsoPhase | null;
  absolute_error_c: number | null;
}

export interface CustomHistoryResult {
  ok: boolean;
  mode: string;
  model_llm?: string | null;
  llm_error?: string | null;
  fetched_at_utc: string;
  fetched_at_ist: string;
  report_timestamp_display: string;
  prediction: PredictionResult;
  engineered_features: EngineeredFeature[];
  evidence: EvidencePayload;
  answer: string;
}

export interface AssistantChatResponse {
  ok: boolean;
  mode: string;
  model_llm?: string | null;
  data_source?: string;
  tool_trace: ToolTraceStep[];
  llm_tool_error?: string | null;
  llm_explanation_error?: string | null;
  answer: string;
  fetched_at_ist: string;
  fetched_at_utc: string;
}

export type StageStatus = "pending" | "active" | "ok" | "fallback" | "error" | "skipped";

export interface PipelineStageRecord {
  id: string;
  label: string;
  category: string;
  status: StageStatus;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  source: string;
  summary: string;
  metrics: Record<string, string | number | null | undefined>;
  payload_preview: Record<string, unknown>;
  diagnostics: string[];
}

export interface PipelineRunBundle extends GrimDashboardData {
  run_id: string;
  total_duration_ms: number;
  stages: PipelineStageRecord[];
  nodes: PipelineStageRecord[];
}

export interface CurrentWeatherTelemetry {
  tempC: number;
  anomalyC: number;
  precipMm: number;
  precipAnomalyPct: number;
  humidityPct: number;
  windKmh: number;
  condition: string;
  soilMoisturePct: number;
}

export interface PredictedWeatherPoint {
  month: string;
  tempAnomalyC: number;
  precipAnomalyPct: number;
  evapotranspirationMm: number;
  spiIndex: number;
}

export interface VegetationSeriesPoint {
  month: string;
  ndviAnomaly: number;
  vci: number;
  vhi: number;
  soilMoistureAnomalyPct: number;
  activeFires: number;
}

export interface AffectedCropRow {
  crop: string;
  areaMha: number;
  yieldImpactPct: number;
  economicLossMUsd: number;
  riskLevel: string;
}

export interface LossBreakdown {
  agriculture: number;
  vegetation: number;
  freshwater: number;
  energyHydro: number;
  coastalMarine: number;
  wildfire: number;
}

export interface ImpactRegionDetail {
  id: string;
  name: string;
  shortName: string;
  countryOrBasin: string;
  lat: number;
  lon: number;
  zoom: number;
  icon: string;
  accentColor: string;
  currentOniContext: string;
  affectedPopulationM: number;
  areaMha: number;
  vegetationLossPct: number;
  cropYieldRisk: string;
  cropYieldLossPct: number;
  tempAnomalyC: number;
  sstAnomalyC: number;
  precipAnomalyPct: number;
  droughtIndex: number;
  floodRisk: string;
  wildfireRisk: string;
  confidencePct: number;
  estimatedLossUsdB: number;
  currentWeather: CurrentWeatherTelemetry;
  predictedWeather6m: PredictedWeatherPoint[];
  vegetationSeries: VegetationSeriesPoint[];
  affectedCrops: AffectedCropRow[];
  lossBreakdown: LossBreakdown;
  historicalAnalogues: string[];
  effectsSummary: string;
  precautions: string[];
}

export interface RegionalImpactsResponse {
  ok: boolean;
  data_provenance: string;
  phase_driver: EnsoPhase | string;
  latest_oni_c: number;
  latest_roni_c: number;
  latest_soi_3m: number;
  latest_month: string;
  ridge_prediction: PredictionResult;
  fetched_at_ist: string;
  fetched_at_utc: string;
  global_summary: {
    affectedPopulationM: number;
    affectedPopulationCount: number;
    totalExposedAreaMha: number;
    estimatedAgroLossUsdB: number;
    modelConfidencePct: number;
    globalLossBars: Array<{ label: string; value: number; oni: number }>;
  };
  regions: ImpactRegionDetail[];
}
