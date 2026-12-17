import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Flame, Globe2, Snowflake, Waves } from "lucide-react";
import type { GrimDashboardData } from "../types/enso";
import { LiveClock } from "./LiveClock";

interface HeroStatusBannerProps {
  data: GrimDashboardData;
}

function useAnimatedValue(target: number, durationMs = 650): number {
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    const start = display;
    const diff = target - start;
    if (Math.abs(diff) < 1e-4) {
      setDisplay(target);
      return;
    }
    const startTime = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(start + diff * eased);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return display;
}

export function HeroStatusBanner({ data }: HeroStatusBannerProps) {
  const { prediction, pacific_observations: obs, pacific_advisory: adv } = data;
  const animatedPredOni = useAnimatedValue(prediction.predicted_oni_next_month);
  const animatedObsOni = useAnimatedValue(obs.latest_oni_c);

  // Position marker on [-2.5, +3.0] ONI spectrum
  const clampPct = (val: number) => Math.max(2, Math.min(98, ((val + 2.5) / 5.5) * 100));
  const predPct = clampPct(prediction.predicted_oni_next_month);
  const obsPct = clampPct(obs.latest_oni_c);

  const isNino = prediction.predicted_phase === "El Nino";
  const isNina = prediction.predicted_phase === "La Nina";

  const phaseGlow = isNino
    ? "from-[#FF4D4D]/20 via-[#FF7A3D]/12 to-[#38BDF8]/10"
    : isNina
    ? "from-[#38BDF8]/20 via-[#60A5FA]/12 to-[#121520]/40"
    : "from-slate-400/15 via-sky-500/10 to-amber-500/10";

  const PhaseIcon = isNino ? Flame : isNina ? Snowflake : Waves;

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      className={`relative overflow-hidden rounded-3xl grim-glass p-6 md:p-8 bg-gradient-to-br ${phaseGlow}`}
    >
      {/* Subtle atmospheric aura */}
      <div
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-3xl opacity-35"
        style={{
          background: isNino
            ? "radial-gradient(circle, #FF5A4E 0%, #FFB703 45%, transparent 72%)"
            : isNina
            ? "radial-gradient(circle, #38BDF8 0%, #60A5FA 45%, transparent 72%)"
            : "radial-gradient(circle, #94A3B8 0%, #38BDF8 45%, transparent 72%)",
        }}
      />

      <div className="relative z-10 flex flex-col gap-6">
        {/* Top Timestamp & Provenance Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LiveClock
            reportTimestampIst={data.fetched_at_ist}
            reportTimestampUtc={data.fetched_at_utc}
          />
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="rounded-full bg-white/[0.06] border border-white/[0.1] px-3 py-1 text-slate-300">
              Calendar Date: <strong className="text-white">{data.current_date}</strong>
            </span>
            <span
              className={`rounded-full px-3 py-1 border ${
                adv.source === "live_noaa_advisory"
                  ? "bg-emerald-500/15 border-emerald-400/30 text-emerald-300"
                  : adv.source === "live_web_advisory"
                  ? "bg-sky-500/15 border-sky-400/30 text-sky-300"
                  : "bg-amber-500/15 border-amber-400/30 text-amber-200"
              }`}
            >
              Advisory: {adv.source}
            </span>
          </div>
        </div>

        {/* Main Split Hero */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left: Primary ML Forecast & Current Pacific Telemetry */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold border ${
                  isNino
                    ? "bg-[#FF5A4E]/15 border-[#FF5A4E]/40 text-[#FF8A7E]"
                    : isNina
                    ? "bg-[#38BDF8]/15 border-[#38BDF8]/40 text-sky-200"
                    : "bg-slate-400/15 border-slate-400/30 text-slate-200"
                }`}
              >
                <PhaseIcon className="h-3.5 w-3.5" />
                {prediction.predicted_phase} Forecast ({prediction.target_month})
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/[0.1] px-3 py-1 text-xs text-slate-200">
                <Globe2 className="h-3.5 w-3.5 text-amber-300" />
                NOAA Status: <strong className="text-white">{adv.alert_status}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-6">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-slate-400 font-medium">
                  Predicted ONI ({prediction.target_month})
                </p>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums text-white">
                    {animatedPredOni >= 0 ? "+" : ""}
                    {animatedPredOni.toFixed(2)}
                  </span>
                  <span className="text-xl font-mono text-slate-300">°C</span>
                </div>
                <p className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
                  Exact Ridge output: {prediction.predicted_oni_next_month >= 0 ? "+" : ""}
                  {prediction.predicted_oni_next_month.toFixed(4)} °C • Origin{" "}
                  {prediction.prediction_date}
                </p>
              </div>

              <div className="h-14 w-px bg-white/[0.09] hidden sm:block" />

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    Observed ONI
                  </p>
                  <p className="text-lg font-bold font-mono tabular-nums text-amber-300">
                    {animatedObsOni >= 0 ? "+" : ""}
                    {animatedObsOni.toFixed(2)} °C
                  </p>
                  <p className="text-[10px] font-mono text-slate-500">{obs.latest_month}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    Observed RONI
                  </p>
                  <p className="text-lg font-bold font-mono tabular-nums text-orange-300">
                    {obs.latest_roni_c >= 0 ? "+" : ""}
                    {obs.latest_roni_c.toFixed(2)} °C
                  </p>
                  <p className="text-[10px] font-mono text-slate-500">Relative SST</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    SOI (3-Mo)
                  </p>
                  <p className="text-lg font-bold font-mono tabular-nums text-sky-300">
                    {obs.latest_soi_3m >= 0 ? "+" : ""}
                    {obs.latest_soi_3m.toFixed(1)}
                  </p>
                  <p className="text-[10px] font-mono text-slate-500">Tahiti–Darwin</p>
                </div>
              </div>
            </div>

            {/* Golden-hour style ONI Spectrum Bar */}
            <div className="pt-2 space-y-2">
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>Strong La Niña (-2.5°C)</span>
                <span>Neutral (±0.5°C)</span>
                <span>Strong El Niño (+3.0°C)</span>
              </div>
              <div className="relative h-3 w-full rounded-full grim-sunset-bar shadow-inner">
                {/* Threshold ticks */}
                <div
                  className="absolute top-0 bottom-0 w-px bg-black/50"
                  style={{ left: `${clampPct(-0.5)}%` }}
                  title="La Nina threshold (-0.5 C)"
                />
                <div
                  className="absolute top-0 bottom-0 w-px bg-black/50"
                  style={{ left: `${clampPct(0.5)}%` }}
                  title="El Nino threshold (+0.5 C)"
                />
                {/* Observed marker */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-4 rounded-full border-2 border-slate-900 bg-amber-200 shadow"
                  style={{ left: `${obsPct}%` }}
                  title={`Latest Observed ONI: ${obs.latest_oni_c} C`}
                />
                {/* Predicted marker */}
                <motion.div
                  animate={{ left: `${predPct}%` }}
                  transition={{ type: "spring", stiffness: 220, damping: 24 }}
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-5 w-5 rounded-full border-2 border-white bg-[#08111A] shadow-[0_0_16px_rgba(255,255,255,0.85)]"
                  title={`Predicted Next Month ONI: ${prediction.predicted_oni_next_month} C`}
                />
              </div>
            </div>
          </div>

          {/* Right: Current Pacific Ocean Situation Card */}
          <div className="lg:col-span-5 rounded-2xl bg-[#0B0E17]/80 border border-white/[0.08] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Current Pacific Ocean Situation
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Issued: {adv.advisory_date}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              {adv.pacific_summary
                ? adv.pacific_summary.slice(0, 380) +
                  (adv.pacific_summary.length > 380 ? "..." : "")
                : "No live Pacific advisory summary returned."}
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1 text-[11px] font-mono">
              <div className="rounded-xl bg-white/[0.04] px-3 py-2">
                <span className="text-slate-400 block text-[10px]">3-Mo / 6-Mo ONI Mean</span>
                <span className="text-slate-100 tabular-nums">
                  {obs.oni_3m_mean_c >= 0 ? "+" : ""}
                  {obs.oni_3m_mean_c.toFixed(2)} / {obs.oni_6m_mean_c >= 0 ? "+" : ""}
                  {obs.oni_6m_mean_c.toFixed(2)} °C
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.04] px-3 py-2">
                <span className="text-slate-400 block text-[10px]">3-Mo Trajectory</span>
                <span className="text-amber-300 tabular-nums">
                  {obs.oni_3m_change_c >= 0 ? "+" : ""}
                  {obs.oni_3m_change_c.toFixed(2)} °C (3m)
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
