import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type SlideIndex = 0 | 1 | 2;

interface SlideNavDockProps {
  activeSlide: SlideIndex;
  onSelectSlide: (idx: SlideIndex) => void;
}

const SLIDES: Array<{ idx: SlideIndex; code: string; label: string }> = [
  { idx: 0, code: "01", label: "TELEMETRY" },
  { idx: 1, code: "02", label: "PIPELINE" },
  { idx: 2, code: "03", label: "IMPACT ATLAS" },
];

export function SlideNavDock({ activeSlide, onSelectSlide }: SlideNavDockProps) {
  const isLightMode = activeSlide === 2;

  return (
    <div
      className={`fixed bottom-2.5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 rounded-full backdrop-blur-xl px-2.5 py-1 transition-colors ${
        isLightMode
          ? "border border-[#D5DCEB] bg-white/90 shadow-[0_10px_30px_rgba(30,41,59,0.14)]"
          : "border border-white/[0.14] bg-[#070B0E]/90 shadow-[0_8px_30px_rgba(0,0,0,0.65)]"
      }`}
    >
      <button
        type="button"
        onClick={() => onSelectSlide(Math.max(0, activeSlide - 1) as SlideIndex)}
        disabled={activeSlide === 0}
        aria-label="Previous slide"
        className={`rounded-full p-1 disabled:opacity-30 transition-colors ${
          isLightMode ? "text-slate-500 hover:text-slate-900" : "text-slate-400 hover:text-white"
        }`}
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>

      <div className="flex items-center gap-1">
        {SLIDES.map((s) => {
          const active = activeSlide === s.idx;
          return (
            <button
              key={s.idx}
              type="button"
              onClick={() => onSelectSlide(s.idx)}
              className="relative flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] tracking-wider transition-all"
            >
              {active && (
                <motion.span
                  layoutId="activeSlidePill"
                  transition={{ type: "spring", stiffness: 320, damping: 26 }}
                  className={`absolute inset-0 rounded-full border ${
                    isLightMode
                      ? "bg-[#5B4DFF]/12 border-[#5B4DFF]/50"
                      : "bg-gradient-to-r from-[#FF9F1C]/25 to-[#14B8A6]/25 border-amber-300/60"
                  }`}
                />
              )}
              <span
                className={`relative z-10 h-2 w-2 rounded-full transition-colors ${
                  active
                    ? isLightMode
                      ? "bg-[#5B4DFF] shadow-[0_0_8px_rgba(91,77,255,0.6)]"
                      : "bg-[#FF9F1C] shadow-[0_0_8px_#FF9F1C]"
                    : isLightMode
                    ? "bg-slate-300"
                    : "bg-slate-500"
                }`}
              />
              <span
                className={`relative z-10 ${
                  active
                    ? isLightMode
                      ? "text-[#1E2433] font-semibold"
                      : "text-amber-100 font-semibold"
                    : isLightMode
                    ? "text-slate-500 hover:text-slate-900"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {s.code} {s.label}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => onSelectSlide(Math.min(2, activeSlide + 1) as SlideIndex)}
        disabled={activeSlide === 2}
        aria-label="Next slide"
        className={`rounded-full p-1 disabled:opacity-30 transition-colors ${
          isLightMode ? "text-slate-500 hover:text-slate-900" : "text-slate-400 hover:text-white"
        }`}
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
