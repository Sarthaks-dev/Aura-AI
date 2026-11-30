import { useState, useEffect, useMemo, useRef } from "react";
import {
  ActiveTab,
  CareerActivityEvent,
  CareerTargetProfile,
  CopilotModelOption,
  CopilotModelSelection,
  AppMode,
  GeminiModelId,
  Message,
  MessageModelMeta,
  ModelsStatusResponse,
  ChatThread,
  ResumeAnalysisResult,
  RoadmapMetadata,
  RoadmapInsufficientEvidence,
  RoadmapStep,
  ScanSnapshot,
} from "./types";
import ShaderBackground from "./components/ShaderBackground";
import ThreeBackground from "./components/ThreeBackground";
import WorkspaceShell from "./components/WorkspaceShell";
import ExploreWorkspace from "./components/ExploreWorkspace";
import ResumeWorkspace, { RESUME_SCAN_STEPS } from "./components/ResumeWorkspace";
import InsightsWorkspace from "./components/InsightsWorkspace";
import CopilotWorkspace from "./components/CopilotWorkspace";
import { toLocalDateKey } from "./components/visualization/CareerActivityGrid";
import { deriveSkillEvidenceFromWorkspace } from "./utils/resumeMetrics";

interface CachedRoadmapPayload {
  targetRole: string;
  targetCompany?: string;
  targetLevel: string;
  overallReadiness: string;
  completedWorkSummary?: string;
  competencyAreas: RoadmapMetadata["competencyAreas"];
  phases: RoadmapStep[];
  generatedAt: string;
}

const CLIENT_REQUEST_TIMEOUT_MS = 35000;
const RECENT_TARGETS_STORAGE_KEY = "aura_recent_career_targets_v1";

