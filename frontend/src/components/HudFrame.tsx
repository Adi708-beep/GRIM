import type { ReactNode } from "react";

interface HudFrameProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  codeTag?: string;
  className?: string;
  headerRight?: ReactNode;
}

export function HudFrame({
  children,
  title,
  subtitle,
  codeTag,
  className = "",
  headerRight,
}: HudFrameProps) {
  return (
    <div className={`hud-panel p-3 ${className}`}>
      <span className="hud-corner-tl" />
      <span className="hud-corner-tr" />
      <span className="hud-corner-bl" />
      <span className="hud-corner-br" />

      {(title || codeTag) && (
        <div className="mb-2 flex items-start justify-between gap-2 border-b border-[#1D2128] pb-1.5">
          <div className="min-w-0">
            {title && (
              <h2 className="font-display text-[13px] font-bold uppercase tracking-[0.08em] text-[#F4F6F8] leading-tight truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="font-mono text-[10px] text-[#7E8691] tracking-wider truncate">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerRight}
            {codeTag && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center border border-[#F4F6F8]/60 bg-[#F4F6F8]/90 px-1 font-mono text-[10px] font-bold text-[#050607]">
                {codeTag}
              </span>
            )}
          </div>
        </div>
      )}

      {children}
    </div>
  );
}
