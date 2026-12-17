import type { EnsoRegionProfile } from "../types/enso";

interface BottomTickerProps {
  regions: EnsoRegionProfile[];
  reportTimestampIst: string;
  onSelectRegion: (region: EnsoRegionProfile) => void;
  onOpenTrace: () => void;
}

export function BottomTicker({
  regions,
  reportTimestampIst,
  onSelectRegion,
  onOpenTrace,
}: BottomTickerProps) {
  return (
    <footer className="w-full border-t border-[#23272E] bg-[#07080A]/95 px-3 py-2 lg:px-5 font-mono text-[10px]">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {regions.slice(0, 6).map((reg, idx) => (
            <button
              key={reg.id}
              type="button"
              onClick={() => onSelectRegion(reg)}
              className="inline-flex items-center gap-1.5 text-[#CBD5E1] hover:text-white transition-colors"
            >
              <span
                className="h-2 w-2"
                style={{
                  backgroundColor:
                    idx === 0
                      ? "#F4F6F8"
                      : idx === 1
                      ? "#FF3B30"
                      : idx === 2
                      ? "#FF9F1C"
                      : idx === 3
                      ? "#34D399"
                      : "#38BDF8",
                }}
              />
              <span>{reg.code}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-[#7E8691]">
          <span className="hidden sm:inline">GRIM // REAL-TIME CLIMATE TELEMETRY</span>
          <span className="text-[#CBD5E1] tabular-nums">{reportTimestampIst}</span>
          <button
            type="button"
            onClick={onOpenTrace}
            className="border border-[#23272E] bg-[#0A0C0E] px-2 py-0.5 text-[#FF9F1C] hover:border-[#FF9F1C]"
          >
            TOOL TRACE
          </button>
        </div>
      </div>
    </footer>
  );
}
