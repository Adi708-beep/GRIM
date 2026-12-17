import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Terminal, X, XCircle } from "lucide-react";
import type { ToolTraceStep } from "../types/enso";

interface ToolTraceDrawerProps {
  open: boolean;
  onClose: () => void;
  trace: ToolTraceStep[];
  llmError?: string | null;
}

export function ToolTraceDrawer({ open, onClose, trace, llmError }: ToolTraceDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 280, damping: 28 }}
            className="relative w-full max-w-md hud-panel bg-[#080A0D] p-5 flex flex-col gap-4 h-full overflow-y-auto"
          >
            <span className="hud-corner-tl" />
            <span className="hud-corner-tr" />
            <span className="hud-corner-bl" />
            <span className="hud-corner-br" />

            <div className="flex items-center justify-between border-b border-[#23272E] pb-2.5">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#FF9F1C]" />
                <h2 className="font-display text-base font-bold uppercase tracking-wider text-white">
                  OPENROUTER TOOL-CALL TRACE
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="border border-[#2D333B] bg-[#101318] p-1 text-[#7E8691] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {llmError && (
              <div className="border border-[#FF9F1C]/40 bg-[#FF9F1C]/10 p-3 font-mono text-xs text-[#FFB703]">
                Fallback note: {llmError}
              </div>
            )}

            {trace.length === 0 ? (
              <p className="font-mono text-xs text-[#7E8691]">
                No OpenRouter tool calls recorded yet. Click <strong>RUN LIVE SCAN</strong> with LLM
                enabled to inspect live tool execution.
              </p>
            ) : (
              <div className="space-y-2">
                {trace.map((step, i) => (
                  <div
                    key={`${step.round}-${step.tool}-${i}`}
                    className="border border-[#23272E] bg-[#0B0D10] px-3.5 py-2.5 flex items-center justify-between font-mono"
                  >
                    <div>
                      <span className="text-[10px] text-[#7E8691] block">ROUND {step.round}</span>
                      <span className="text-xs text-white">{step.tool}</span>
                    </div>
                    {step.ok ? (
                      <span className="inline-flex items-center gap-1 text-xs text-[#34D399]">
                        <CheckCircle2 className="h-4 w-4" /> OK
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-[#FF3B30]">
                        <XCircle className="h-4 w-4" /> FAIL
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