function loadRecentTargets(): CareerTargetProfile[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_TARGETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CareerTargetProfile =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof item.id === "string" &&
          typeof item.targetRole === "string" &&
          item.targetRole.trim().length > 0 &&
          typeof item.targetCompany === "string" &&
          item.targetCompany.trim().length > 0 &&
          typeof item.savedAt === "string"
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

async function fetchJsonWithTimeout(
  url: string,
  payload: unknown,
  timeoutMs = CLIENT_REQUEST_TIMEOUT_MS
): Promise<{ ok: boolean; status: number; data: any }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    const isJsonResponse =
      contentType.includes("application/json") || contentType.includes("+json");

    if (!isJsonResponse) {
      return {
        ok: false,
        status: response.status,
        data: response.ok
          ? { error: "AI service is temporarily unavailable. Please try again shortly." }
          : null,
      };
    }

    const data = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("The AI request took too long to complete. Please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>("landing");
  const [activeTab, setActiveTab] = useState<ActiveTab>(ActiveTab.EXPLORE);

  const [resumeStrength, setResumeStrength] = useState(0);
  const [missingSkills, setMissingSkills] = useState<
    { name: string; priority: "High" | "Med" | "Low" }[]
  >([]);

  // Lifted ResumeWorkspace state (preserved across tab switches; starts honestly empty)
  const [resumeText, setResumeText] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [targetCompany, setTargetCompany] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [recentTargets, setRecentTargets] = useState<CareerTargetProfile[]>(() =>
    loadRecentTargets()
  );
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [analysisResult, setAnalysisResult] = useState<ResumeAnalysisResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [hasScannedResume, setHasScannedResume] = useState(false);
  const [uploadedResumeFile, setUploadedResumeFile] = useState<{
    name: string;
    pageCount: number;
    sizeBytes: number;
  } | null>(null);

  // Lifted InsightsWorkspace state (preserved across tab switches)
  const [roadmap, setRoadmap] = useState<RoadmapStep[]>([]);
  const [roadmapMetadata, setRoadmapMetadata] = useState<RoadmapMetadata | null>(null);
  const [roadmapInsufficientEvidence, setRoadmapInsufficientEvidence] =
    useState<RoadmapInsufficientEvidence | null>(null);
  const [completedMilestones, setCompletedMilestones] = useState<Record<string, boolean>>({});
  const [completedMilestoneHistory, setCompletedMilestoneHistory] = useState<string[]>([]);
  const [currentRoleInput, setCurrentRoleInput] = useState("");
  const [targetRoleInput, setTargetRoleInput] = useState("");
  const [isGeneratingRoadmap, setIsGeneratingRoadmap] = useState(false);
  const [unlockedMessage, setUnlockedMessage] = useState<string | null>(null);
  const [roadmapError, setRoadmapError] = useState<string | null>(null);
  const [hasGeneratedRoadmap, setHasGeneratedRoadmap] = useState(false);

  // Derive Skill Intelligence strictly from real ATS scan or Roadmap competency evidence
  const skills = useMemo(
    () =>
      deriveSkillEvidenceFromWorkspace({
        hasScannedResume,
        analysisResult,
        competencyAreas: roadmapMetadata?.competencyAreas,
        resumeText,
      }),
    [hasScannedResume, analysisResult, roadmapMetadata, resumeText]
  );

  // Real live session career activity events & ATS scan history (zero pre-seeded demo data)
  const [careerActivities, setCareerActivities] = useState<CareerActivityEvent[]>([]);
  const [scanHistory, setScanHistory] = useState<ScanSnapshot[]>([]);

  // Initial clean Copilot thread (zero fabricated history or claims)
  const [threads, setThreads] = useState<ChatThread[]>(() => [
    {
      id: "thread-main",
      title: "Career Strategy Session",
      created: new Date().toISOString().split("T")[0],
      messages: [],
    },
  ]);

  const [activeThreadId, setActiveThreadId] = useState<string>("thread-main");
  const [selectedCopilotModel, setSelectedCopilotModel] =
    useState<CopilotModelSelection>("auto");
  const [modelStatus, setModelStatus] = useState<ModelsStatusResponse | null>(null);
  const [modelOptions, setModelOptions] = useState<CopilotModelOption[]>([]);
  const [modelStatusLoading, setModelStatusLoading] = useState(false);
  const [modelStatusError, setModelStatusError] = useState<string | null>(null);
  const [lastUsedCopilotModel, setLastUsedCopilotModel] =
    useState<MessageModelMeta | null>(null);
  const [autoRequestFailed, setAutoRequestFailed] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isBooting, setIsBooting] = useState(false);
  const [bootText, setBootText] = useState("");
  const [pendingInsightsSection, setPendingInsightsSection] = useState<"radar" | "roadmap" | null>(
    null
  );

  const isMountedRef = useRef(true);
  const bootTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const scanStepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unlockedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanInFlightRef = useRef(false);
  const roadmapInFlightRef = useRef(false);
  const chatInFlightRef = useRef(false);
  const modelStatusInFlightRef = useRef(false);
  const scanCacheRef = useRef<Map<string, ResumeAnalysisResult>>(new Map());
  const roadmapCacheRef = useRef<Map<string, CachedRoadmapPayload>>(new Map());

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
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearBootTimers();
      if (scanStepIntervalRef.current) clearInterval(scanStepIntervalRef.current);
      if (unlockedTimerRef.current) clearTimeout(unlockedTimerRef.current);
    };
  }, []);

  const refreshModelStatus = async () => {
    if (modelStatusInFlightRef.current) return;
    modelStatusInFlightRef.current = true;
    setModelStatusLoading(true);
    setModelStatusError(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch("/api/models/status", {
        method: "GET",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error("Model status unavailable");
      }
      const data = (await response.json()) as Partial<ModelsStatusResponse> | null;
      if (!data || !Array.isArray(data.copilotOptions) || !Array.isArray(data.models)) {
        throw new Error("Model status unavailable");
      }
      if (!isMountedRef.current) return;
      const validResponse = data as ModelsStatusResponse;
      setModelStatus(validResponse);
      setModelOptions(validResponse.copilotOptions);
    } catch {
      if (!isMountedRef.current) return;
      setModelStatusError("Model status unavailable");
    } finally {
      clearTimeout(timeoutId);
      modelStatusInFlightRef.current = false;
      if (isMountedRef.current) {
        setModelStatusLoading(false);
      }
    }
  };

  useEffect(() => {
    if (appMode === "workspace" && activeTab === ActiveTab.COPILOT) {
      void refreshModelStatus();
    }
  }, [appMode, activeTab]);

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

  const persistRecentTarget = (target: {
    targetRole: string;
    targetCompany: string;
    experienceLevel?: string;
  }) => {
    const cleanRole = target.targetRole.trim();
    const cleanCompany = target.targetCompany.trim();
    const cleanLevel = (target.experienceLevel ?? "").trim();
    if (!cleanRole || !cleanCompany) return;

    const entry: CareerTargetProfile = {
      id: `${cleanRole.toLowerCase()}::${cleanCompany.toLowerCase()}::${cleanLevel.toLowerCase()}`,
      targetRole: cleanRole,
      targetCompany: cleanCompany,
      ...(cleanLevel ? { experienceLevel: cleanLevel } : {}),
      savedAt: new Date().toISOString(),
    };

    setRecentTargets((prev) => {
      const next = [entry, ...prev.filter((item) => item.id !== entry.id)].slice(0, 6);
      try {
        window.localStorage.setItem(RECENT_TARGETS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage availability errors
      }
      return next;
    });
  };

  const handleSaveCareerTarget = (target: {
    targetRole: string;
    targetCompany: string;
    experienceLevel?: string;
  }) => {
    const cleanRole = target.targetRole.trim();
    const cleanCompany = target.targetCompany.trim();
    const cleanLevel = (target.experienceLevel ?? "").trim();
    if (!cleanRole || !cleanCompany) return;

    setTargetRole(cleanRole);
    setTargetCompany(cleanCompany);
    setExperienceLevel(cleanLevel);
    setTargetRoleInput(cleanRole);
    if (scanNotice) setScanNotice(null);
    persistRecentTarget({
      targetRole: cleanRole,
      targetCompany: cleanCompany,
      experienceLevel: cleanLevel,
    });
  };

  const handleScanResume = async () => {
    if (scanInFlightRef.current) return;
    const trimmedResume = resumeText.trim();
    const trimmedRole = targetRole.trim();
    const trimmedCompany = targetCompany.trim();
    if (!trimmedResume || !trimmedRole || !trimmedCompany) return;

    const cacheKey = `${trimmedResume.replace(/\s+/g, " ")}::${trimmedRole.toLowerCase()}::${trimmedCompany.toLowerCase()}`;
    const cachedResult = scanCacheRef.current.get(cacheKey);
    if (cachedResult) {
      setScanError(null);
      setAnalysisResult(cachedResult);
      setHasScannedResume(true);
      handleUpdateResumeContext(cachedResult.strengthScore, cachedResult.recommendedSkills);
      setScanNotice("Showing verified ATS results for your current resume and target.");
      return;
    }

    if (scanStepIntervalRef.current) {
      clearInterval(scanStepIntervalRef.current);
      scanStepIntervalRef.current = null;
    }

    scanInFlightRef.current = true;
    setIsScanning(true);
    setScanStep(0);
    setScanError(null);
    setScanNotice(null);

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
      const { ok, status, data } = await fetchJsonWithTimeout("/api/analyze-resume", {
        resumeText: trimmedResume,
        targetRole: trimmedRole,
        targetCompany: trimmedCompany,
      });

      if (!isMountedRef.current) return;

      if (!ok) {
        const errMsg =
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : `AI service is temporarily unavailable (HTTP ${status}).`;
        console.warn("[Resume scan] Request did not succeed:", errMsg);
        // Preserve existing valid analysisResult / hasScannedResume / missingSkills on error
        setScanError(errMsg);
        return;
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
        console.warn("[Resume scan] Invalid payload shape received.");
        setScanError("We couldn't process the AI response. Please try again.");
        return;
      }

      scanCacheRef.current.set(cacheKey, data);
      setAnalysisResult(data);
      setHasScannedResume(true);
      handleUpdateResumeContext(data.strengthScore, data.recommendedSkills);
      persistRecentTarget({
        targetRole: trimmedRole,
        targetCompany: trimmedCompany,
        experienceLevel,
      });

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
          targetRole: trimmedRole,
          targetCompany: trimmedCompany,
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
        description: `${trimmedRole} at ${trimmedCompany}`,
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
      if (!isMountedRef.current) return;
      const errMsg =
        error instanceof Error
          ? error.message
          : "AI service is temporarily unavailable. Please try again shortly.";
      console.warn("[Resume scan] Network or timeout failure:", errMsg);
      setScanError(errMsg);
    } finally {
      scanInFlightRef.current = false;
      if (scanStepIntervalRef.current) {
        clearInterval(scanStepIntervalRef.current);
        scanStepIntervalRef.current = null;
      }
      if (isMountedRef.current) {
        setIsScanning(false);
      }
    }
  };

  const handleToggleMilestone = (stepId: string, milestone: string) => {
    const key = `${stepId}-${milestone}`;
    const nextValue = !completedMilestones[key];
    const newCompleted = { ...completedMilestones, [key]: nextValue };
    setCompletedMilestones(newCompleted);

    const targetStep = roadmap.find((s) => s.id === stepId);
    if (targetStep) {
      if (nextValue) {
        const doneInStep = targetStep.milestones.filter(
          (m) => !!newCompleted[`${targetStep.id}-${m}`]
        ).length;
        const totalInStep = targetStep.milestones.length;
        const isStepDoneNow = doneInStep === totalInStep;
        setCompletedMilestoneHistory((prev) =>
          prev.includes(milestone) ? prev : [...prev, milestone]
        );
        recordActivity({
          type: "milestone_completed",
          title: `${milestone} completed`,
          description: targetStep.title,
          intensity: isStepDoneNow ? 4 : 2,
          source: "roadmap",
          roadmapPhase: targetStep.title,
          milestone,
          ...(targetStep.competency ? { skillsAffected: [targetStep.competency] } : {}),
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
      } else {
        setCompletedMilestoneHistory((prev) => prev.filter((item) => item !== milestone));
        setCareerActivities((prev) =>
          prev.filter(
            (ev) =>
              !(
                ev.type === "milestone_completed" &&
                ev.milestone === milestone &&
                ev.roadmapPhase === targetStep.title
              )
          )
        );
      }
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
    if (roadmapInFlightRef.current) return;

    const trimmedTarget = targetRoleInput.trim();
    const trimmedCurrent = currentRoleInput.trim();
    const trimmedResume = resumeText.trim();
    const hasSubstantiveResume = trimmedResume.length >= 80;
    const hasAtsEvidence = Boolean(hasScannedResume && analysisResult);

    if (!trimmedTarget || (!hasSubstantiveResume && !hasAtsEvidence)) {
      const missingEvidence: string[] = [];
      if (!trimmedTarget) {
        missingEvidence.push("Target role objective");
      }
      if (!hasSubstantiveResume && !hasAtsEvidence) {
        missingEvidence.push(
          "Resume text or uploaded PDF (at least 80 characters describing your experience and skills)"
        );
      }
      if (!trimmedCurrent) {
        missingEvidence.push("Current role or position");
      }
      if (!experienceLevel.trim()) {
        missingEvidence.push("Experience level (e.g., Junior, Mid-Level, Senior, Staff)");
      }
      if (!hasAtsEvidence) {
        missingEvidence.push("Optional but recommended: Baseline ATS scan in Resume");
      }
      setRoadmapError(null);
      setRoadmapInsufficientEvidence({
        message: "Your roadmap needs more career evidence before it can be personalized.",
        missingEvidence,
      });
      return;
    }

    const activeCheckedMilestones = roadmap.flatMap((step) =>
      step.milestones.filter((m) => !!completedMilestones[`${step.id}-${m}`])
    );
    const allCompletedMilestones = Array.from(
      new Set([...completedMilestoneHistory, ...activeCheckedMilestones])
    );

    const roadmapCacheKey = JSON.stringify({
      currentRole: trimmedCurrent.toLowerCase(),
      targetRole: trimmedTarget.toLowerCase(),
      targetCompany: targetCompany.trim().toLowerCase(),
      experienceLevel: experienceLevel.trim().toLowerCase(),
      resumeText: trimmedResume.replace(/\s+/g, " "),
      atsScore: hasScannedResume && analysisResult ? analysisResult.matchScore : null,
      atsKeywords: hasScannedResume && analysisResult ? analysisResult.atsKeywords : [],
      completedMilestones: [...allCompletedMilestones].sort(),
    });

    const cachedRoadmap = roadmapCacheRef.current.get(roadmapCacheKey);
    if (cachedRoadmap) {
      setRoadmapError(null);
      setRoadmapInsufficientEvidence(null);
      setRoadmap(cachedRoadmap.phases);
      setRoadmapMetadata({
        targetRole: cachedRoadmap.targetRole || trimmedTarget,
        targetCompany: cachedRoadmap.targetCompany || targetCompany.trim() || undefined,
        targetLevel: cachedRoadmap.targetLevel || experienceLevel.trim() || undefined,
        overallReadiness: cachedRoadmap.overallReadiness || "",
        competencyAreas: cachedRoadmap.competencyAreas,
        completedWorkSummary: cachedRoadmap.completedWorkSummary,
        generatedAt: cachedRoadmap.generatedAt,
      });
      setHasGeneratedRoadmap(true);
      showUnlockedBanner(
        "Roadmap already matches your current resume, target, and completed milestones."
      );
      return;
    }

    roadmapInFlightRef.current = true;
    setIsGeneratingRoadmap(true);
    setRoadmapError(null);
    setRoadmapInsufficientEvidence(null);
    setUnlockedMessage(null);
    try {
      const { ok, status, data } = await fetchJsonWithTimeout("/api/roadmap", {
        currentRole: trimmedCurrent,
        targetRole: trimmedTarget,
        targetCompany: targetCompany.trim(),
        experienceLevel: experienceLevel.trim(),
        resumeText: trimmedResume,
        hasScannedResume,
        analysisResult: hasScannedResume ? analysisResult : undefined,
        completedMilestones: allCompletedMilestones,
      });

      if (!isMountedRef.current) return;

      if (status === 422 && data?.insufficientEvidence) {
        setRoadmapInsufficientEvidence({
          message:
            typeof data.message === "string"
              ? data.message
              : "Your roadmap needs more career evidence before it can be personalized.",
          missingEvidence: Array.isArray(data.missingEvidence) ? data.missingEvidence : [],
        });
        return;
      }

      if (!ok) {
        const errMsg =
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : `AI service is temporarily unavailable (HTTP ${status}).`;
        console.warn("[Roadmap generation] Request did not succeed:", errMsg);
        // Existing roadmap / milestones remain preserved
        setRoadmapError(errMsg);
        return;
      }

      if (
        !data ||
        !Array.isArray(data.phases) ||
        data.phases.length === 0 ||
        !Array.isArray(data.competencyAreas)
      ) {
        console.warn("[Roadmap generation] Invalid payload shape received.");
        setRoadmapError("We couldn't process the AI response. Please try again.");
        return;
      }

      roadmapCacheRef.current.set(roadmapCacheKey, data);
      setRoadmap(data.phases);
      setRoadmapMetadata({
        targetRole: data.targetRole || trimmedTarget,
        targetCompany: data.targetCompany || targetCompany.trim() || undefined,
        targetLevel: data.targetLevel || experienceLevel.trim() || undefined,
        overallReadiness: data.overallReadiness || "",
        competencyAreas: data.competencyAreas,
        completedWorkSummary: data.completedWorkSummary,
        generatedAt: data.generatedAt || new Date().toISOString(),
      });
      setCompletedMilestoneHistory(allCompletedMilestones);
      setCompletedMilestones({});
      setHasGeneratedRoadmap(true);
      showUnlockedBanner(`Dynamic Roadmap compiled for ${trimmedTarget}!`);

      const totalMilestonesCount = data.phases.reduce(
        (acc: number, p: RoadmapStep) => acc + (p.milestones?.length ?? 0),
        0
      );
      const gapCount = data.competencyAreas.filter(
        (c: { status: string }) => c.status === "gap" || c.status === "partial"
      ).length;
      const topGapNames = data.competencyAreas
        .filter((c: { status: string }) => c.status === "gap" || c.status === "partial")
        .slice(0, 3)
        .map((c: { competency: string }) => c.competency);

      recordActivity({
        type: "roadmap_generated",
        title: "Career roadmap generated",
        description: `${trimmedCurrent || "Resume Profile"} → ${trimmedTarget}`,
        intensity: 3,
        source: "roadmap",
        ...(topGapNames.length > 0 ? { skillsAffected: topGapNames } : {}),
        metrics: [
          { label: "Phases", value: `${data.phases.length}` },
          { label: "Milestones", value: `${totalMilestonesCount}` },
          { label: "Gaps Targeted", value: `${gapCount}` },
        ],
        evidence: [
          `Compiled ${totalMilestonesCount} evidence-backed milestones for ${trimmedTarget}`,
        ],
        impact: `Structured gap-driven transition plan toward ${trimmedTarget}`,
        nextActionLabel: "Open Career Roadmap",
        targetTab: ActiveTab.INSIGHTS,
        insightsSection: "roadmap",
      });
    } catch (error) {
      if (!isMountedRef.current) return;
      const errMsg =
        error instanceof Error
          ? error.message
          : "AI service is temporarily unavailable. Please try again shortly.";
      console.warn("[Roadmap generation] Network or timeout failure:", errMsg);
      setRoadmapError(errMsg);
    } finally {
      roadmapInFlightRef.current = false;
      if (isMountedRef.current) {
        setIsGeneratingRoadmap(false);
      }
    }
  };

  const requestCopilotReply = async (conversationMessages: Message[], queryText: string) => {
    if (chatInFlightRef.current) return;

    chatInFlightRef.current = true;
    setChatError(null);
    setIsGenerating(true);

    const targetThreadId = activeThreadId;
    const targetThreadTitle = activeThread.title;

    const totalMilestones = roadmap.reduce((acc, step) => acc + step.milestones.length, 0);
    const completedCount = roadmap.reduce(
      (acc, step) =>
        acc + step.milestones.filter((m) => !!completedMilestones[`${step.id}-${m}`]).length,
      0
    );
    const activePhase =
      roadmap.find((s) => s.status === "active") ||
      roadmap.find((s) => s.status !== "completed") ||
      null;
    const nextMilestone =
      activePhase?.milestones.find((m) => !completedMilestones[`${activePhase.id}-${m}`]) || null;

    const copilotContext = {
      hasScannedResume,
      ...(hasScannedResume && analysisResult
        ? {
            atsMatchScore: analysisResult.matchScore,
            resumeStrength: analysisResult.strengthScore,
            missingKeywords: analysisResult.atsKeywords.slice(0, 12),
            ...(analysisResult.feedback?.trim()
              ? { atsFeedback: analysisResult.feedback.trim().slice(0, 1000) }
              : {}),
            ...(analysisResult.suggestedBulletPoints?.length > 0
              ? { atsSuggestedBullets: analysisResult.suggestedBulletPoints.slice(0, 5) }
              : {}),
          }
        : {}),
      missingSkills: hasScannedResume ? missingSkills : [],
      ...(roadmapMetadata?.competencyAreas?.length
        ? {
            competencyEvidence: roadmapMetadata.competencyAreas.slice(0, 10).map((c) => ({
              competency: c.competency,
              status: c.status,
              currentEvidence: c.currentEvidence,
            })),
          }
        : {}),
      ...(targetRole.trim() ? { targetRole: targetRole.trim() } : {}),
      ...(targetCompany.trim() ? { targetCompany: targetCompany.trim() } : {}),
      ...(experienceLevel.trim() ? { experienceLevel: experienceLevel.trim() } : {}),
      ...(roadmap.length > 0
        ? {
            roadmapProgress: {
              completedMilestones: completedCount,
              totalMilestones,
              ...(nextMilestone ? { nextMilestone } : {}),
            },
          }
        : {}),
      ...(resumeText.trim()
        ? { resumeExcerpt: resumeText.trim().slice(0, 2500) }
        : {}),
      activeTab,
    };

    try {
      const { ok, status, data } = await fetchJsonWithTimeout("/api/chat", {
        messages: conversationMessages,
        context: copilotContext,
        model: selectedCopilotModel,
      });

      if (!isMountedRef.current) return;

      if (!ok) {
        const errMsg =
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : `AI service is temporarily unavailable (HTTP ${status}).`;
        console.warn("[Copilot] Request did not succeed:", errMsg);
        setChatError(errMsg);
        if (selectedCopilotModel === "auto") {
          setAutoRequestFailed(true);
          setLastUsedCopilotModel((prev) => (prev?.requestedModel === "auto" ? null : prev));
        }
        void refreshModelStatus();
        return;
      }

      if (!data || typeof data.text !== "string" || !data.text.trim()) {
        console.warn("[Copilot] Empty or invalid response received.");
        setChatError("We couldn't process the AI response. Please try again.");
        if (selectedCopilotModel === "auto") {
          setAutoRequestFailed(true);
          setLastUsedCopilotModel((prev) => (prev?.requestedModel === "auto" ? null : prev));
        }
        return;
      }

      const isKnownModelId = (val: unknown): val is GeminiModelId =>
        val === "gemini-3.8-flash" ||
        val === "gemini-3.6-flash" ||
        val === "gemini-3.1-flash-lite" ||
        val === "gemini-2.5-flash";

      const modelMeta: MessageModelMeta | undefined = isKnownModelId(data.modelUsed)
        ? {
            modelUsed: data.modelUsed,
            requestedModel:
              data.requestedModel === "auto" || isKnownModelId(data.requestedModel)
                ? data.requestedModel
                : selectedCopilotModel,
            fallbackUsed: Boolean(data.fallbackUsed),
          }
        : undefined;

      if (modelMeta) {
        setLastUsedCopilotModel(modelMeta);
        if (modelMeta.requestedModel === "auto") {
          setAutoRequestFailed(false);
        }
      }
      void refreshModelStatus();

      const newBotMessage: Message = {
        id: `msg-bot-${Date.now()}`,
        sender: "assistant",
        text: data.text,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        ...(modelMeta ? { modelMeta } : {}),
      };

      setThreads((prevThreads) =>
        prevThreads.map((thread) => {
          if (thread.id === targetThreadId) {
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
        ...(hasScannedResume && missingSkills.length > 0
          ? { skillsAffected: missingSkills.slice(0, 3).map((s) => s.name) }
          : {}),
        metrics: [
          { label: "Thread", value: targetThreadTitle },
          ...(hasScannedResume
            ? [{ label: "Resume Strength", value: `${resumeStrength}%` }]
            : []),
        ],
        evidence: [`Query: ${queryText.slice(0, 80)}${queryText.length > 80 ? "…" : ""}`],
        impact: `Generated strategy response inside "${targetThreadTitle}"`,
        nextActionLabel: "Continue in Copilot",
        targetTab: ActiveTab.COPILOT,
      });
    } catch (error) {
      if (!isMountedRef.current) return;
      const errMsg =
        error instanceof Error
          ? error.message
          : "AI service is temporarily unavailable. Please try again shortly.";
      console.warn("[Copilot] Network or timeout failure:", errMsg);
      setChatError(errMsg);
      if (selectedCopilotModel === "auto") {
        setAutoRequestFailed(true);
        setLastUsedCopilotModel((prev) => (prev?.requestedModel === "auto" ? null : prev));
      }
      void refreshModelStatus();
    } finally {
      chatInFlightRef.current = false;
      if (isMountedRef.current) {
        setIsGenerating(false);
      }
    }
  };

  const handleSendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatInFlightRef.current || isGenerating) return;

    const newUserMessage: Message = {
      id: `msg-${Date.now()}`,
      sender: "user",
      text: trimmed,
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
    await requestCopilotReply(conversationMessages, trimmed);
  };

  const handleRetryLastChat = async () => {
    if (chatInFlightRef.current || isGenerating || activeThread.messages.length === 0) return;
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
      title: `Strategy Thread #${threads.length + 1}`,
      created: new Date().toISOString().split("T")[0],
      messages: [],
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
      setTimeout(() => setBootText("INITIALIZING_CAREER_REASONING_ENGINE... 92%"), 1200),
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
                  An intelligent career navigator for the modern tech workforce. Analyze your trajectory, identify opportunities, and move forward with data-driven insights.
                </p>

                <div className="flex justify-center w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleInitializeCore}
                    className="magnetic-btn px-8 py-3.5 rounded-xl font-label-md text-sm text-on-primary font-semibold shadow-glow flex items-center justify-center gap-2 group cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Initialize Core
                    <span className="group-hover:translate-x-1 transition-transform material-symbols-outlined text-sm font-bold">
                      arrow_forward
                    </span>
                  </button>
                </div>
              </div>
            </section>
          </main>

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
              recentTargets={recentTargets}
              onSaveCareerTarget={handleSaveCareerTarget}
              threads={threads}
              careerActivities={careerActivities}
              scanHistory={scanHistory}
              onNavigate={navigateToTab}
            />
          )}

          {activeTab === ActiveTab.RESUME && (
            <ResumeWorkspace
              resumeText={resumeText}
              onChangeResumeText={(val) => {
                setResumeText(val);
                if (scanNotice) setScanNotice(null);
              }}
              targetRole={targetRole}
              onChangeTargetRole={(val) => {
                setTargetRole(val);
                setTargetRoleInput(val);
                if (scanNotice) setScanNotice(null);
              }}
              targetCompany={targetCompany}
              onChangeTargetCompany={(val) => {
                setTargetCompany(val);
                if (scanNotice) setScanNotice(null);
              }}
              experienceLevel={experienceLevel}
              onChangeExperienceLevel={setExperienceLevel}
              recentTargets={recentTargets}
              onSelectRecentTarget={handleSaveCareerTarget}
              isScanning={isScanning}
              scanStep={scanStep}
              analysisResult={analysisResult}
              scanError={scanError}
              scanNotice={scanNotice}
              hasScannedResume={hasScannedResume}
              scanHistory={scanHistory}
              uploadedResumeFile={uploadedResumeFile}
              onChangeUploadedResumeFile={setUploadedResumeFile}
              onRunScan={handleScanResume}
              onDismissError={() => setScanError(null)}
              onDismissNotice={() => setScanNotice(null)}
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
              analysisResult={analysisResult}
              missingSkills={missingSkills}
              targetRole={targetRole}
              targetCompany={targetCompany}
              experienceLevel={experienceLevel}
              roadmap={roadmap}
              completedMilestones={completedMilestones}
              onNavigate={navigateToTab}
              onNavigateToResume={() => navigateToTab(ActiveTab.RESUME)}
              onSelectThread={handleSelectThread}
              activeThreadId={activeThreadId}
              onNewThread={handleNewThread}
              selectedModel={selectedCopilotModel}
              onSelectModel={setSelectedCopilotModel}
              modelOptions={modelStatus?.copilotOptions ?? modelOptions}
              modelStatusLoading={modelStatusLoading}
              modelStatusError={modelStatusError}
              lastUsedModel={lastUsedCopilotModel}
              autoRequestFailed={autoRequestFailed}
              onRefreshModelStatus={() => void refreshModelStatus()}
              isCompact={false}
            />
          )}

          {activeTab === ActiveTab.INSIGHTS && (
            <InsightsWorkspace
              skills={skills}
              missingSkills={missingSkills}
              roadmap={roadmap}
              roadmapMetadata={roadmapMetadata}
              roadmapInsufficientEvidence={roadmapInsufficientEvidence}
              completedMilestones={completedMilestones}
              completedMilestoneHistory={completedMilestoneHistory}
              currentRoleInput={currentRoleInput}
              onChangeCurrentRoleInput={setCurrentRoleInput}
              targetRoleInput={targetRoleInput}
              onChangeTargetRoleInput={setTargetRoleInput}
              targetCompany={targetCompany}
              experienceLevel={experienceLevel}
              onChangeExperienceLevel={setExperienceLevel}
              resumeText={resumeText}
              isGeneratingRoadmap={isGeneratingRoadmap}
              unlockedMessage={unlockedMessage}
              roadmapError={roadmapError}
              hasScannedResume={hasScannedResume}
              hasGeneratedRoadmap={hasGeneratedRoadmap}
              analysisResult={analysisResult}
              careerActivities={careerActivities}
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
