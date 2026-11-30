import {
  useState,
  useRef,
  useEffect,
  useMemo,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertCircle,
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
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
import {
  ActiveTab,
  ChatThread,
  CopilotModelOption,
  CopilotModelSelection,
  Message,
  MessageModelMeta,
  ResumeAnalysisResult,
  RoadmapStep,
} from "../types";
import AnimatedMetricValue from "./ui/AnimatedMetricValue";
import { useCursorSpotlight } from "./ui/useCursorSpotlight";
import FormattedMessage from "./copilot/FormattedMessage";
import CopilotModelSelector, { formatCopilotModelLabel } from "./copilot/CopilotModelSelector";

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
  analysisResult?: ResumeAnalysisResult | null;
  missingSkills: { name: string; priority: "High" | "Med" | "Low" }[];
  targetRole?: string;
  targetCompany?: string;
  experienceLevel?: string;
  roadmap?: RoadmapStep[];
  completedMilestones?: Record<string, boolean>;
  onNavigate?: (tab: ActiveTab, options?: { insightsSection?: "radar" | "roadmap" }) => void;
  onNavigateToResume?: () => void;
  onSelectThread: (id: string) => void;
  activeThreadId: string;
  onNewThread: () => void;
  selectedModel?: CopilotModelSelection;
  onSelectModel?: (model: CopilotModelSelection) => void;
  modelOptions?: CopilotModelOption[];
  modelStatusLoading?: boolean;
  modelStatusError?: string | null;
  lastUsedModel?: MessageModelMeta | null;
  autoRequestFailed?: boolean;
  onRefreshModelStatus?: () => void;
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
  analysisResult = null,
  missingSkills,
  targetRole = "",
  targetCompany = "",
  experienceLevel = "",
  roadmap = [],
  completedMilestones = {},
  onNavigate,
  onNavigateToResume,
  onSelectThread,
  activeThreadId,
  onNewThread,
  selectedModel = "auto",
  onSelectModel,
  modelOptions = [],
  modelStatusLoading = false,
  modelStatusError = null,
  lastUsedModel = null,
  autoRequestFailed = false,
  onRefreshModelStatus,
  isCompact = false,
  onOpenFullWorkspace,
}: CopilotWorkspaceProps) {
  const [inputText, setInputText] = useState("");
  const [isMobileThreadsOpen, setIsMobileThreadsOpen] = useState(false);
  const [isCompactContextOpen, setIsCompactContextOpen] = useState(false);

  const chatContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const hasMountedRef = useRef(false);
  const spotlight = useCursorSpotlight();

  const activeThread = historyThreads.find((t) => t.id === activeThreadId) || historyThreads[0];

  // Scroll only the message stream on new messages/loading/errors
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

  // Auto-resize composer textarea gracefully without layout jump
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [inputText]);

  const submitMessage = () => {
    if (!inputText.trim() || isGenerating) return;
    onSendMessage(inputText.trim());
    setInputText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitMessage();
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handlePresetClick = (text: string) => {
    if (isGenerating) return;
    onSendMessage(text);
  };

  // Derive real roadmap state from shared App props
  const roadmapMetrics = useMemo(() => {
    const total = roadmap.reduce((acc, step) => acc + step.milestones.length, 0);
    const done = roadmap.reduce(
      (acc, step) =>
        acc + step.milestones.filter((m) => !!completedMilestones[`${step.id}-${m}`]).length,
      0
    );
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const activePhase =
      roadmap.find((s) => s.status === "active") ||
      roadmap.find((s) => s.status !== "completed") ||
      null;
    const nextMilestone =
      activePhase?.milestones.find((m) => !completedMilestones[`${activePhase.id}-${m}`]) || null;

    return { total, done, pct, activePhase, nextMilestone };
  }, [roadmap, completedMilestones]);

  // Build contextual starter prompts strictly from actual shared workspace state
  const starterPrompts = useMemo(() => {
    const topGap = missingSkills.find((s) => s.priority === "High") || missingSkills[0];
    const roleLabel = targetRole.trim() || "my target role";

    if (hasScannedResume && analysisResult) {
      return [
        {
          title: "Improve ATS match",
          text: `How can I raise my ${analysisResult.matchScore}% ATS match for ${roleLabel}${
            targetCompany.trim() ? ` at ${targetCompany.trim()}` : ""
          }?`,
          icon: Radar,
          accent: "text-secondary bg-emerald-500/14 border-emerald-400/25",
        },
        {
          title: topGap ? `Close ${topGap.name} gap` : "Prioritize skill gaps",
          text: topGap
            ? `Which missing skill is hurting my ${roleLabel} candidacy most, starting with ${topGap.name}?`
            : `Which skill gaps should I prioritize next for ${roleLabel}?`,
          icon: Target,
          accent: "text-indigo-300 bg-indigo-500/14 border-indigo-400/25",
        },
        {
          title: roadmapMetrics.nextMilestone ? "Next roadmap step" : "Rewrite experience bullet",
          text: roadmapMetrics.nextMilestone
            ? `What should I focus on this week to complete my milestone: "${roadmapMetrics.nextMilestone}"?`
            : "Rewrite my strongest experience bullet using X-Y-Z impact metrics.",
          icon: Route,
          accent: "text-secondary bg-emerald-500/14 border-emerald-400/25",
        },
      ];
    }

    return [
      {
        title: "Prioritize this week",
        text: `What should I focus on this week to prepare for ${roleLabel}${
          targetCompany.trim() ? ` at ${targetCompany.trim()}` : ""
        }?`,
        icon: Radar,
        accent: "text-secondary bg-emerald-500/14 border-emerald-400/25",
      },
      {
        title: "Strengthen resume bullets",
        text: `How can I tighten my resume accomplishments for ${roleLabel} before running an ATS scan?`,
        icon: FileText,
        accent: "text-emerald-300 bg-emerald-500/14 border-emerald-400/25",
      },
      {
        title: "Practice role interview",
        text: `Give me technical interview questions tailored to ${roleLabel}${
          targetCompany.trim() ? ` at ${targetCompany.trim()}` : ""
        }.`,
        icon: Route,
        accent: "text-indigo-300 bg-indigo-500/14 border-indigo-400/25",
      },
    ];
  }, [
    hasScannedResume,
    analysisResult,
    missingSkills,
    targetRole,
    targetCompany,
    roadmapMetrics.nextMilestone,
  ]);

  const isQuotaError = Boolean(
    error && /rate\s*limit|quota|429|resource_exhausted|temporarily unavailable|temporarily limited/i.test(error)
  );
  const isManualModelError = Boolean(
    error &&
      selectedModel !== "auto" &&
      /unavailable|limited|rate\s*limit|quota|429/i.test(error)
  );
  const targetLabel = [targetRole.trim(), targetCompany.trim()].filter(Boolean).join(" · ");
  const hasUserConversation = messages.some((m) => m.sender === "user");
  const showStarterPrompts = !error && !hasUserConversation;

  const handleNavAction = (
    tab: ActiveTab,
    options?: { insightsSection?: "radar" | "roadmap" }
  ) => {
    if (onNavigate) {
      onNavigate(tab, options);
    } else if (tab === ActiveTab.RESUME && onNavigateToResume) {
      onNavigateToResume();
    }
  };

  const renderContextCards = () => (
    <div className="flex flex-col gap-3.5">
      {/* 1. Career Target Card */}
      <button
        type="button"
        onClick={() => handleNavAction(ActiveTab.RESUME)}
        className="glass-card-interactive rounded-xl p-4 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
            <Target className="w-3 h-3 text-secondary" />
            <span>Career Target</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-secondary group-hover:translate-x-0.5 transition-all" />
        </div>
        <div className="text-sm font-semibold text-on-surface group-hover:text-secondary transition-colors truncate">
          {targetRole.trim() || "Target role unset"}
        </div>
        <div className="text-xs text-on-surface-variant mt-0.5 truncate">
          {[targetCompany.trim(), experienceLevel.trim()].filter(Boolean).join(" · ") ||
            "Configure in Resume"}
        </div>
      </button>

      {/* 2. Resume & ATS Strength Card */}
      <button
        type="button"
        onClick={() => handleNavAction(ActiveTab.RESUME)}
        className="glass-card-interactive rounded-xl p-4 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
            <FileText className="w-3 h-3 text-secondary" />
            <span>Resume Strength</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-secondary group-hover:translate-x-0.5 transition-all" />
        </div>

        {hasScannedResume ? (
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-display-lg text-secondary font-bold tracking-tight tabular-nums">
                  <AnimatedMetricValue value={currentScore} />
                </span>
                <span className="text-on-surface-variant font-mono-sm text-xs">/100</span>
              </div>
              {analysisResult && (
                <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                  ATS {analysisResult.matchScore}%
                </span>
              )}
            </div>
            <div className="w-full bg-white/[0.06] rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-secondary h-full rounded-full transition-all duration-500"
                style={{ width: `${currentScore}%` }}
              />
            </div>
            {analysisResult && analysisResult.atsKeywords.length > 0 && (
              <p className="text-[11px] text-on-surface-variant mt-2 truncate tabular-nums">
                {analysisResult.atsKeywords.length} missing keywords flagged
              </p>
            )}
          </div>
        ) : (
          <div>
            <div className="text-sm font-semibold text-on-surface group-hover:text-secondary transition-colors">
              Not analyzed yet
            </div>
            <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
              Run an ATS scan to ground Copilot in your resume.
            </p>
          </div>
        )}
      </button>

      {/* 3. Skill Gaps / Focus Areas Card */}
      <button
        type="button"
        onClick={() => handleNavAction(ActiveTab.INSIGHTS, { insightsSection: "radar" })}
        className="glass-card-interactive rounded-xl p-4 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
            <Radar className="w-3 h-3 text-indigo-400" />
            <span>{hasScannedResume ? "ATS Skill Gaps" : "Focus Areas"}</span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-secondary group-hover:translate-x-0.5 transition-all" />
        </div>

        {missingSkills.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {missingSkills.slice(0, 4).map((sk) => (
              <li
                key={sk.name}
                className="flex items-center justify-between gap-2 text-xs pb-1.5 last:pb-0 border-b last:border-b-0 border-white/[0.06]"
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
            No missing skill gaps flagged.
          </p>
        )}
      </button>

      {/* 4. Roadmap Progress Card (when roadmap data is supplied) */}
      {roadmap.length > 0 && (
        <button
          type="button"
          onClick={() => handleNavAction(ActiveTab.INSIGHTS, { insightsSection: "roadmap" })}
          className="glass-card-interactive rounded-xl p-4 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
              <Route className="w-3 h-3 text-indigo-400" />
              <span>Roadmap Progress</span>
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-secondary group-hover:translate-x-0.5 transition-all" />
          </div>

          <div className="flex items-baseline justify-between gap-2 mb-2">
            <span className="font-display-lg text-xl font-bold text-on-surface tabular-nums">
              {roadmapMetrics.pct}%
            </span>
            <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
              {roadmapMetrics.done}/{roadmapMetrics.total} milestones
            </span>
          </div>

          <div className="w-full bg-white/[0.06] rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-indigo-400 h-full rounded-full transition-all duration-500"
              style={{ width: `${roadmapMetrics.pct}%` }}
            />
          </div>

          {roadmapMetrics.nextMilestone && (
            <p className="text-[11px] text-on-surface-variant mt-2.5 line-clamp-2 leading-snug">
              Next: <span className="text-on-surface">{roadmapMetrics.nextMilestone}</span>
            </p>
          )}
        </button>
      )}
    </div>
  );

  return (
    <div
      className={`glass-panel-primary rounded-2xl overflow-hidden flex flex-col ${
        isCompact ? "lg:flex-row h-[620px]" : "lg:flex-row min-h-[680px] lg:h-[760px]"
      } w-full ${isGenerating ? "ai-processing-panel" : ""}`}
      id="copilot-workspace-container"
    >
      {/* 1. LEFT: Compact Thread Navigation Sidebar (Desktop lg+) */}
      <aside
        aria-label="Conversation threads"
        className="hidden lg:flex lg:w-60 xl:w-64 bg-white/[0.025] backdrop-blur-xl border-r border-white/[0.09] flex-col p-4 flex-shrink-0"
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

        <div className="flex flex-col gap-1.5 overflow-y-auto custom-scrollbar flex-grow pr-1 mb-3.5">
          {historyThreads.map((thread) => {
            const isSelected = thread.id === activeThreadId;
            return (
              <button
                key={thread.id}
                type="button"
                onClick={() => onSelectThread(thread.id)}
                aria-current={isSelected ? "true" : undefined}
                className={`relative text-left px-3 py-2.5 rounded-xl border transition-all duration-150 cursor-pointer active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                  isSelected
                    ? "glass-active text-on-surface"
                    : "bg-white/[0.015] border-transparent text-on-surface-variant hover:bg-white/[0.06] hover:border-white/[0.11] hover:text-on-surface hover:translate-x-0.5"
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute left-1 top-2.5 bottom-2.5 w-[3px] rounded-full bg-secondary shadow-[0_0_8px_rgba(52,211,153,0.65)]"
                  />
                )}
                <div className={isSelected ? "pl-1.5" : ""}>
                  <span className="block text-xs font-semibold truncate">{thread.title}</span>
                  <span className="flex items-center gap-1.5 mt-1 font-mono-sm text-[10px] text-on-surface-variant/80 tabular-nums">
                    <span>{thread.created}</span>
                    {thread.messages.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {thread.messages.length}{" "}
                          {thread.messages.length === 1 ? "msg" : "msgs"}
                        </span>
                      </>
                    )}
                  </span>
                </div>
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

      {/* 2. CENTER: Dominant Conversation Workspace */}
      <div className="flex-1 flex flex-col relative bg-gradient-to-b from-white/[0.015] via-transparent to-black/15 overflow-hidden min-w-0">
        {/* Compact Professional Copilot Header */}
        <div className="relative z-20 px-4 sm:px-6 py-3.5 border-b border-white/[0.09] bg-white/[0.025] backdrop-blur-xl flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-secondary shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="font-mono-sm text-[10px] uppercase tracking-widest text-secondary">
                AI Career Copilot
              </div>
              <h2 className="font-headline-lg text-sm sm:text-base font-semibold text-on-surface truncate">
                {activeThread?.title || "Career Strategy Thread"}
              </h2>
              <p className="text-[11px] text-on-surface-variant truncate">
                Career strategy · Resume · Skills
                {targetLabel ? ` · ${targetLabel}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap w-full md:w-auto justify-between md:justify-end">
            {onSelectModel && (
              <CopilotModelSelector
                selectedModel={selectedModel}
                onSelectModel={onSelectModel}
                options={modelOptions}
                isLoading={modelStatusLoading}
                statusError={modelStatusError}
                lastUsedModel={lastUsedModel}
                autoRequestFailed={autoRequestFailed}
                onRefreshStatus={onRefreshModelStatus}
                disabled={isGenerating}
              />
            )}

            <span className="hidden xl:inline font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
              {messages.length > 0
                ? `${messages.length} ${messages.length === 1 ? "message" : "messages"}`
                : "New conversation"}
            </span>

            {/* Mobile Threads Drawer Toggle (< lg) */}
            <button
              type="button"
              onClick={() => {
                setIsMobileThreadsOpen((prev) => !prev);
                setIsCompactContextOpen(false);
              }}
              aria-expanded={isMobileThreadsOpen}
              className={`lg:hidden px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                isMobileThreadsOpen
                  ? "glass-active text-secondary"
                  : "glass-control text-on-surface"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Threads</span>
            </button>

            {/* Compact Context Drawer Toggle (< xl) */}
            {!isCompact && (
              <button
                type="button"
                onClick={() => {
                  setIsCompactContextOpen((prev) => !prev);
                  setIsMobileThreadsOpen(false);
                }}
                aria-expanded={isCompactContextOpen}
                className={`xl:hidden px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                  isCompactContextOpen
                    ? "glass-active text-secondary"
                    : "glass-control text-on-surface"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Context</span>
                {isCompactContextOpen ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Compact Active Context Summary Strip (< xl) */}
        {!isCompact && (
          <div className="xl:hidden border-b border-white/[0.07] bg-white/[0.015] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-on-surface-variant min-w-0">
              <span className="truncate">
                Target:{" "}
                <strong className="text-on-surface font-medium">
                  {targetLabel || "Not set"}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-sm tabular-nums">
                {hasScannedResume ? `Resume ${currentScore}/100` : "Resume not analyzed yet"}
              </span>
              {roadmap.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-sm tabular-nums">
                    Roadmap {roadmapMetrics.pct}%
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Mobile Threads Drawer (< lg) */}
        {isMobileThreadsOpen && (
          <div className="lg:hidden border-b border-white/[0.09] bg-[#0e1217]/95 backdrop-blur-xl p-4 flex flex-col gap-3 animate-fade-blur">
            <div className="flex items-center justify-between">
              <span className="font-mono-sm text-[11px] uppercase tracking-wider text-secondary">
                Select Conversation Thread
              </span>
              <button
                type="button"
                onClick={() => {
                  onNewThread();
                  setIsMobileThreadsOpen(false);
                }}
                className="glass-control px-3 py-1.5 rounded-lg text-xs font-semibold text-secondary flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Thread</span>
              </button>
            </div>
            <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto custom-scrollbar">
              {historyThreads.map((thread) => {
                const isSelected = thread.id === activeThreadId;
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      onSelectThread(thread.id);
                      setIsMobileThreadsOpen(false);
                    }}
                    aria-current={isSelected ? "true" : undefined}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? "glass-active text-on-surface font-semibold"
                        : "glass-control text-on-surface-variant"
                    }`}
                  >
                    <span className="truncate">{thread.title}</span>
                    <span className="font-mono-sm text-[10px] opacity-80 shrink-0 tabular-nums">
                      {thread.created}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Expandable Active Context Panel (< xl) */}
        {!isCompact && isCompactContextOpen && (
          <div className="xl:hidden border-b border-white/[0.09] bg-[#0e1217]/95 backdrop-blur-xl p-4 max-h-80 overflow-y-auto custom-scrollbar animate-fade-blur">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {renderContextCards()}
            </div>
          </div>
        )}

        {/* Conversation Stream */}
        <div
          ref={chatContainerRef}
          className="flex-grow overflow-y-auto custom-scrollbar px-4 sm:px-6 py-5 flex flex-col"
        >
          <div className="max-w-3xl mx-auto w-full flex-grow flex flex-col gap-5">
            {messages.length === 0 ? (
              /* Intentional Empty Copilot State */
              <div className="my-auto py-8 flex flex-col items-center text-center max-w-lg mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-secondary mb-4 shadow-[0_0_24px_-6px_rgba(16,185,129,0.35)]">
                  <Bot className="w-6 h-6" />
                </div>
                <div className="font-mono-sm text-[10px] uppercase tracking-widest text-secondary mb-1.5">
                  AI Career Copilot
                </div>
                <h3 className="font-headline-xl text-lg sm:text-xl font-semibold text-on-surface mb-2">
                  Your career context is ready.
                </h3>
                <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Ask about your resume, skill gaps, roadmap milestones, interviews, or next career move
                  {targetLabel ? ` for ${targetLabel}` : ""}.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const isBot = m.sender === "assistant";
                return (
                  <div
                    key={m.id}
                    className={`flex gap-3 w-full ${
                      isBot ? "justify-start" : "justify-end"
                    }`}
                  >
                    {isBot && (
                      <div
                        aria-hidden="true"
                        className="w-8 h-8 rounded-xl bg-emerald-500/16 border border-emerald-400/30 flex items-center justify-center text-secondary shrink-0 mt-0.5"
                      >
                        <Bot className="w-4 h-4" />
                      </div>
                    )}

                    <div
                      className={`flex flex-col gap-1 min-w-0 ${
                        isBot ? "items-start max-w-[88%] sm:max-w-[80%]" : "items-end max-w-[85%] sm:max-w-[72%]"
                      }`}
                    >
                      <div
                        className={`px-4 py-3 text-xs sm:text-sm rounded-2xl max-w-full overflow-hidden break-words ${
                          isBot
                            ? "bg-white/[0.035] border border-white/[0.08] text-on-surface rounded-tl-sm"
                            : "bg-indigo-500/[0.15] border border-indigo-400/[0.28] text-on-surface rounded-tr-sm"
                        }`}
                      >
                        <FormattedMessage text={m.text} isAssistant={isBot} />
                      </div>
                      <span className="font-mono-sm text-[10px] text-on-surface-variant/70 tabular-nums px-1">
                        {isBot ? "Aura Copilot" : "You"}
                        {isBot && m.modelMeta
                          ? ` · ${
                              m.modelMeta.requestedModel === "auto"
                                ? m.modelMeta.fallbackUsed
                                  ? `Auto selected ${formatCopilotModelLabel(m.modelMeta.modelUsed, modelOptions)}`
                                  : `Generated with ${formatCopilotModelLabel(m.modelMeta.modelUsed, modelOptions)}`
                                : formatCopilotModelLabel(m.modelMeta.modelUsed, modelOptions)
                            }`
                          : ""}{" "}
                        · {m.timestamp}
                      </span>
                    </div>

                    {!isBot && (
                      <div
                        aria-hidden="true"
                        className="w-8 h-8 rounded-xl bg-indigo-500/16 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0 mt-0.5"
                      >
                        <User className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Contextual Starter Prompts (Only before user turns begin) */}
            {showStarterPrompts && (
              <div className="mt-auto pt-4 flex flex-col gap-2.5 animate-fade-blur">
                <span className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider">
                  Contextual prompts for {targetLabel || "your career profile"}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {starterPrompts.map((prompt) => {
                    const Icon = prompt.icon;
                    return (
                      <button
                        key={prompt.text}
                        type="button"
                        disabled={isGenerating}
                        onClick={() => handlePresetClick(prompt.text)}
                        {...spotlight}
                        className="glass-card-interactive glass-spotlight text-left p-3.5 rounded-xl flex flex-col justify-between gap-2.5 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                      >
                        <div className="flex items-center justify-between gap-2 relative z-10">
                          <span
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center ${prompt.accent}`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-secondary group-hover:translate-x-0.5 transition-all" />
                        </div>
                        <div className="relative z-10">
                          <div className="text-xs font-semibold text-on-surface group-hover:text-secondary transition-colors">
                            {prompt.title}
                          </div>
                          <p className="text-[11px] text-on-surface-variant mt-1 leading-snug line-clamp-2">
                            {prompt.text}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Restrained AI Processing State */}
            {isGenerating && (
              <div className="flex gap-3 items-start animate-fade-blur">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/16 border border-emerald-400/30 flex items-center justify-center text-secondary shrink-0">
                  <Loader2 className="w-4 h-4 animate-spin" />
                </div>
                <div className="bg-white/[0.035] border border-white/[0.09] rounded-2xl rounded-tl-sm px-4 py-3 flex flex-col gap-2 min-w-[240px]">
                  <span className="font-mono-sm text-[11px] uppercase tracking-wider text-secondary font-medium">
                    AI Thinking · Evaluating Career Context
                  </span>
                  <div className="w-full h-1 rounded-full ai-shimmer-track">
                    <div className="ai-shimmer-bar rounded-full" />
                  </div>
                </div>
              </div>
            )}

            {/* Clear Backend Error Card (Preserves User Input & Conversation) */}
            {error && (
              <div
                role="alert"
                className="w-full rounded-2xl bg-error/[0.09] backdrop-blur-md border border-error/35 shadow-[inset_0_1px_0_rgba(255,180,171,0.16),0_12px_28px_-14px_rgba(0,0,0,0.75)] p-4 sm:p-5 animate-fade-blur"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-error/15 border border-error/35 flex items-center justify-center text-error shrink-0">
                      <AlertCircle className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-xs sm:text-sm font-semibold text-error">
                        {isQuotaError
                          ? "AI Service Temporarily Unavailable"
                          : "Copilot Request Failed"}
                      </h3>
                      <p className="text-xs text-on-error-container mt-1 leading-relaxed">
                        {error}
                      </p>
                      <p className="text-[11px] text-on-surface-variant mt-1.5">
                        {isManualModelError
                          ? "Your message is preserved. Try another model or switch to Auto."
                          : isQuotaError
                          ? "Your message is preserved. Please try again in a moment."
                          : "Your message is preserved. You can retry the request without retyping."}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 pt-3 border-t border-error/20 flex flex-wrap items-center justify-end gap-2">
                  {onDismissError && (
                    <button
                      type="button"
                      onClick={onDismissError}
                      className="glass-control px-3 py-1.5 rounded-xl text-xs font-medium text-on-surface-variant hover:text-on-surface flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Dismiss</span>
                    </button>
                  )}
                  {isManualModelError && onSelectModel && (
                    <button
                      type="button"
                      onClick={() => onSelectModel("auto")}
                      disabled={isGenerating}
                      className="glass-control px-3 py-1.5 rounded-xl text-xs font-medium text-secondary hover:text-on-surface flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Switch to Auto</span>
                    </button>
                  )}
                  {onRetryLastMessage && (
                    <button
                      type="button"
                      onClick={onRetryLastMessage}
                      disabled={isGenerating}
                      className="glass-control px-3.5 py-1.5 rounded-xl border-error/45 bg-error/14 hover:bg-error/24 text-error text-xs font-semibold flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error/70"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retry Request</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Premium Multiline Glass Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 sm:p-4 border-t border-white/[0.09] bg-white/[0.03] backdrop-blur-xl"
        >
          <div className="max-w-3xl mx-auto">
            <div className="glass-input rounded-2xl p-2 flex items-end gap-2 focus-within:border-emerald-400/55 focus-within:shadow-[0_0_0_3px_rgba(52,211,153,0.16),0_0_24px_-8px_rgba(16,185,129,0.28)] transition-all">
              <textarea
                ref={textareaRef}
                rows={1}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder={
                  targetRole.trim()
                    ? `Ask about your resume, ${targetRole.trim()} gaps, roadmap, or next career move...`
                    : "Ask about your resume, skills, roadmap, or next career move..."
                }
                disabled={isGenerating}
                aria-label="Message AI Career Copilot"
                className="w-full bg-transparent text-on-surface placeholder:text-outline px-2.5 py-1.5 text-xs sm:text-sm leading-relaxed resize-none focus:outline-none max-h-[132px] custom-scrollbar disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || isGenerating}
                aria-label="Send message"
                className="magnetic-btn w-9 h-9 rounded-xl flex items-center justify-center text-on-primary shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/80"
              >
                {isGenerating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="mt-2 px-1 flex items-center justify-between gap-3 flex-wrap text-[11px] text-on-surface-variant">
              <span>
                {isCompact
                  ? "Copilot Preview · Synced"
                  : "Grounded in your active career target, resume evaluation, and skill gaps"}
              </span>
              <span className="hidden sm:inline font-mono-sm text-[10px] text-on-surface-variant/75">
                Enter to send · Shift+Enter for newline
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
          </div>
        </form>
      </div>

      {/* 3. RIGHT: Connected Career Context Sidebar (Desktop xl+) */}
      {!isCompact && (
        <aside
          aria-label="Active career context"
          className="hidden xl:flex w-76 bg-white/[0.025] backdrop-blur-xl border-l border-white/[0.09] flex-col p-4 overflow-y-auto custom-scrollbar flex-shrink-0"
        >
          <div className="flex items-center justify-between gap-2 mb-3.5 border-b border-white/[0.08] pb-3">
            <h3 className="font-headline-lg text-xs font-semibold uppercase tracking-wider text-on-surface flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-secondary" />
              <span>Career Context</span>
            </h3>
            <span className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
              {hasScannedResume ? "Live Sync" : "Baseline"}
            </span>
          </div>

          {renderContextCards()}
        </aside>
      )}
    </div>
  );
}
