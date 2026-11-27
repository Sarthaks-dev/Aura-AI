import { useState, useRef, useEffect, FormEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  Radar,
  RotateCcw,
  Route,
  Send,
  SlidersHorizontal,
  Sparkles,
  Target,
  User,
  X,
} from "lucide-react";
import { Message, ChatThread } from "../types";
import AnimatedMetricValue from "./ui/AnimatedMetricValue";
import { useCursorSpotlight } from "./ui/useCursorSpotlight";

interface CopilotWorkspaceProps {
  messages: Message[];
  onSendMessage: (text: string) => void;
  onRetryLastMessage?: () => void;
  isGenerating: boolean;
  error?: string | null;
  onDismissError?: () => void;
  historyThreads: ChatThread[];
  currentScore: number;
  hasScannedResume?: boolean;
  missingSkills: { name: string; priority: "High" | "Med" | "Low" }[];
  targetRole?: string;
  targetCompany?: string;
  onNavigateToResume?: () => void;
  onSelectThread: (id: string) => void;
  activeThreadId: string;
  onNewThread: () => void;
  isCompact?: boolean;
  onOpenFullWorkspace?: () => void;
}

export default function CopilotWorkspace({
  messages,
  onSendMessage,
  onRetryLastMessage,
  isGenerating,
  error = null,
  onDismissError,
  historyThreads,
  currentScore,
  hasScannedResume = false,
  missingSkills,
  targetRole = "",
  targetCompany = "",
  onNavigateToResume,
  onSelectThread,
  activeThreadId,
  onNewThread,
  isCompact = false,
  onOpenFullWorkspace,
}: CopilotWorkspaceProps) {
  const [inputText, setInputText] = useState("");
  const chatContainerRef = useRef<HTMLDivElement | null>(null);
  const hasMountedRef = useRef(false);
  const spotlight = useCursorSpotlight();

  const activeThread = historyThreads.find((t) => t.id === activeThreadId) || historyThreads[0];

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const container = chatContainerRef.current;
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
  }, [messages, isGenerating, error]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isGenerating) return;
    onSendMessage(inputText.trim());
    setInputText("");
  };

  const handlePresetClick = (text: string) => {
    if (isGenerating) return;
    onSendMessage(text);
  };

  const presetActions = [
    {
      title: "Prioritize next move",
      text: "What should I focus on next given my resume and gaps?",
      icon: Radar,
      accent: "text-secondary bg-emerald-500/14 border-emerald-400/25",
    },
    {
      title: "Refine bullet metrics",
      text: "Rewrite my strongest experience bullet using X-Y-Z impact metrics",
      icon: FileText,
      accent: "text-primary bg-emerald-500/14 border-emerald-400/25",
    },
    {
      title: "Build a 4-week sprint",
      text: "Outline a 4-week study plan for my highest-priority skill gap",
      icon: Route,
      accent: "text-indigo-300 bg-indigo-500/14 border-indigo-400/25",
    },
  ];

  const isQuotaError = Boolean(
    error && /rate\s*limit|quota|429|resource_exhausted/i.test(error)
  );
  const targetLabel = [targetRole.trim(), targetCompany.trim()].filter(Boolean).join(" · ");

  return (
    <div
      className={`glass-panel-primary rounded-2xl overflow-hidden flex flex-col ${
        isCompact ? "lg:flex-row h-[620px]" : "lg:flex-row min-h-[660px] lg:h-[740px]"
      } w-full ${isGenerating ? "ai-processing-panel" : ""}`}
      id="copilot-workspace-container"
    >
      {/* 1. Thread Navigation Sidebar */}
      <aside
        aria-label="Conversation threads"
        className="w-full lg:w-68 bg-white/[0.025] backdrop-blur-xl border-b lg:border-b-0 lg:border-r border-white/[0.09] flex flex-col p-4 flex-shrink-0"
      >
        <div className="flex items-center justify-between px-1 mb-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-3.5 h-3.5 text-secondary" />
            <h2 className="font-label-md text-xs font-semibold text-on-surface uppercase tracking-wider">
              Threads
            </h2>
          </div>
          <span className="font-mono-sm text-[11px] text-secondary tabular-nums">
            {historyThreads.length}
          </span>
        </div>

        <div className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto custom-scrollbar flex-grow lg:pr-1 mb-3.5">
          {historyThreads.map((thread) => {
            const isSelected = thread.id === activeThreadId;
            return (
              <button
                key={thread.id}
                type="button"
                onClick={() => onSelectThread(thread.id)}
                aria-current={isSelected ? "true" : undefined}
                className={`relative text-left px-3.5 py-2.5 rounded-xl border transition-all duration-200 cursor-pointer whitespace-nowrap lg:whitespace-normal active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                  isSelected
                    ? "glass-active text-on-surface"
                    : "bg-white/[0.02] border-transparent text-on-surface-variant hover:bg-white/[0.07] hover:border-white/[0.12] hover:text-on-surface hover:translate-x-0.5"
                }`}
              >
                <span className="block text-xs font-semibold truncate">{thread.title}</span>
                <span className="hidden lg:flex items-center gap-2 mt-1 font-mono-sm text-[10px] text-on-surface-variant/80 tabular-nums">
                  <span>{thread.created}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {thread.messages.length} {thread.messages.length === 1 ? "msg" : "msgs"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onNewThread}
          className="glass-control flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-on-surface hover:text-secondary font-label-md text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
        >
          <Plus className="w-3.5 h-3.5 text-secondary" />
          <span>New Thread</span>
        </button>
      </aside>

      {/* 2. Main Conversation Pane */}
      <div className="flex-grow flex flex-col relative bg-gradient-to-b from-white/[0.015] via-transparent to-black/20 overflow-hidden min-w-0">
        {/* Conversation Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.09] bg-white/[0.025] backdrop-blur-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-secondary shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-headline-lg text-sm font-semibold text-on-surface truncate">
                {activeThread?.title || "Career Strategy Thread"}
              </h3>
              <p className="text-[11px] text-on-surface-variant truncate">
                {targetLabel ? `Context: ${targetLabel}` : "AI Career Strategist"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-mono-sm text-on-surface-variant shrink-0 tabular-nums">
            <span>
              {messages.length} {messages.length === 1 ? "message" : "messages"}
            </span>
            {hasScannedResume && (
              <span className="hidden sm:inline text-secondary font-semibold">
                · ATS {currentScore}%
              </span>
            )}
          </div>
        </div>

        {/* Messages Area */}
        <div
          ref={chatContainerRef}
          className="flex-grow overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-5"
        >
          {messages.length === 0 ? (
            <div className="my-auto flex flex-col items-center text-center max-w-md mx-auto py-8">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-secondary mb-4 shadow-[0_0_24px_-6px_rgba(16,185,129,0.4)]">
                <Bot className="w-6 h-6" />
              </div>
              <h4 className="font-headline-lg text-base font-semibold text-on-surface mb-1.5">
                Ask your Career Copilot what to work on next.
              </h4>
              <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                Grounded in your active resume baseline, prioritized skill gaps, and target role.
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const isBot = m.sender === "assistant";
              return (
                <div
                  key={m.id}
                  className={`flex gap-3 max-w-2xl ${isBot ? "self-start" : "self-end flex-row-reverse"}`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 border shadow-sm ${
                      isBot
                        ? "bg-emerald-500/18 border-emerald-400/35 text-secondary shadow-[0_0_16px_-6px_rgba(16,185,129,0.45)]"
                        : "bg-indigo-500/18 border-indigo-400/35 text-indigo-300"
                    }`}
                  >
                    {isBot ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
                  </div>

                  <div className="flex flex-col gap-1.5 min-w-0">
                    <div
                      className={`px-4 py-3.5 text-xs sm:text-sm leading-relaxed border rounded-2xl ${
                        isBot
                          ? "glass-card text-on-surface rounded-bl-sm"
                          : "bg-indigo-500/16 border-indigo-400/32 backdrop-blur-md text-on-surface rounded-br-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_24px_-12px_rgba(99,102,241,0.3)]"
                      }`}
                    >
                      <div className="space-y-1.5">
                        {m.text.split("\n").map((line, lIdx) => {
                          if (line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
                            return (
                              <li key={lIdx} className="ml-4 list-disc text-on-surface-variant">
                                {line.trim().substring(2)}
                              </li>
                            );
                          }
                          return (
                            <p key={lIdx} className="last:mb-0">
                              {line}
                            </p>
                          );
                        })}
                      </div>
                    </div>
                    <span
                      className={`font-mono-sm text-[10px] text-on-surface-variant/75 tabular-nums px-1 ${
                        isBot ? "text-left" : "text-right"
                      }`}
                    >
                      {isBot ? "Aura Copilot" : "You"} · {m.timestamp}
                    </span>
                  </div>
                </div>
              );
            })
          )}

          {/* Starter Quick Directives (fill conversation intelligently on fresh threads) */}
          {messages.length <= 1 && !error && (
            <div className="flex flex-col gap-2.5 mt-auto pt-3 max-w-2xl w-full self-start sm:pl-11 animate-fade-blur">
              <span className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider">
                Suggested Strategy Prompts
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {presetActions.map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.text}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => handlePresetClick(act.text)}
                      {...spotlight}
                      className="glass-card-interactive glass-spotlight text-left p-3.5 rounded-xl flex flex-col justify-between gap-2.5 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                    >
                      <div className="flex items-center justify-between gap-2 relative z-10">
                        <span
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center ${act.accent}`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-secondary group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <div className="relative z-10">
                        <div className="text-xs font-semibold text-on-surface group-hover:text-secondary transition-colors">
                          {act.title}
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-1 leading-snug line-clamp-2">
                          {act.text}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* AI Processing Indicator */}
          {isGenerating && (
            <div className="flex gap-3 max-w-2xl self-start animate-fade-blur">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/18 border border-emerald-400/35 flex items-center justify-center text-secondary shrink-0">
                <Loader2 className="w-4 h-4 animate-spin" />
              </div>
              <div className="glass-card rounded-2xl rounded-bl-sm px-4 py-3 flex flex-col gap-2 min-w-[240px]">
                <span className="text-xs font-medium text-secondary">
                  Aura Copilot is analyzing your career context...
                </span>
                <div className="w-full h-1 rounded-full ai-shimmer-track">
                  <div className="ai-shimmer-bar rounded-full" />
                </div>
              </div>
            </div>
          )}

          {/* Dedicated AI Failure Glass Card (Preserves User Message & Provides Retry) */}
          {error && (
            <div
              role="alert"
              className="w-full max-w-2xl self-start rounded-2xl bg-error/[0.09] backdrop-blur-md border border-error/35 shadow-[inset_0_1px_0_rgba(255,180,171,0.16),0_12px_28px_-14px_rgba(0,0,0,0.75)] p-4 sm:p-5 animate-fade-blur"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-error/15 border border-error/35 flex items-center justify-center text-error shrink-0">
                    <AlertCircle className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-semibold text-error">
                      {isQuotaError
                        ? "Gemini API Rate Limit or Quota Exceeded"
                        : "Copilot Request Failed"}
                    </h4>
                    <p className="text-xs text-on-error-container mt-1 leading-relaxed">
                      {error}
                    </p>
                    <p className="text-[11px] text-on-surface-variant mt-1.5">
                      {isQuotaError
                        ? "Your message is preserved above. Wait a moment and retry once quota resets."
                        : "Your message is preserved above. You can retry the request without retyping."}
                    </p>
                  </div>
                </div>

                {onDismissError && (
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="glass-control text-error hover:text-on-error-container p-1.5 rounded-lg cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error/70"
                    aria-label="Dismiss error"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {onRetryLastMessage && (
                <div className="mt-3.5 pt-3 border-t border-error/20 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onRetryLastMessage}
                    disabled={isGenerating}
                    className="glass-control px-3.5 py-1.5 rounded-xl border-error/40 bg-error/12 hover:bg-error/22 text-error text-xs font-semibold flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error/70"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry Request</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Substantial Glass Composer Dock */}
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 border-t border-white/[0.09] bg-white/[0.03] backdrop-blur-xl"
        >
          <div className="relative max-w-4xl mx-auto flex items-center gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask Aura Copilot about resume strategy, gaps, or interviews..."
              disabled={isGenerating}
              aria-label="Message Aura AI career strategist"
              className="glass-input w-full rounded-xl py-3.5 pl-4 pr-14 text-xs sm:text-sm placeholder:text-outline"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isGenerating}
              aria-label="Send message"
              className="magnetic-btn absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-on-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/80"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
          <div className="mt-2.5 max-w-4xl mx-auto flex items-center justify-between gap-3 flex-wrap text-[11px] text-on-surface-variant">
            <span>
              {isCompact
                ? "Copilot Preview · Synced"
                : "Responses draw from your active target role, resume strength, and skill gaps"}
            </span>
            <span className="hidden sm:inline font-mono-sm text-[10px] text-on-surface-variant/80">
              Press Enter to send
            </span>
            {isCompact && onOpenFullWorkspace && (
              <button
                type="button"
                onClick={onOpenFullWorkspace}
                className="text-secondary hover:underline cursor-pointer font-medium"
              >
                Open Full View →
              </button>
            )}
          </div>
        </form>
      </div>

      {/* 3. Connected Active Career Context Sidebar */}
      {!isCompact && (
        <aside
          aria-label="Active career context"
          className="hidden xl:flex w-80 bg-white/[0.025] backdrop-blur-xl border-l border-white/[0.09] flex-col p-5 overflow-y-auto custom-scrollbar flex-shrink-0"
        >
          <div className="flex items-center justify-between gap-2 mb-4 border-b border-white/[0.08] pb-3.5">
            <h3 className="font-headline-lg text-sm font-semibold text-on-surface flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-secondary" />
              <span>Active Context</span>
            </h3>
            <span className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
              Grounded
            </span>
          </div>

          <div className="flex flex-col gap-4">
            {/* Active Career Target */}
            {targetLabel && (
              <div className="glass-card rounded-xl p-4">
                <div className="flex items-center gap-1.5 font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider mb-1.5">
                  <Target className="w-3 h-3 text-secondary" />
                  <span>Target Profile</span>
                </div>
                <div className="text-sm font-semibold text-on-surface truncate">
                  {targetRole.trim() || "Target role unset"}
                </div>
                {targetCompany.trim() && (
                  <div className="text-xs text-on-surface-variant mt-0.5 truncate">
                    {targetCompany.trim()}
                  </div>
                )}
              </div>
            )}

            {/* Resume Strength */}
            <div className="glass-card rounded-xl p-4">
              <h4 className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider mb-2">
                Resume Strength
              </h4>
              {hasScannedResume ? (
                <>
                  <div className="flex items-end gap-1 mb-2.5">
                    <span className="text-3xl font-display-lg text-secondary font-bold tracking-tight tabular-nums">
                      <AnimatedMetricValue value={currentScore} />
                    </span>
                    <span className="text-on-surface-variant font-mono-sm text-xs mb-1">/100</span>
                  </div>
                  <div className="w-full bg-white/[0.06] rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-secondary h-full rounded-full transition-all duration-500"
                      style={{ width: `${currentScore}%` }}
                    />
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div className="text-sm font-semibold text-on-surface">
                    Not analyzed yet
                  </div>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    Run your first ATS scan to ground Copilot advice with live resume scoring.
                  </p>
                  {onNavigateToResume && (
                    <button
                      type="button"
                      onClick={onNavigateToResume}
                      className="glass-control self-start px-3 py-1.5 rounded-lg text-xs font-semibold text-secondary hover:text-on-surface flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                    >
                      <span>Run ATS Scan</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Focus Areas / ATS Gaps */}
            <div className="glass-card rounded-xl p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h4 className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider">
                  {hasScannedResume ? "ATS-Identified Gaps" : "Starter Focus Areas"}
                </h4>
                <span className="font-mono-sm text-[10px] text-on-surface-variant tabular-nums">
                  {missingSkills.length}
                </span>
              </div>
              {missingSkills.length > 0 ? (
                <ul className="flex flex-col gap-2.5">
                  {missingSkills.map((sk) => (
                    <li
                      key={sk.name}
                      className="flex items-center justify-between gap-2 text-xs pb-2 last:pb-0 border-b last:border-b-0 border-white/[0.06]"
                    >
                      <span className="font-medium text-on-surface truncate">{sk.name}</span>
                      <span
                        className={`font-mono-sm text-[10px] uppercase tracking-wider font-semibold shrink-0 ${
                          sk.priority === "High"
                            ? "text-error"
                            : sk.priority === "Med"
                            ? "text-secondary"
                            : "text-on-surface-variant"
                        }`}
                      >
                        {sk.priority}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Run an ATS scan in the Resume tab to surface prioritized skill gaps.
                </p>
              )}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
