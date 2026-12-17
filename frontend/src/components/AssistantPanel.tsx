import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bot, CheckCircle2, ChevronDown, ChevronUp, Send, Sparkles, X, XCircle } from "lucide-react";
import { sendAssistantMessage } from "../api/client";
import type { GrimDashboardData, ToolTraceStep } from "../types/enso";

interface AssistantPanelProps {
  open: boolean;
  onClose: () => void;
  data: GrimDashboardData;
  useLlm: boolean;
  trace: ToolTraceStep[];
  onAppendTrace: (steps: ToolTraceStep[]) => void;
}

interface ChatItem {
  role: "user" | "assistant";
  content: string;
  mode?: string;
}

const SUGGESTIONS = [
  "What is the current situation in the Pacific Ocean and what does Ridge predict next month?",
  "How could a positive Indian Ocean Dipole (IOD) modulate this ENSO outlook for India?",
  "Why did Ridge outperform XGBoost and Persistence on this dataset?",
];

export function AssistantPanel({
  open,
  onClose,
  data,
  useLlm,
  trace,
  onAppendTrace,
}: AssistantPanelProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [showTrace, setShowTrace] = useState(false);

  const activeBriefing = data.answer || data.summary || "";

  const handleAsk = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q || loading) return;
    setQuestion("");
    setChats((prev) => [...prev, { role: "user", content: q }]);
    setLoading(true);
    try {
      const resp = await sendAssistantMessage(q, useLlm, {
        latest_month: data.latest_month,
        prediction: data.prediction,
        pacific_observations: data.pacific_observations,
        pacific_advisory: {
          alert_status: data.pacific_advisory.alert_status,
          advisory_date: data.pacific_advisory.advisory_date,
        },
      });
      if (resp.tool_trace?.length) {
        onAppendTrace(resp.tool_trace);
      }
      setChats((prev) => [
        ...prev,
        { role: "assistant", content: resp.answer, mode: resp.mode },
      ]);
    } catch (err) {
      setChats((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Assistant request error: ${
            err instanceof Error ? err.message : "Failed to reach backend"
          }`,
          mode: "error",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 280, damping: 28 }}
            className="relative w-full max-w-2xl h-full hud-panel bg-[#080A0D] p-5 flex flex-col gap-3 overflow-hidden"
          >
            <span className="hud-corner-tl" />
            <span className="hud-corner-tr" />
            <span className="hud-corner-bl" />
            <span className="hud-corner-br" />

            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#23272E] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[#38BDF8]" />
                  <h2 className="font-display text-base font-bold uppercase tracking-wider text-[#F4F6F8]">
                    GRIM AI CLIMATE BRIEFING &amp; ANALYST
                  </h2>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#7E8691]">
                  <span className="inline-flex items-center gap-1 text-[#FFB703]">
                    <Sparkles className="h-3 w-3" />
                    {data.model_llm || data.openrouter?.model || "Deterministic Fallback"}
                  </span>
                  <span>• MODE: {data.mode}</span>
                  <span>• SCAN: {data.fetched_at_ist}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="border border-[#2D333B] bg-[#101318] p-1.5 text-[#7E8691] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Collapsible Tool Trace */}
            <div className="border border-[#23272E] bg-[#0B0D11]">
              <button
                type="button"
                onClick={() => setShowTrace(!showTrace)}
                className="w-full px-3 py-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#CBD5E1] hover:bg-white/[0.03]"
              >
                <span>OPENROUTER TOOL-CALL TRACE ({trace.length} CALLS)</span>
                {showTrace ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
              {showTrace && (
                <div className="border-t border-[#1E232A] p-2.5 space-y-1.5 max-h-36 overflow-y-auto font-mono text-[10px]">
                  {trace.length === 0 ? (
                    <p className="text-[#7E8691]">
                      Click RUN LIVE SCAN with LLM enabled to trace live tool execution.
                    </p>
                  ) : (
                    trace.map((step, i) => (
                      <div key={i} className="flex items-center justify-between text-[#CBD5E1]">
                        <span>
                          ROUND {step.round}: {step.tool}
                        </span>
                        {step.ok ? (
                          <span className="inline-flex items-center gap-1 text-[#34D399]">
                            <CheckCircle2 className="h-3 w-3" /> OK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#FF3B30]">
                            <XCircle className="h-3 w-3" /> FAIL
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Structured Briefing + Conversation */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              <div className="border border-[#23272E] bg-[#090B0E] p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#FF9F1C] mb-2">
                  STRUCTURED CLIMATE-ML REPORT (0)–(d)
                </p>
                {activeBriefing ? (
                  <div className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-[#E2E8F0]">
                    {activeBriefing}
                  </div>
                ) : (
                  <p className="font-mono text-xs text-[#7E8691]">
                    Click <strong>RUN LIVE SCAN</strong> in the top header to generate the full
                    live Pacific + Ridge ML + India monsoon briefing via OpenRouter.
                  </p>
                )}
              </div>

              {chats.map((msg, idx) => (
                <div
                  key={idx}
                  className={`border p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap ${
                    msg.role === "user"
                      ? "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#E0F2FE] ml-8"
                      : "border-[#23272E] bg-[#0B0D11] text-[#E2E8F0] mr-4"
                  }`}
                >
                  <span className="block text-[9px] uppercase tracking-wider text-[#7E8691] mb-1">
                    {msg.role === "user" ? "OPERATOR" : `GRIM ASSISTANT (${msg.mode || "grounded"})`}
                  </span>
                  {msg.content}
                </div>
              ))}
            </div>

            {/* Quick Prompts */}
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleAsk(s)}
                  disabled={loading}
                  className="border border-[#23272E] bg-[#0A0C0E] px-2.5 py-1 font-mono text-[10px] text-[#CBD5E1] hover:border-[#FF9F1C] hover:text-white transition-colors text-left"
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAsk();
              }}
              className="flex items-center gap-2 border border-[#2D333B] bg-[#07090B] px-3 py-2 focus-within:border-[#FF9F1C]"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask GRIM about Pacific anomalies, India monsoon, IOD, or Ridge ML..."
                className="flex-1 bg-transparent font-mono text-xs text-white placeholder:text-[#7E8691] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !question.trim()}
                className="inline-flex items-center gap-1.5 border border-[#FF9F1C] bg-[#FF9F1C] px-3 py-1 font-mono text-[11px] font-bold text-[#050607] hover:brightness-110 disabled:opacity-50"
              >
                <Send className="h-3 w-3" />
                <span>{loading ? "..." : "ASK"}</span>
              </button>
            </form>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
