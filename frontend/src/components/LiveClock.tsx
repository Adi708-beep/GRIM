import { memo, useEffect, useState } from "react";

interface LiveClockProps {
  reportTimestampIst?: string;
  reportTimestampUtc?: string;
}

export const LiveClock = memo(function LiveClock({
  reportTimestampIst,
  reportTimestampUtc,
}: LiveClockProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const istLive = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .format(now)
    .replace(",", "");

  const utcLive = new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);

  return (
    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
      <div className="inline-flex items-center gap-1.5 border border-[#23272E] bg-[#0A0C0E] px-2.5 py-1 text-[#F4F6F8]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#34D399] animate-pulse" />
        <span>{istLive} IST</span>
        <span className="text-[#7E8691]">({utcLive} UTC)</span>
      </div>
      {reportTimestampIst && reportTimestampIst !== "Awaiting backend sync" && (
        <div className="hidden xl:inline-flex items-center gap-1.5 border border-[#FF9F1C]/35 bg-[#FF9F1C]/10 px-2.5 py-1 text-[#FFB703]">
          <span className="text-[#7E8691]">SCAN:</span>
          <span>{reportTimestampIst}</span>
          {reportTimestampUtc && (
            <span className="text-[#FF9F1C]/80">({reportTimestampUtc.split(" ")[1]} UTC)</span>
          )}
        </div>
      )}
    </div>
  );
});
