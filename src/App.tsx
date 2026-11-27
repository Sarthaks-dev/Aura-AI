import { useState, useEffect, useRef } from "react";
import {
  ActiveTab,
  CareerActivityEvent,
  AppMode,
  Message,
  ChatThread,
  ResumeAnalysisResult,
  SkillGap,
  RoadmapStep,
  ScanSnapshot,
} from "./types";
import {
  DEFAULT_SKILL_GAPS,
  DEFAULT_RESUME_TEXT,
  DEFAULT_ROADMAP,
} from "./data";
import ShaderBackground from "./components/ShaderBackground";
import ThreeBackground from "./components/ThreeBackground";
import WorkspaceShell from "./components/WorkspaceShell";
import ExploreWorkspace from "./components/ExploreWorkspace";
import ResumeWorkspace, { RESUME_SCAN_STEPS } from "./components/ResumeWorkspace";
import InsightsWorkspace from "./components/InsightsWorkspace";
import CopilotWorkspace from "./components/CopilotWorkspace";
import { toLocalDateKey } from "./components/visualization/CareerActivityGrid";
import { TEMPORARY_DEMO_CAREER_ACTIVITIES } from "./data/temporaryDemoCareerActivities";

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>("landing");
  const [activeTab, setActiveTab] = useState<ActiveTab>(ActiveTab.EXPLORE);

  const [resumeStrength, setResumeStrength] = useState(86);
  const [missingSkills, setMissingSkills] = useState<
    { name: string; priority: "High" | "Med" | "Low" }[]
  >([
    { name: "GraphQL", priority: "High" },
    { name: "System Design", priority: "Med" },
    { name: "AWS", priority: "Low" },
  ]);

  // Lifted ResumeWorkspace state (preserved across tab switches)
  const [resumeText, setResumeText] = useState(DEFAULT_RESUME_TEXT);
  const [targetRole, setTargetRole] = useState("Senior React Architect");
  const [targetCompany, setTargetCompany] = useState("Stripe");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [analysisResult, setAnalysisResult] = useState<ResumeAnalysisResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [hasScannedResume, setHasScannedResume] = useState(false);

  // Lifted InsightsWorkspace state (preserved across tab switches)
  const [skills] = useState<SkillGap[]>(DEFAULT_SKILL_GAPS);
  const [roadmap, setRoadmap] = useState<RoadmapStep[]>(DEFAULT_ROADMAP);
  const [completedMilestones, setCompletedMilestones] = useState<Record<string, boolean>>({});
  const [currentRoleInput, setCurrentRoleInput] = useState("React Developer");
  const [targetRoleInput, setTargetRoleInput] = useState("Staff Graphics Engineer");
  const [isGeneratingRoadmap, setIsGeneratingRoadmap] = useState(false);
  const [unlockedMessage, setUnlockedMessage] = useState<string | null>(null);
  const [roadmapError, setRoadmapError] = useState<string | null>(null);
  const [hasGeneratedRoadmap, setHasGeneratedRoadmap] = useState(false);

  // Real live session career activity events & ATS scan history
  const [careerActivities, setCareerActivities] = useState<CareerActivityEvent[]>([]);
  const [scanHistory, setScanHistory] = useState<ScanSnapshot[]>([]);

  // Combine real session activity with isolated temporary prototype data (easy to remove when persistence is added)
  const combinedCareerActivities: CareerActivityEvent[] = [
    ...careerActivities,
    ...TEMPORARY_DEMO_CAREER_ACTIVITIES,
  ];

  // Initial historical chat threads
  const [threads, setThreads] = useState<ChatThread[]>([
    {
      id: "thread-stripe",
      title: "Stripe Resume Optimization",
      created: "2026-06-26",
      messages: [
        {
          id: "m1",
          sender: "assistant",
          text: "Welcome back to the Intelligence Hub. I've analyzed your latest resume update against the top 50 tech companies. How would you like to proceed today?",
          timestamp: "10:00 AM",
        },
      ],
    },
    {
      id: "thread-gap",
      title: "Q3 Skill Gap Analysis",
      created: "2026-06-25",
      messages: [
        {
          id: "m2",
          sender: "assistant",
          text: "Let's perform a comprehensive gap mitigation query. Based on your current profile, WebGL, GraphQL subgraphs, and Systems Design present high priorities. Let me know what you want to study first.",
          timestamp: "02:30 PM",
        },
      ],
    },
    {
      id: "thread-interview",
      title: "Mock Interview: Vercel",
      created: "2026-06-24",
      messages: [
        {
          id: "m3",
          sender: "assistant",
          text: "Vercel Frontend Mock interview ready. Let's practice with optimization pipelines. Question: Describe how you would implement streaming server-rendering using React Suspense.",
          timestamp: "11:15 AM",
        },
      ],
    },
  ]);

  const [activeThreadId, setActiveThreadId] = useState<string>("thread-stripe");
  const [isGenerating, setIsGenerating] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isBooting, setIsBooting] = useState(false);
  const [bootText, setBootText] = useState("");
  const [pendingInsightsSection, setPendingInsightsSection] = useState<"radar" | "roadmap" | null>(
    null
  );

  const bootTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const scanStepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unlockedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0];

  const clearBootTimers = () => {
    bootTimersRef.current.forEach((timer) => clearTimeout(timer));
    bootTimersRef.current = [];
  };

  const recordActivity = (
    entry: Omit<CareerActivityEvent, "id" | "dateKey" | "timestamp">
  ) => {
    const now = new Date();
    const dateKey = toLocalDateKey(now);
    const timestamp = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    setCareerActivities((prev) => [
      {
        ...entry,
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        dateKey,
        timestamp,
      },
      ...prev,
    ]);
  };

  useEffect(() => {
    return () => {
      clearBootTimers();
      if (scanStepIntervalRef.current) clearInterval(scanStepIntervalRef.current);
      if (unlockedTimerRef.current) clearTimeout(unlockedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (appMode === "workspace" && activeTab === ActiveTab.INSIGHTS && pendingInsightsSection) {
      const sectionId =
        pendingInsightsSection === "roadmap" ? "insights-roadmap-section" : "insights-radar-section";
      const frame = requestAnimationFrame(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        setPendingInsightsSection(null);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [appMode, activeTab, pendingInsightsSection]);

  const navigateToTab = (
    tab: ActiveTab,
    options?: { insightsSection?: "radar" | "roadmap" }
  ) => {
    clearBootTimers();
    setIsBooting(false);
    setAppMode("workspace");
    setActiveTab(tab);

    if (tab === ActiveTab.INSIGHTS && options?.insightsSection) {
      setPendingInsightsSection(options.insightsSection);
    } else {
      setPendingInsightsSection(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleBackToLanding = () => {
    clearBootTimers();
    setIsBooting(false);
    setPendingInsightsSection(null);
    setAppMode("landing");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleUpdateResumeContext = (
    strength: number,
    skillsList: { name: string; priority: "High" | "Med" | "Low" }[]
  ) => {
    setResumeStrength(strength);
    setMissingSkills(skillsList);
  };

  const showUnlockedBanner = (message: string) => {
    if (unlockedTimerRef.current) clearTimeout(unlockedTimerRef.current);
    setUnlockedMessage(message);
    unlockedTimerRef.current = setTimeout(() => setUnlockedMessage(null), 5000);
  };

  const handleScanResume = async () => {
    if (!resumeText.trim() || !targetRole.trim() || !targetCompany.trim()) return;

    if (scanStepIntervalRef.current) {
      clearInterval(scanStepIntervalRef.current);
      scanStepIntervalRef.current = null;
    }

    setIsScanning(true);
    setScanStep(0);
    setScanError(null);

    scanStepIntervalRef.current = setInterval(() => {
      setScanStep((prev) => {
        if (prev < RESUME_SCAN_STEPS.length - 1) {
          return prev + 1;
        }
        if (scanStepIntervalRef.current) {
          clearInterval(scanStepIntervalRef.current);
          scanStepIntervalRef.current = null;
        }
        return prev;
      });
    }, 1200);

    try {
      const response = await fetch("/api/analyze-resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText, targetRole, targetCompany }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error || `ATS analysis failed (HTTP ${response.status}).`);
      }

      if (
        !data ||
        typeof data.matchScore !== "number" ||
        typeof data.strengthScore !== "number" ||
        !Array.isArray(data.atsKeywords) ||
        !Array.isArray(data.suggestedBulletPoints) ||
        !Array.isArray(data.recommendedSkills) ||
        typeof data.feedback !== "string"
      ) {
        throw new Error("Received an invalid ATS analysis payload from the server.");
      }

      setAnalysisResult(data);
      setHasScannedResume(true);
      handleUpdateResumeContext(data.strengthScore, data.recommendedSkills);
      const now = new Date();
      const dateKey = toLocalDateKey(now);
      const scanTime = now.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setScanHistory((prev) => [
        ...prev,
        {
          id: `scan-${Date.now()}`,
          dateKey,
          timestamp: scanTime,
          targetRole,
          targetCompany,
          matchScore: data.matchScore,
          strengthScore: data.strengthScore,
          keywordCount: data.atsKeywords.length,
          gapCount: data.recommendedSkills.length,
        },
      ]);
      const recommendedSkillNames = data.recommendedSkills.map(
        (s: { name: string }) => s.name
      );
      recordActivity({
        type: "resume_analyzed",
        title: "Resume analyzed",
        description: `${targetRole} at ${targetCompany}`,
        intensity: data.matchScore >= 80 ? 4 : data.matchScore >= 60 ? 3 : 2,
        source: "resume",
        skillsAffected: recommendedSkillNames,
        metrics: [
          { label: "ATS Match", value: `${data.matchScore}%` },
          { label: "Strength", value: `${data.strengthScore}%` },
          { label: "Missing Keywords", value: `${data.atsKeywords.length}` },
        ],
        evidence: data.atsKeywords.slice(0, 4).map((kw: string) => `Flagged keyword: ${kw}`),
        impact: `Identified ${data.atsKeywords.length} missing role keywords & ${data.recommendedSkills.length} priority skills`,
        nextActionLabel: "Refine Resume & Keywords",
        targetTab: ActiveTab.RESUME,
      });
    } catch (error) {
      console.error("Resume scan error:", error);
      setAnalysisResult(null);
      setScanError(error instanceof Error ? error.message : "Failed to complete ATS scan.");
    } finally {
      if (scanStepIntervalRef.current) {
        clearInterval(scanStepIntervalRef.current);
        scanStepIntervalRef.current = null;
      }
      setIsScanning(false);
    }
  };

  const handleToggleMilestone = (stepId: string, milestone: string) => {
    const key = `${stepId}-${milestone}`;
    const nextValue = !completedMilestones[key];
    const newCompleted = { ...completedMilestones, [key]: nextValue };
    setCompletedMilestones(newCompleted);

    const targetStep = roadmap.find((s) => s.id === stepId);
    if (nextValue && targetStep) {
      const doneInStep = targetStep.milestones.filter(
        (m) => !!newCompleted[`${targetStep.id}-${m}`]
      ).length;
      const totalInStep = targetStep.milestones.length;
      const isStepDoneNow = doneInStep === totalInStep;
      recordActivity({
        type: "milestone_completed",
        title: "Milestone completed",
        description: milestone,
        intensity: isStepDoneNow ? 4 : 2,
        source: "roadmap",
        roadmapPhase: targetStep.title,
        milestone,
        metrics: [
          { label: "Phase Progress", value: `${doneInStep}/${totalInStep}` },
          { label: "Phase Status", value: isStepDoneNow ? "Completed" : "Active" },
        ],
        evidence: [`Completed in ${targetStep.title} (${targetStep.role})`],
        impact: isStepDoneNow
          ? `Completed ${targetStep.title} & progressed roadmap`
          : `Advanced ${targetStep.title} (${doneInStep}/${totalInStep} milestones)`,
        nextActionLabel: "View Roadmap Timeline",
        targetTab: ActiveTab.INSIGHTS,
        insightsSection: "roadmap",
      });
    }

    const updatedRoadmap = roadmap.map((step, idx) => {
      if (idx === 0) {
        const isStepDone = step.milestones.every((m) => newCompleted[`${step.id}-${m}`]);
        return {
          ...step,
          status: isStepDone ? ("completed" as const) : ("active" as const),
        };
      }

      const prevStep = roadmap[idx - 1];
      const isPrevCompleted = prevStep.milestones.every((m) => newCompleted[`${prevStep.id}-${m}`]);

      if (isPrevCompleted) {
        if (step.status === "locked") {
          showUnlockedBanner(`Progression Triggered! Unlocked: "${step.title}"`);
        }
        const isThisStepCompleted = step.milestones.every((m) => newCompleted[`${step.id}-${m}`]);
        return {
          ...step,
          status: isThisStepCompleted ? ("completed" as const) : ("active" as const),
        };
      }

      return { ...step, status: "locked" as const };
    });

    setRoadmap(updatedRoadmap);
  };

  const handleGenerateRoadmap = async () => {
    if (!currentRoleInput.trim() || !targetRoleInput.trim()) return;

    setIsGeneratingRoadmap(true);
    setRoadmapError(null);
    setUnlockedMessage(null);
    try {
      const response = await fetch("/api/roadmap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentRole: currentRoleInput, targetRole: targetRoleInput }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error || `Roadmap generation failed (HTTP ${response.status}).`);
      }

      if (!Array.isArray(data) || data.length === 0) {
        throw new Error("Received an invalid roadmap payload from the server.");
      }

      setRoadmap(data);
      setCompletedMilestones({});
      setHasGeneratedRoadmap(true);
      showUnlockedBanner(`Dynamic Roadmap compiled for ${targetRoleInput}!`);
      const totalMilestonesCount = data.reduce(
        (acc: number, p: RoadmapStep) => acc + (p.milestones?.length ?? 0),
        0
      );
      recordActivity({
        type: "roadmap_generated",
        title: "Career roadmap generated",
        description: `${currentRoleInput} → ${targetRoleInput}`,
        intensity: 3,
        source: "roadmap",
        metrics: [
          { label: "Structure", value: `${data.length} Milestone Sets` },
          { label: "Milestones", value: `${totalMilestonesCount}` },
        ],
        evidence: [
          `Compiled ${totalMilestonesCount} actionable milestones for ${targetRoleInput}`,
        ],
        impact: `Structured personalized transition plan toward ${targetRoleInput}`,
        nextActionLabel: "Open Career Roadmap",
        targetTab: ActiveTab.INSIGHTS,
        insightsSection: "roadmap",
      });
    } catch (error) {
      console.error("Roadmap generation error:", error);
      setRoadmapError(
        error instanceof Error ? error.message : "Failed to generate custom roadmap."
      );
    } finally {
      setIsGeneratingRoadmap(false);
    }
  };

  const requestCopilotReply = async (conversationMessages: Message[], queryText: string) => {
    setChatError(null);
    setIsGenerating(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: conversationMessages,
          context: {
            resumeStrength,
            missingSkills,
            activeTab,
          },
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error || `Failed to consult Aura AI core (HTTP ${response.status}).`);
      }

      if (!data || typeof data.text !== "string" || !data.text.trim()) {
        throw new Error("Aura AI returned an empty or invalid response.");
      }

      const newBotMessage: Message = {
        id: `msg-bot-${Date.now()}`,
        sender: "assistant",
        text: data.text,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setThreads((prevThreads) =>
        prevThreads.map((thread) => {
          if (thread.id === activeThreadId) {
            return {
              ...thread,
              messages: [...thread.messages, newBotMessage],
            };
          }
          return thread;
        })
      );

      recordActivity({
        type: "copilot_session",
        title: "Copilot strategy session",
        description: queryText,
        intensity: 2,
        source: "copilot",
        skillsAffected: missingSkills.slice(0, 3).map((s) => s.name),
        metrics: [
          { label: "Thread", value: activeThread.title },
          ...(hasScannedResume
            ? [{ label: "Resume Strength", value: `${resumeStrength}%` }]
            : []),
        ],
        evidence: [`Query: ${queryText.slice(0, 80)}${queryText.length > 80 ? "…" : ""}`],
        impact: `Generated strategy response inside "${activeThread.title}"`,
        nextActionLabel: "Continue in Copilot",
        targetTab: ActiveTab.COPILOT,
      });
    } catch (error) {
      console.error("Chat error:", error);
      setChatError(error instanceof Error ? error.message : "Failed to consult Aura AI core.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendMessage = async (text: string) => {
    const newUserMessage: Message = {
      id: `msg-${Date.now()}`,
      sender: "user",
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const conversationMessages = [...activeThread.messages, newUserMessage];

    const updatedThreads = threads.map((thread) => {
      if (thread.id === activeThreadId) {
        return {
          ...thread,
          messages: conversationMessages,
        };
      }
      return thread;
    });

    setThreads(updatedThreads);
    await requestCopilotReply(conversationMessages, text);
  };

  const handleRetryLastChat = async () => {
    if (isGenerating || activeThread.messages.length === 0) return;
    const lastUserMessage = [...activeThread.messages]
      .reverse()
      .find((m) => m.sender === "user");
    if (!lastUserMessage) return;
    await requestCopilotReply(activeThread.messages, lastUserMessage.text);
  };

  const handleSelectThread = (id: string) => {
    setChatError(null);
    setActiveThreadId(id);
  };

  const handleNewThread = () => {
    setChatError(null);
    const newId = `thread-${Date.now()}`;
    const newThread: ChatThread = {
      id: newId,
      title: `Query Thread #${threads.length + 1}`,
      created: new Date().toISOString().split("T")[0],
      messages: [
        {
          id: `msg-${Date.now()}`,
          sender: "assistant",
          text: "I have initialized a clean thinking workspace. How can I help strategize your technical career trajectory today?",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ],
    };
    setThreads([newThread, ...threads]);
    setActiveThreadId(newId);
  };

  // Boot sequence transitions cleanly from Landing -> Career Workspace (Explore)
  const handleInitializeCore = () => {
    clearBootTimers();
    setIsBooting(true);
    setBootText("LOADING_AURA_KERNEL...");

    bootTimersRef.current = [
      setTimeout(() => setBootText("MOUNTING_ATS_SEARCH_COGNITION... 34%"), 400),
      setTimeout(() => setBootText("MAPPING_CAREER_GAPS_MATRIX_V3... 68%"), 800),
      setTimeout(() => setBootText("STABILIZING_GEMINI_REASONING_PIPELINE... 92%"), 1200),
      setTimeout(() => setBootText("SYSTEM_BOOT_COMPLETE_ONLINE"), 1500),
      setTimeout(() => {
        setIsBooting(false);
        setAppMode("workspace");
        setActiveTab(ActiveTab.EXPLORE);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }, 1800),
    ];
  };

  return (
    <>
      {/* Core Initializing Terminal Simulator overlay */}
      {isBooting && (
        <div className="fixed inset-0 z-[100] bg-background/95 backdrop-blur-md flex flex-col items-center justify-center text-center p-6">
          <div className="font-mono text-xs text-secondary mb-4 tracking-widest uppercase animate-pulse">
            SYSTEM_CONSTRUCT_ONLINE
          </div>
          <div className="font-mono text-base text-primary uppercase bg-black/40 border border-white/5 p-6 rounded-2xl w-full max-w-md shadow-glow text-left leading-relaxed">
            <span className="text-secondary mr-2">&gt;</span> {bootText}
          </div>
        </div>
      )}

      {appMode === "landing" ? (
        /* LAYER 1: LANDING PAGE (Preserves Exact Hero + Three.js + ShaderBackground) */
        <div className="relative min-h-screen flex flex-col font-body-md text-on-surface antialiased selection:bg-secondary selection:text-on-secondary">
          <ShaderBackground />
          <div className="glow-orb-1" />
          <div className="glow-orb-2" />

          {/* Minimal Landing Header */}
          <header className="glass-nav fixed top-0 inset-x-0 z-40 border-b border-white/[0.08]">
            <div className="max-w-container-max mx-auto px-margin-mobile md:px-margin-desktop h-16 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="font-headline-lg text-lg md:text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-primary to-secondary">
                  Aura AI
                </span>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigateToTab(ActiveTab.EXPLORE)}
                  className="glass-control px-4 py-2 rounded-xl font-label-md text-xs font-semibold text-on-surface hover:text-secondary cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60"
                >
                  Open Workspace
                </button>
              </div>
            </div>
          </header>

          {/* Preserved Hero Section */}
          <main className="flex-grow pt-24 pb-16 px-margin-mobile md:px-margin-desktop max-w-container-max mx-auto w-full z-10 relative flex flex-col justify-center">
            <section className="relative min-h-[70vh] flex flex-col justify-center items-center text-center py-10">
              {/* Three.js Constellation scene in background of the hero */}
              <div className="absolute inset-0 z-0 pointer-events-none opacity-80 flex justify-center items-center rounded-2xl overflow-hidden">
                <ThreeBackground />
              </div>

              <div className="relative z-10 flex flex-col items-center max-w-3xl">
                {/* System online badge */}
                <div className="glass-panel px-4 py-1.5 rounded-full mb-8 inline-flex items-center gap-2 border border-secondary/30 pulse-border">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
                  <span className="font-mono-sm text-[10px] text-secondary tracking-widest uppercase font-semibold">
                    System Online V3.0
                  </span>
                </div>

                <h1 className="font-display-lg-mobile md:font-display-lg text-4xl md:text-6xl font-bold text-on-surface mb-6 leading-tight tracking-tight">
                  Architect Your Future with <span className="text-gradient">AI Precision.</span>
                </h1>
                <p className="font-body-lg text-sm md:text-base text-on-surface-variant mb-10 max-w-2xl mx-auto leading-relaxed">
                  The premium career navigator for the elite tech workforce. Analyze your trajectory, adapt to market shifts, and advance with data-driven insights.
                </p>

                <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleInitializeCore}
                    className="magnetic-btn px-8 py-3.5 rounded-xl font-label-md text-sm text-on-primary font-semibold shadow-glow flex items-center justify-center gap-2 group cursor-pointer"
                  >
                    Initialize Core
                    <span className="group-hover:translate-x-1 transition-transform material-symbols-outlined text-sm font-bold">
                      arrow_forward
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToTab(ActiveTab.INSIGHTS, { insightsSection: "roadmap" })}
                    className="glass-panel px-8 py-3.5 rounded-xl font-label-md text-sm text-on-surface hover:text-secondary hover:bg-white/5 transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-secondary text-base">
                      play_circle
                    </span>
                    View Roadmaps
                  </button>
                </div>
              </div>
            </section>
          </main>

          {/* Clean Minimal Landing Footer */}
          <footer className="bg-surface-container-lowest/90 w-full py-8 border-t border-white/[0.06] mt-auto relative z-20">
            <div className="flex flex-col md:flex-row justify-between items-center px-margin-mobile md:px-margin-desktop max-w-container-max mx-auto gap-4">
              <div className="font-headline-lg text-base font-bold text-primary">Aura AI</div>
              <div className="font-body-md text-xs text-on-surface-variant text-center">
                © 2026 Aura AI. Precision Career Intelligence.
              </div>
              <nav aria-label="Workspace shortcuts" className="flex gap-5 flex-wrap justify-center">
                {Object.values(ActiveTab).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => navigateToTab(tab)}
                    className="font-body-md text-xs text-on-surface-variant hover:text-secondary transition-colors cursor-pointer"
                  >
                    {tab}
                  </button>
                ))}
              </nav>
            </div>
          </footer>
        </div>
      ) : (
        /* LAYER 2: PERSISTENT CAREER WORKSPACE SHELL */
        <WorkspaceShell
          activeTab={activeTab}
          onSelectTab={navigateToTab}
          onBackToLanding={handleBackToLanding}
          targetRole={targetRole}
          targetCompany={targetCompany}
        >
          {activeTab === ActiveTab.EXPLORE && (
            <ExploreWorkspace
              hasScannedResume={hasScannedResume}
              hasGeneratedRoadmap={hasGeneratedRoadmap}
              analysisResult={analysisResult}
              missingSkills={missingSkills}
              skills={skills}
              roadmap={roadmap}
              completedMilestones={completedMilestones}
              targetRole={targetRole}
              onChangeTargetRole={setTargetRole}
              targetCompany={targetCompany}
              onChangeTargetCompany={setTargetCompany}
              experienceLevel={experienceLevel}
              onChangeExperienceLevel={setExperienceLevel}
              threads={threads}
              careerActivities={combinedCareerActivities}
              scanHistory={scanHistory}
              onNavigate={navigateToTab}
            />
          )}

          {activeTab === ActiveTab.RESUME && (
            <ResumeWorkspace
              resumeText={resumeText}
              onChangeResumeText={setResumeText}
              targetRole={targetRole}
              onChangeTargetRole={setTargetRole}
              targetCompany={targetCompany}
              onChangeTargetCompany={setTargetCompany}
              experienceLevel={experienceLevel}
              onChangeExperienceLevel={setExperienceLevel}
              isScanning={isScanning}
              scanStep={scanStep}
              analysisResult={analysisResult}
              scanError={scanError}
              hasScannedResume={hasScannedResume}
              scanHistory={scanHistory}
              onRunScan={handleScanResume}
              onDismissError={() => setScanError(null)}
              onNavigate={navigateToTab}
            />
          )}

          {activeTab === ActiveTab.COPILOT && (
            <CopilotWorkspace
              messages={activeThread.messages}
              onSendMessage={handleSendMessage}
              onRetryLastMessage={handleRetryLastChat}
              isGenerating={isGenerating}
              error={chatError}
              onDismissError={() => setChatError(null)}
              historyThreads={threads}
              currentScore={resumeStrength}
              hasScannedResume={hasScannedResume}
              missingSkills={missingSkills}
              targetRole={targetRole}
              targetCompany={targetCompany}
              onNavigateToResume={() => navigateToTab(ActiveTab.RESUME)}
              onSelectThread={handleSelectThread}
              activeThreadId={activeThreadId}
              onNewThread={handleNewThread}
              isCompact={false}
            />
          )}

          {activeTab === ActiveTab.INSIGHTS && (
            <InsightsWorkspace
              skills={skills}
              missingSkills={missingSkills}
              roadmap={roadmap}
              completedMilestones={completedMilestones}
              currentRoleInput={currentRoleInput}
              onChangeCurrentRoleInput={setCurrentRoleInput}
              targetRoleInput={targetRoleInput}
              onChangeTargetRoleInput={setTargetRoleInput}
              isGeneratingRoadmap={isGeneratingRoadmap}
              unlockedMessage={unlockedMessage}
              roadmapError={roadmapError}
              hasScannedResume={hasScannedResume}
              analysisResult={analysisResult}
              careerActivities={combinedCareerActivities}
              onDismissError={() => setRoadmapError(null)}
              onToggleMilestone={handleToggleMilestone}
              onGenerateRoadmap={handleGenerateRoadmap}
              onNavigate={navigateToTab}
            />
          )}
        </WorkspaceShell>
      )}
    </>
  );
}
