import type { EnsoRegionProfile } from "../types/enso";
import { HudFrame } from "./HudFrame";

interface ImpactedRegionsTableProps {
  regions: EnsoRegionProfile[];
  selectedRegionId?: string;
  onSelectRegion: (region: EnsoRegionProfile) => void;
}

export function ImpactedRegionsTable({
  regions,
  selectedRegionId,
  onSelectRegion,
}: ImpactedRegionsTableProps) {
  return (
    <HudFrame
      title="IMPACTED REGIONS & SEVERITY TELEMETRY"
      subtitle="Click any region row to rotate globe & open sector impact briefing"
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-[10px] tabular-nums">
          <thead>
            <tr className="border-b border-[#23272E] text-[#7E8691] uppercase">
              <th className="py-1.5 pr-1.5">REGION</th>
              <th className="py-1.5 px-1 text-right">ANOM</th>
              <th className="py-1.5 px-1 text-right">RISK</th>
              <th className="py-1.5 px-1.5 hidden sm:table-cell">CLIMATE LINK</th>
              <th className="py-1.5 pl-1 text-right">STATUS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#171A20]">
            {regions.slice(0, 7).map((reg) => {
              const isSelected = reg.id === selectedRegionId;
              const warm = reg.local_sst_c >= 0.5;
              const cool = reg.local_sst_c <= -0.5;

              return (
                <tr
                  key={reg.id}
                  onClick={() => onSelectRegion(reg)}
                  className={`cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-[#FF9F1C]/15 text-white"
                      : "hover:bg-white/[0.05] text-[#CBD5E1]"
                  }`}
                >
                  <td className="py-1.5 pr-1.5 font-semibold text-[#F4F6F8] truncate max-w-[115px]">
                    {reg.name}
                  </td>
                  <td
                    className={`py-1.5 px-1 text-right font-bold ${
                      warm ? "text-[#FF9F1C]" : cool ? "text-[#38BDF8]" : "text-[#CBD5E1]"
                    }`}
                  >
                    {reg.local_sst_c >= 0 ? "+" : ""}
                    {reg.local_sst_c.toFixed(2)}°
                  </td>
                  <td className="py-1.5 px-1 text-right">
                    <span className={reg.risk_index >= 75 ? "text-[#FF3B30]" : "text-[#FFB703]"}>
                      {reg.risk_index}%
                    </span>
                  </td>
                  <td className="py-1.5 px-1.5 text-[#7E8691] truncate max-w-[115px] hidden sm:table-cell">
                    {reg.climate_link}
                  </td>
                  <td className="py-1.5 pl-1 text-right text-[9px] text-[#34D399] whitespace-nowrap">
                    {reg.lead_time} • {reg.status.split(" ")[0].toUpperCase()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </HudFrame>
  );
}
