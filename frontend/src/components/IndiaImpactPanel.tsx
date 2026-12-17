import { CloudRain, ShieldAlert, Sprout } from "lucide-react";
import type { EvidencePayload, PredictionResult } from "../types/enso";

interface IndiaImpactPanelProps {
  prediction: PredictionResult;
  evidence: EvidencePayload;
}

export function IndiaImpactPanel({ prediction, evidence }: IndiaImpactPanelProps) {
  const isNino = prediction.predicted_phase === "El Nino";
  const isNina = prediction.predicted_phase === "La Nina";

  const associationLabel = isNino
    ? "Historically associated with weaker ISMR on average (non-deterministic)"
    : isNina
    ? "Historically associated with normal to stronger ISMR on average"
    : "Historically near climatological baseline; regional drivers dominate";

  return (
    <section className="grim-glass rounded-3xl p-5 md:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CloudRain className="h-4 w-4 text-sky-300" />
          <h3 className="font-display text-base font-bold text-white">
            India Monsoon & Agricultural Intelligence
          </h3>
        </div>
        <span className="rounded-full bg-white/[0.06] border border-white/[0.1] px-3 py-1 text-[10px] font-mono text-slate-300">
          Probabilistic Teleconnection • Non-Deterministic
        </span>
      </div>

      {/* Key Regional Risk & Modulation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#0B0E17]/80 border border-white/[0.07] p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
            <Sprout className="h-4 w-4" />
            <span>ISMR & Kharif Context</span>
          </div>
          <p className="text-xs text-slate-200 font-medium">{associationLabel}</p>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Statistical ONI forecasts inform reservoir and kharif planning, not deterministic crop or drought guarantees.
          </p>
        </div>

        <div className="rounded-2xl bg-[#0B0E17]/80 border border-white/[0.07] p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
            <CloudRain className="h-4 w-4" />
            <span>IOD & MJO Modulation</span>
          </div>
          <p className="text-xs text-slate-200 font-medium">
            Indian Ocean Dipole can offset or override Pacific forcing
          </p>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            A positive IOD (warmer western Indian Ocean, as in 1997 & 2023) can enhance moisture convergence toward India during El Niño.
          </p>
        </div>

        <div className="rounded-2xl bg-[#0B0E17]/80 border border-white/[0.07] p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-300">
            <ShieldAlert className="h-4 w-4" />
            <span>Decadal & Seasonal Caveats</span>
          </div>
          <p className="text-xs text-slate-200 font-medium">
            Canonical inverse link has weakened in recent decades
          </p>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Boreal spring (March–May) exhibits lower forecast skill; regional convection and aerosols also modulate seasonal rainfall.
          </p>
        </div>
      </div>

      {/* Retrieved Evidence Snippets */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-4 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>TF-IDF Grounded Scientific Evidence</span>
          <span>Source: {evidence.source}</span>
        </div>
        <ul className="space-y-1.5 text-xs text-slate-300">
          {evidence.snippets.map((snip) => (
            <li key={snip.rank} className="leading-relaxed flex gap-2">
              <span className="font-mono text-sky-300 shrink-0">[{snip.rank}]</span>
              <span>{snip.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
