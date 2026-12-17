import { useEffect, useState } from "react";
import { Database, History, Play, SlidersHorizontal, Upload } from "lucide-react";
import { predictFromCustomHistory, runHistoricalReplay } from "../api/client";
import type {
  CustomHistoryResult,
  EngineeredFeature,
  HistoricalReplayResult,
  MonthlyObservation,
  ReplayCatalog,
} from "../types/enso";

interface HistoryInspectorProps {
  history13: MonthlyObservation[];
  engineeredFeatures: EngineeredFeature[];
  replayCatalog?: ReplayCatalog;
  initialReplayDate?: string;
  activeTabExternal?: "matrix" | "custom" | "replay";
}

export function HistoryInspector({
  history13,
  engineeredFeatures,
  replayCatalog,
  initialReplayDate,
  activeTabExternal,
}: HistoryInspectorProps) {
  const [tab, setTab] = useState<"matrix" | "custom" | "replay">(
    activeTabExternal || "matrix"
  );
  const [editableRows, setEditableRows] = useState<MonthlyObservation[]>(() =>
    history13.map((r) => ({ ...r }))
  );

  useEffect(() => {
    setEditableRows(history13.map((r) => ({ ...r })));
  }, [history13]);
  const [customResult, setCustomResult] = useState<CustomHistoryResult | null>(null);
  const [customErr, setCustomErr] = useState<string | null>(null);
  const [customLoading, setCustomLoading] = useState(false);

  const presets = replayCatalog?.presets || [
    { label: "1997-98 Super El Nino Onset", origin_date: "1997-05-01", tag: "El Nino", note: "" },
    { label: "2010-11 Strong La Nina Onset", origin_date: "2010-06-01", tag: "La Nina", note: "" },
    { label: "2015-16 Super El Nino Build-up", origin_date: "2015-04-01", tag: "El Nino", note: "" },
    { label: "2023-24 El Nino Onset", origin_date: "2023-05-01", tag: "El Nino", note: "" },
  ];
  const [replayDate, setReplayDate] = useState<string>(
    initialReplayDate || presets[0]?.origin_date || "2015-04-01"
  );
  const [replayResult, setReplayResult] = useState<HistoricalReplayResult | null>(null);
  const [replayErr, setReplayErr] = useState<string | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);

  const handleSyncLatest = () => {
    setEditableRows(history13.map((r) => ({ ...r })));
    setCustomResult(null);
    setCustomErr(null);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 14) {
        throw new Error("CSV must have header + at least 13 consecutive monthly rows.");
      }
      const headers = lines[0].split(",").map((h) => h.trim());
      const parsed: MonthlyObservation[] = lines.slice(1).map((line) => {
        const vals = line.split(",").map((v) => v.trim());
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
          obj[h] = vals[i] ?? "";
        });
        return {
          date: obj.date || "",
          year: obj.year ? Number(obj.year) : undefined,
          month: Number(obj.month),
          oni_anomaly_c: Number(obj.oni_anomaly_c),
          roni_anomaly_c: Number(obj.roni_anomaly_c),
          soi_3month: Number(obj.soi_3month),
        };
      });
      setEditableRows(parsed.slice(-13));
      setCustomErr(null);
    } catch (err) {
      setCustomErr(err instanceof Error ? err.message : "Invalid CSV format");
    }
  };

  const handleRunCustom = async () => {
    setCustomLoading(true);
    setCustomErr(null);
    try {
      const res = await predictFromCustomHistory(editableRows, false);
      setCustomResult(res);
    } catch (err) {
      setCustomErr(err instanceof Error ? err.message : "Prediction failed");
    } finally {
      setCustomLoading(false);
    }
  };

  const handleRunReplay = async (dateOverride?: string) => {
    const target = dateOverride || replayDate;
    setReplayDate(target);
    setReplayLoading(true);
    setReplayErr(null);
    try {
      const res = await runHistoricalReplay(target);
      setReplayResult(res);
    } catch (err) {
      setReplayErr(err instanceof Error ? err.message : "Replay failed");
    } finally {
      setReplayLoading(false);
    }
  };

  return (
    <section className="grim-glass rounded-3xl p-5 md:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-white">
            ML Inference Lab & History Inspector
          </h3>
          <p className="text-xs text-slate-400">
            Inspect the exact 13-month input window, test custom scenarios, or replay past ENSO onsets
          </p>
        </div>

        <div className="inline-flex rounded-full bg-[#0A0C12] border border-white/[0.08] p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab("matrix")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-all ${
              tab === "matrix"
                ? "bg-sky-400 text-[#08111A] font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            13M Window
          </button>
          <button
            type="button"
            onClick={() => setTab("custom")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-all ${
              tab === "custom"
                ? "bg-sky-400 text-[#08111A] font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Custom / CSV
          </button>
          <button
            type="button"
            onClick={() => setTab("replay")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-all ${
              tab === "replay"
                ? "bg-sky-400 text-[#08111A] font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Historical Replay
          </button>
        </div>
      </div>

      {/* TAB 1: 13-Month Input Matrix + 24 Engineered Features */}
      {tab === "matrix" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-7 overflow-x-auto rounded-2xl bg-[#090B11] border border-white/[0.06]">
            <table className="w-full text-left text-xs font-mono tabular-nums">
              <thead className="bg-white/[0.04] text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Mo</th>
                  <th className="px-3 py-2.5">ONI (°C)</th>
                  <th className="px-3 py-2.5">RONI (°C)</th>
                  <th className="px-3 py-2.5">SOI (3m)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {history13.map((row, idx) => (
                  <tr
                    key={row.date}
                    className={idx === history13.length - 1 ? "bg-sky-400/10" : "hover:bg-white/[0.03]"}
                  >
                    <td className="px-3 py-2 text-slate-200">{row.date}</td>
                    <td className="px-3 py-2 text-slate-400">{row.month}</td>
                    <td className="px-3 py-2 text-amber-300">{row.oni_anomaly_c.toFixed(2)}</td>
                    <td className="px-3 py-2 text-orange-300">{row.roni_anomaly_c.toFixed(2)}</td>
                    <td className="px-3 py-2 text-sky-300">{row.soi_3month.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="xl:col-span-5 rounded-2xl bg-[#090B11] border border-white/[0.06] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                Engineered Ridge Features ({engineeredFeatures.length || 24})
              </span>
              <span className="text-[10px] font-mono text-slate-400">feature_columns.txt</span>
            </div>
            <div className="max-h-72 overflow-y-auto grid grid-cols-2 gap-2 pr-1">
              {engineeredFeatures.length > 0 ? (
                engineeredFeatures.map((feat) => (
                  <div
                    key={feat.name}
                    className="rounded-xl bg-white/[0.04] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
                  >
                    <span className="text-slate-400 truncate" title={feat.name}>
                      {feat.name}
                    </span>
                    <span className="text-slate-100 tabular-nums">{feat.value.toFixed(3)}</span>
                  </div>
                ))
              ) : (
                <p className="col-span-2 text-xs text-slate-400">
                  Run Refresh Live Forecast to inspect exact engineered feature values from backend.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Custom / CSV Scenario Simulator */}
      {tab === "custom" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-2 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] px-3.5 py-1.5 text-xs text-slate-200">
                <Upload className="h-3.5 w-3.5 text-sky-300" />
                <span>Upload 13-Month CSV</span>
                <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
              </label>
              <button
                type="button"
                onClick={handleSyncLatest}
                className="rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] px-3.5 py-1.5 text-xs text-slate-300"
              >
                Reset to Latest 13M
              </button>
            </div>
            <button
              type="button"
              onClick={handleRunCustom}
              disabled={customLoading}
              className="inline-flex items-center gap-2 rounded-full bg-sky-400 hover:bg-sky-300 px-4 py-1.5 text-xs font-semibold text-[#08111A] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {customLoading ? "Running Ridge..." : "Predict Custom 13M"}
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto rounded-2xl bg-[#090B11] border border-white/[0.06]">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-white/[0.04] text-[10px] uppercase text-slate-400 sticky top-0">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Month</th>
                  <th className="px-3 py-2">ONI (°C)</th>
                  <th className="px-3 py-2">RONI (°C)</th>
                  <th className="px-3 py-2">SOI (3m)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {editableRows.map((row, idx) => (
                  <tr key={`${row.date}-${idx}`}>
                    <td className="px-3 py-1.5 text-slate-300">{row.date || `Row ${idx + 1}`}</td>
                    <td className="px-3 py-1.5 text-slate-400">{row.month}</td>
                    {(["oni_anomaly_c", "roni_anomaly_c", "soi_3month"] as const).map((field) => (
                      <td key={field} className="px-2 py-1">
                        <input
                          type="number"
                          step="0.05"
                          value={row[field]}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setEditableRows((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item))
                            );
                          }}
                          className="w-24 rounded-lg bg-[#121624] border border-white/[0.08] px-2 py-1 text-slate-100 tabular-nums focus:outline-none focus:border-sky-400"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {customErr && (
            <div className="rounded-2xl bg-red-500/15 border border-red-400/30 px-4 py-2.5 text-xs text-red-200">
              {customErr}
            </div>
          )}

          {customResult && (
            <div className="rounded-2xl bg-sky-400/10 border border-sky-400/30 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono text-sky-300">
                  Custom Ridge Output ({customResult.prediction.prediction_date} →{" "}
                  {customResult.prediction.target_month})
                </p>
                <p className="font-display text-xl font-bold text-white mt-0.5 tabular-nums">
                  {customResult.prediction.predicted_oni_next_month >= 0 ? "+" : ""}
                  {customResult.prediction.predicted_oni_next_month.toFixed(4)} °C (
                  {customResult.prediction.predicted_phase})
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-300">
                24 features computed cleanly
              </span>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Historical Replay */}
      {tab === "replay" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-400/10 border border-amber-400/25 px-4 py-2.5 text-xs text-amber-200">
            HISTORICAL REPLAY: Slices 13 past consecutive months from <code>data/enso_cleaned.csv</code>{" "}
            and compares Ridge&apos;s prediction against the actual observed next-month ONI.
          </div>

          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.origin_date}
                type="button"
                onClick={() => handleRunReplay(p.origin_date)}
                className={`rounded-full px-3.5 py-1.5 text-xs border transition-all ${
                  replayDate === p.origin_date
                    ? "bg-amber-400 text-[#08111A] border-amber-300 font-semibold"
                    : "bg-white/[0.05] text-slate-200 border-white/[0.08] hover:bg-white/[0.1]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={replayDate}
              onChange={(e) => setReplayDate(e.target.value)}
              aria-label="Select replay origin date"
              className="rounded-full bg-[#0A0C12] border border-white/[0.12] px-4 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-400"
            >
              {(replayCatalog?.valid_origin_dates || [replayDate]).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleRunReplay()}
              disabled={replayLoading}
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] px-4 py-2 text-xs font-semibold text-[#08111A] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {replayLoading ? "Replaying..." : "Run Historical Replay"}
            </button>
          </div>

          {replayErr && (
            <div className="rounded-2xl bg-red-500/15 border border-red-400/30 px-4 py-2.5 text-xs text-red-200">
              {replayErr}
            </div>
          )}

          {replayResult && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-2xl bg-[#090B11] border border-white/[0.08] p-4 font-mono">
              <div>
                <span className="text-[10px] text-slate-400 block">ORIGIN → TARGET</span>
                <span className="text-sm text-white">
                  {replayResult.origin_date} → {replayResult.prediction.target_month}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">RIDGE PREDICTED</span>
                <span className="text-sm font-bold text-sky-300 tabular-nums">
                  {replayResult.prediction.predicted_oni_next_month >= 0 ? "+" : ""}
                  {replayResult.prediction.predicted_oni_next_month.toFixed(4)} °C (
                  {replayResult.prediction.predicted_phase})
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">ACTUAL OBSERVED</span>
                <span className="text-sm font-bold text-amber-300 tabular-nums">
                  {replayResult.actual_next_oni !== null
                    ? `${replayResult.actual_next_oni >= 0 ? "+" : ""}${replayResult.actual_next_oni.toFixed(2)} °C (${replayResult.actual_next_phase})`
                    : "Pending"}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">ABSOLUTE ERROR</span>
                <span className="text-sm font-bold text-emerald-300 tabular-nums">
                  {replayResult.absolute_error_c !== null
                    ? `${replayResult.absolute_error_c.toFixed(4)} °C`
                    : "N/A"}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
