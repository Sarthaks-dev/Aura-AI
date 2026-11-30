import { useState, type KeyboardEvent } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  Layers,
  Pencil,
  Radar,
  Route,
  Sparkles,
  Target,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import {
  ActiveTab,
  CareerActivityEvent,
  CareerTargetProfile,
  ChatThread,
  ResumeAnalysisResult,
  RoadmapStep,
  ScanSnapshot,
  SkillGap,
} from "../types";
import AnimatedMetricValue from "./ui/AnimatedMetricValue";
import { useCursorSpotlight } from "./ui/useCursorSpotlight";

interface ExploreWorkspaceProps {
  hasScannedResume: boolean;
  hasGeneratedRoadmap: boolean;
  analysisResult: ResumeAnalysisResult | null;
  missingSkills: { name: string; priority: "High" | "Med" | "Low" }[];
  skills: SkillGap[];
  roadmap: RoadmapStep[];
  completedMilestones: Record<string, boolean>;
  targetRole: string;
  onChangeTargetRole: (value: string) => void;
  targetCompany: string;
  onChangeTargetCompany: (value: string) => void;
  experienceLevel: string;
  onChangeExperienceLevel: (value: string) => void;
  recentTargets?: CareerTargetProfile[];
  onSaveCareerTarget?: (target: {
    targetRole: string;
    targetCompany: string;
    experienceLevel?: string;
  }) => void;
  threads: ChatThread[];
  careerActivities: CareerActivityEvent[];
  scanHistory: ScanSnapshot[];
  onNavigate: (tab: ActiveTab, options?: { insightsSection?: "radar" | "roadmap" }) => void;
}

const EXPERIENCE_LEVELS = [
  "",
  "Junior (0–2 yrs)",
  "Mid-Level (2–5 yrs)",
  "Senior (5–8 yrs)",
  "Staff / Principal (8+ yrs)",
];

const TARGET_COMPANIES = ["Stripe", "Vercel", "Google", "Apple", "OpenAI", "Linear", "Netflix"];

export default function ExploreWorkspace({
  hasScannedResume,
  hasGeneratedRoadmap,
  analysisResult,
  missingSkills,
  skills,
  roadmap,
  completedMilestones,
  targetRole,
  onChangeTargetRole,
  targetCompany,
  onChangeTargetCompany,
  experienceLevel,
  onChangeExperienceLevel,
  recentTargets = [],
  onSaveCareerTarget,
  threads,
  careerActivities,
  scanHistory,
  onNavigate,
}: ExploreWorkspaceProps) {
  const [isEditingTarget, setIsEditingTarget] = useState(false);
  const [draftRole, setDraftRole] = useState(targetRole);
  const [draftCompany, setDraftCompany] = useState(targetCompany);
  const [draftLevel, setDraftLevel] = useState(experienceLevel);
  const spotlight = useCursorSpotlight();

  const hasActiveTarget = Boolean(targetRole.trim() && targetCompany.trim());

  const companyOptions =
    TARGET_COMPANIES.includes(draftCompany) || !draftCompany
      ? TARGET_COMPANIES
      : [draftCompany, ...TARGET_COMPANIES];

  // Real milestone counts derived from active roadmap state
  const totalMilestones = roadmap.reduce((acc, step) => acc + step.milestones.length, 0);
  const completedCount = roadmap.reduce((acc, step) => {
    const stepDone = step.milestones.filter((m) => !!completedMilestones[`${step.id}-${m}`]).length;
    return acc + stepDone;
  }, 0);
  const roadmapCompletionPct =
    totalMilestones > 0 ? Math.round((completedCount / totalMilestones) * 100) : 0;

  const activeRoadmapStep =
    roadmap.find((step) => step.status === "active") ||
    roadmap.find((step) => step.status !== "completed") ||
    null;

  const nextUncheckedMilestone = activeRoadmapStep?.milestones.find(
    (m) => !completedMilestones[`${activeRoadmapStep.id}-${m}`]
  );

  // Real Career Readiness composite is ONLY computed once the user has executed a real ATS scan
  const careerReadinessScore =
    hasScannedResume && analysisResult
      ? Math.round(analysisResult.matchScore * 0.75 + roadmapCompletionPct * 0.25)
      : null;

  const highPriorityGapsCount = missingSkills.filter((s) => s.priority === "High").length;

  // Compute deterministic "Next Best Action" strictly from real workspace state
  const getNextBestAction = (): {
    title: string;
    description: string;
    ctaLabel: string;
    targetTab: ActiveTab;
    insightsSection?: "radar" | "roadmap";
  } => {
    if (!hasActiveTarget && (!hasScannedResume || !analysisResult)) {
      return {
        title: "Establish your career target",
        description:
          "Explicitly select and save your target role and company first so ATS scans, skill gap diagnostics, and your career roadmap evaluate against the right benchmark.",
        ctaLabel: "Open Resume Analyzer",
        targetTab: ActiveTab.RESUME,
      };
    }

    if (!hasScannedResume || !analysisResult) {
      return {
        title: "Run your baseline ATS resume scan",
        description: `Benchmark your resume against ${targetRole.trim() || "your target role"} at ${
          targetCompany.trim() || "your target company"
        } to compute real match metrics, missing keywords, and skill priorities.`,
        ctaLabel: "Open Resume Analyzer",
        targetTab: ActiveTab.RESUME,
      };
    }

    if (missingSkills.length > 0) {
      const topGap = missingSkills.find((s) => s.priority === "High") || missingSkills[0];
      return {
        title: `Address priority gap: ${topGap.name}`,
        description: analysisResult.feedback,
        ctaLabel: "Strategize in Copilot",
        targetTab: ActiveTab.COPILOT,
      };
    }

    if (activeRoadmapStep && nextUncheckedMilestone) {
      return {
        title: `Advance ${activeRoadmapStep.title}`,
        description: `Next milestone: ${nextUncheckedMilestone}`,
        ctaLabel: "Open Career Roadmap",
        targetTab: ActiveTab.INSIGHTS,
        insightsSection: "roadmap",
      };
    }

    return {
      title: "Generate your next transition roadmap",
      description:
        "All milestones in the active roadmap are complete. Compile a new progression plan for your next role target.",
      ctaLabel: "Compile New Roadmap",
      targetTab: ActiveTab.INSIGHTS,
      insightsSection: "roadmap",
    };
  };

  const recommendation = getNextBestAction();

  const modules = [
    {
      title: "Resume Intelligence",
      description:
        "Evaluate ATS compatibility, surface missing keywords, and generate X-Y-Z bullet rewrites.",
      status:
        hasScannedResume && analysisResult
          ? `Match ${analysisResult.matchScore}% · Strength ${analysisResult.strengthScore}%`
          : "Baseline pending",
      icon: FileText,
      iconClass:
        "text-secondary bg-emerald-500/14 border-emerald-400/25 group-hover:border-emerald-300/50 group-hover:bg-emerald-500/22",
      onClick: () => onNavigate(ActiveTab.RESUME),
    },
    {
      title: "Skill Intelligence",
      description:
        "Inspect capability coverage against current market expectations on the interactive radar.",
      status: hasScannedResume
        ? `${missingSkills.length} focus skills identified`
        : skills.length > 0
        ? `${skills.length} skill axes mapped`
        : "No verified skill evidence yet",
      icon: Radar,
      iconClass:
        "text-indigo-300 bg-indigo-500/14 border-indigo-400/25 group-hover:border-indigo-300/50 group-hover:bg-indigo-500/22",
      onClick: () => onNavigate(ActiveTab.INSIGHTS, { insightsSection: "radar" }),
    },
    {
      title: "Career Roadmap",
      description:
        "Follow sequential transition milestones compiled from your resume and target role.",
      status:
        totalMilestones > 0
          ? `${completedCount} of ${totalMilestones} milestones complete`
          : "No roadmap generated yet",
      icon: Route,
      iconClass:
        "text-secondary bg-emerald-500/14 border-emerald-400/25 group-hover:border-emerald-300/50 group-hover:bg-emerald-500/22",
      onClick: () => onNavigate(ActiveTab.INSIGHTS, { insightsSection: "roadmap" }),
    },
    {
      title: "AI Career Copilot",
      description:
        "Consult Aura AI with your active resume and skill gap context for tailored strategy.",
      status:
        threads.reduce((acc, t) => acc + t.messages.length, 0) > 0
          ? `${threads.length} ${threads.length === 1 ? "thread" : "threads"} in workspace`
          : "Ready · Grounded in live context",
      icon: Sparkles,
      iconClass:
        "text-indigo-300 bg-indigo-500/14 border-indigo-400/25 group-hover:border-indigo-300/50 group-hover:bg-indigo-500/22",
      onClick: () => onNavigate(ActiveTab.COPILOT),
    },
  ];

  const getActivityIcon = (type: CareerActivityEvent["type"]): LucideIcon => {
    switch (type) {
      case "resume_analyzed":
      case "ats_scan_completed":
        return FileText;
      case "roadmap_generated":
        return Route;
      case "milestone_completed":
        return CheckCircle2;
      case "copilot_session":
      case "interview_practice":
        return Sparkles;
      case "skill_improvement":
      case "learning_activity":
        return Radar;
      case "project_progress":
        return TrendingUp;
      default:
        return Activity;
    }
  };

  const openTargetEditor = () => {
    setDraftRole(targetRole);
    setDraftCompany(targetCompany);
    setDraftLevel(experienceLevel);
    setIsEditingTarget(true);
  };

  const canSaveDraftTarget = Boolean(draftRole.trim() && draftCompany.trim());

  const handleConfirmSaveTarget = () => {
    const cleanRole = draftRole.trim();
    const cleanCompany = draftCompany.trim();
    const cleanLevel = draftLevel.trim();
    if (!cleanRole || !cleanCompany) return;

    if (onSaveCareerTarget) {
      onSaveCareerTarget({
        targetRole: cleanRole,
        targetCompany: cleanCompany,
        experienceLevel: cleanLevel,
      });
    } else {
      onChangeTargetRole(cleanRole);
      onChangeTargetCompany(cleanCompany);
      onChangeExperienceLevel(cleanLevel);
    }
    setIsEditingTarget(false);
  };

  const handleTargetInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && canSaveDraftTarget) {
      e.preventDefault();
      handleConfirmSaveTarget();
    }
  };

  return (
    <div className="flex flex-col gap-6 sm:gap-7" id="explore-workspace">
      {/* Workspace Hero Panel */}
      <section
        {...spotlight}
        className="glass-panel-hero glass-spotlight rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
      >
        <div className="max-w-2xl relative z-10">
          <div className="flex items-center gap-2 font-mono-sm text-[11px] uppercase tracking-widest text-secondary mb-2.5">
            <Compass className="w-3.5 h-3.5" />
            <span>Career Intelligence Home</span>
          </div>
          <h2 className="font-headline-xl text-2xl sm:text-3xl font-bold text-on-surface tracking-tight text-balance leading-[1.2]">
            Career Readiness &amp; Trajectory
          </h2>
          <p className="text-sm text-on-surface-variant mt-2.5 leading-relaxed max-w-xl">
            {hasActiveTarget ? (
              <>
                Evaluate ATS compatibility, track live skill gaps, and align your roadmap with{" "}
                <span className="text-on-surface font-medium">{targetRole.trim()}</span> at{" "}
                <span className="text-on-surface font-medium">{targetCompany.trim()}</span>.
              </>
            ) : (
              "Select and save your target role and company below to ground ATS scans, skill gap intelligence, and your career roadmap."
            )}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-4 pt-3.5 border-t border-white/[0.08] text-xs text-on-surface-variant font-mono-sm tabular-nums">
            <span className={hasScannedResume && analysisResult ? "text-secondary font-medium" : ""}>
              {hasScannedResume && analysisResult
                ? `ATS Match ${analysisResult.matchScore}%`
                : "Baseline Scan Pending"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {totalMilestones > 0
                ? `${completedCount}/${totalMilestones} Milestones`
                : "Roadmap Pending"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {careerActivities.length === 0
                ? "No activity yet"
                : `${careerActivities.length} ${
                    careerActivities.length === 1 ? "Tracked Action" : "Tracked Actions"
                  }`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 flex-shrink-0 relative z-10">
          <button
            type="button"
            onClick={() => onNavigate(ActiveTab.RESUME)}
            className="magnetic-btn px-6 py-3 rounded-xl text-xs sm:text-sm font-semibold text-on-primary flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{hasScannedResume ? "Open ATS Analyzer" : "Run ATS Scan"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate(ActiveTab.COPILOT)}
            className="glass-control px-4 py-3 rounded-xl text-xs sm:text-sm font-semibold text-on-surface hover:text-secondary flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4 text-secondary" />
            <span>Open Copilot</span>
          </button>
        </div>
      </section>

      {/* Section 1: Unified Career Readiness Intelligence Panel */}
      <section aria-labelledby="readiness-heading">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3
            id="readiness-heading"
            className="font-headline-lg text-base sm:text-lg font-semibold text-on-surface"
          >
            Career Readiness
          </h3>
          <span className="font-mono-sm text-[11px] text-on-surface-variant">
            {hasScannedResume ? "Live session metrics" : "Awaiting baseline ATS scan"}
          </span>
        </div>

        <div className="glass-panel-primary rounded-2xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] overflow-hidden">
          {/* Cell 1: Resume Readiness */}
          <button
            type="button"
            onClick={() => onNavigate(ActiveTab.RESUME)}
            aria-label={
              hasScannedResume && analysisResult
                ? `Resume Readiness ${analysisResult.strengthScore}%. Open Resume Analyzer`
                : "Resume Readiness not analyzed yet. Open Resume Analyzer"
            }
            className="glass-cell-interactive p-5 sm:p-6 flex flex-col justify-between gap-4 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-secondary/75"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="font-mono-sm text-[11px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-secondary/80" />
                <span>Resume Readiness</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant/70 group-hover:text-secondary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
            </div>

            {hasScannedResume && analysisResult ? (
              <div className="w-full">
                <div className="font-display-lg text-3xl sm:text-4xl font-bold text-secondary tracking-tight tabular-nums">
                  <AnimatedMetricValue value={analysisResult.strengthScore} suffix="%" />
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-1.5 mt-3 overflow-hidden">
                  <div
                    className="bg-secondary h-full rounded-full transition-all duration-500"
                    style={{ width: `${analysisResult.strengthScore}%` }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant mt-2.5 tabular-nums">
                  ATS match {analysisResult.matchScore}% · {analysisResult.atsKeywords.length} keywords flagged
                </p>
              </div>
            ) : (
              <div className="w-full">
                <div className="font-display-lg text-2xl font-semibold text-on-surface/85 tracking-tight">
                  Not analyzed yet
                </div>
                <div className="w-full bg-white/[0.04] rounded-full h-1.5 mt-3 overflow-hidden" />
                <p className="text-xs text-on-surface-variant mt-2.5 leading-relaxed group-hover:text-on-surface transition-colors">
                  Run your first ATS scan to establish a resume baseline.
                </p>
              </div>
            )}
          </button>

          {/* Cell 2: Skill Readiness */}
          <button
            type="button"
            onClick={() => onNavigate(ActiveTab.INSIGHTS, { insightsSection: "radar" })}
            aria-label={
              hasScannedResume && analysisResult
                ? `Skill Readiness: ${missingSkills.length} gaps detected. Inspect Skill Intelligence`
                : "Skill Readiness awaiting scan. Open Skill Intelligence"
            }
            className="glass-cell-interactive p-5 sm:p-6 flex flex-col justify-between gap-4 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-secondary/75"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="font-mono-sm text-[11px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <Radar className="w-3.5 h-3.5 text-indigo-400/85" />
                <span>Skill Readiness</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant/70 group-hover:text-secondary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
            </div>

            {hasScannedResume && analysisResult ? (
              <div className="w-full">
                <div className="font-display-lg text-3xl sm:text-4xl font-bold text-on-surface tracking-tight tabular-nums">
                  {missingSkills.length}{" "}
                  <span className="text-sm font-medium text-on-surface-variant">
                    {missingSkills.length === 1 ? "gap" : "gaps"}
                  </span>
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-1.5 mt-3 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      highPriorityGapsCount > 0 ? "bg-indigo-400" : "bg-secondary"
                    }`}
                    style={{
                      width: `${Math.max(18, 100 - highPriorityGapsCount * 22)}%`,
                    }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant mt-2.5 leading-relaxed">
                  {highPriorityGapsCount > 0
                    ? `${highPriorityGapsCount} high-priority focus area${highPriorityGapsCount > 1 ? "s" : ""}`
                    : "No high-priority gaps detected"}
                </p>
              </div>
            ) : (
              <div className="w-full">
                <div className="font-display-lg text-2xl font-semibold text-on-surface/85 tracking-tight">
                  Awaiting scan
                </div>
                <div className="w-full bg-white/[0.04] rounded-full h-1.5 mt-3 overflow-hidden" />
                <p className="text-xs text-on-surface-variant mt-2.5 leading-relaxed group-hover:text-on-surface transition-colors">
                  Skill gap priorities unlock once resume evidence is evaluated.
                </p>
              </div>
            )}
          </button>

          {/* Cell 3: Career Readiness */}
          <button
            type="button"
            onClick={() => onNavigate(hasScannedResume ? ActiveTab.INSIGHTS : ActiveTab.RESUME)}
            aria-label={
              careerReadinessScore !== null
                ? `Career Readiness ${careerReadinessScore}%. View Insights`
                : "Career Readiness not analyzed yet. Open Resume Analyzer"
            }
            className="glass-cell-interactive p-5 sm:p-6 flex flex-col justify-between gap-4 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-secondary/75"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="font-mono-sm text-[11px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-secondary/80" />
                <span>Career Readiness</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant/70 group-hover:text-secondary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
            </div>

            {careerReadinessScore !== null ? (
              <div className="w-full">
                <div className="font-display-lg text-3xl sm:text-4xl font-bold text-primary tracking-tight tabular-nums">
                  <AnimatedMetricValue value={careerReadinessScore} suffix="%" />
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-1.5 mt-3 overflow-hidden">
                  <div
                    className="bg-primary h-full rounded-full transition-all duration-500"
                    style={{ width: `${careerReadinessScore}%` }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant mt-2.5">
                  Composite of ATS alignment &amp; roadmap completion
                </p>
              </div>
            ) : (
              <div className="w-full">
                <div className="font-display-lg text-2xl font-semibold text-on-surface/85 tracking-tight">
                  Not analyzed yet
                </div>
                <div className="w-full bg-white/[0.04] rounded-full h-1.5 mt-3 overflow-hidden" />
                <p className="text-xs text-on-surface-variant mt-2.5 leading-relaxed group-hover:text-on-surface transition-colors">
                  Combines your ATS match score with completed roadmap milestones.
                </p>
              </div>
            )}
          </button>

          {/* Cell 4: Roadmap Progress */}
          <button
            type="button"
            onClick={() => onNavigate(ActiveTab.INSIGHTS, { insightsSection: "roadmap" })}
            aria-label={`Roadmap Progress: ${completedCount} of ${totalMilestones} milestones. Open Career Roadmap`}
            className="glass-cell-interactive p-5 sm:p-6 flex flex-col justify-between gap-4 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-secondary/75"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="font-mono-sm text-[11px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <Route className="w-3.5 h-3.5 text-indigo-400/85" />
                <span>Roadmap Progress</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-on-surface-variant/70 group-hover:text-secondary group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
            </div>

            {totalMilestones > 0 ? (
              <div className="w-full">
                <div className="font-display-lg text-3xl sm:text-4xl font-bold text-on-surface tracking-tight tabular-nums">
                  {completedCount}{" "}
                  <span className="text-base font-medium text-on-surface-variant">
                    / {totalMilestones}
                  </span>
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-1.5 mt-3 overflow-hidden">
                  <div
                    className="bg-indigo-400 h-full rounded-full transition-all duration-500"
                    style={{ width: `${roadmapCompletionPct}%` }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant mt-2.5 truncate tabular-nums group-hover:text-on-surface transition-colors">
                  {hasGeneratedRoadmap
                    ? `Custom plan · ${roadmapCompletionPct}% complete`
                    : `${roadmapCompletionPct}% complete`}
                </p>
              </div>
            ) : (
              <div className="w-full">
                <div className="font-display-lg text-2xl font-semibold text-on-surface/85 tracking-tight">
                  Not generated yet
                </div>
                <div className="w-full bg-white/[0.04] rounded-full h-1.5 mt-3 overflow-hidden" />
                <p className="text-xs text-on-surface-variant mt-2.5 leading-relaxed group-hover:text-on-surface transition-colors">
                  Generate a personalized roadmap in Insights to track phases.
                </p>
              </div>
            )}
          </button>
        </div>
      </section>

      {/* Section 2 & 3: Current Career Target + AI Recommendation */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Current Career Target */}
        <div
          className={`lg:col-span-5 glass-panel-primary rounded-2xl p-6 flex flex-col justify-between gap-5 transition-all duration-200 ${
            isEditingTarget
              ? "!border-emerald-400/35 shadow-[0_0_26px_-14px_rgba(16,185,129,0.3)]"
              : ""
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/14 border border-emerald-400/30 flex items-center justify-center text-secondary">
                  <Target className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="font-headline-lg text-base font-semibold text-on-surface">
                    Current Career Target
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    {isEditingTarget
                      ? "Enter and save your target"
                      : hasActiveTarget
                      ? "Active evaluation profile"
                      : "No career target selected"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-expanded={isEditingTarget}
                onClick={() => {
                  if (isEditingTarget) {
                    setIsEditingTarget(false);
                  } else {
                    openTargetEditor();
                  }
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-all ${
                  isEditingTarget
                    ? "glass-active border text-secondary hover:brightness-110"
                    : "glass-control text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <Pencil className="w-3 h-3" />
                <span>{isEditingTarget ? "Cancel" : hasActiveTarget ? "Edit" : "Set Target"}</span>
              </button>
            </div>

            {isEditingTarget ? (
              <div className="flex flex-col gap-3.5 animate-fade-blur">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="explore-target-role"
                    className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant"
                  >
                    Target Role
                  </label>
                  <input
                    id="explore-target-role"
                    type="text"
                    value={draftRole}
                    aria-invalid={!draftRole.trim()}
                    onChange={(e) => setDraftRole(e.target.value)}
                    onKeyDown={handleTargetInputKeyDown}
                    placeholder="e.g. Senior Frontend Engineer"
                    className="glass-input rounded-xl h-10 px-3.5 text-sm placeholder:text-outline"
                  />
                  {!draftRole.trim() && (
                    <span className="text-[11px] text-error">
                      Enter a target role to align ATS scans, roadmap, and Copilot.
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="explore-target-company"
                      className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant"
                    >
                      Target Company
                    </label>
                    <select
                      id="explore-target-company"
                      value={draftCompany}
                      aria-invalid={!draftCompany.trim()}
                      onChange={(e) => setDraftCompany(e.target.value)}
                      className="glass-input rounded-xl h-10 px-3.5 text-sm"
                    >
                      <option value="" className="bg-background">
                        Select company
                      </option>
                      {companyOptions.map((company) => (
                        <option key={company} value={company} className="bg-background">
                          {company}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="explore-experience-level"
                      className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant"
                    >
                      Experience Level
                    </label>
                    <select
                      id="explore-experience-level"
                      value={draftLevel}
                      onChange={(e) => setDraftLevel(e.target.value)}
                      className="glass-input rounded-xl h-10 px-3.5 text-sm"
                    >
                      {EXPERIENCE_LEVELS.map((lvl) => (
                        <option key={lvl || "unset"} value={lvl} className="bg-background">
                          {lvl || "Not set"}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsEditingTarget(false)}
                    className="glass-control px-3.5 py-2 rounded-xl text-xs font-medium text-on-surface-variant hover:text-on-surface cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmSaveTarget}
                    disabled={!canSaveDraftTarget}
                    className="magnetic-btn px-4 py-2 rounded-xl text-xs font-semibold text-on-primary flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Target</span>
                  </button>
                </div>
              </div>
            ) : hasActiveTarget ? (
              <button
                type="button"
                onClick={openTargetEditor}
                aria-label="Edit current career target"
                className="w-full text-left flex flex-col gap-3 group cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
              >
                {/* Prominent Target Role Block */}
                <div className="glass-card-interactive rounded-xl p-4 w-full">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
                      Target Role
                    </span>
                    <span className="text-[11px] text-on-surface-variant opacity-75 group-hover:opacity-100 group-hover:text-secondary transition-all">
                      Click to edit
                    </span>
                  </div>
                  <div className="font-headline-xl text-lg sm:text-xl font-bold text-on-surface tracking-tight group-hover:text-secondary transition-colors">
                    {targetRole.trim()}
                  </div>
                </div>

                {/* Secondary Company & Experience Rows */}
                <dl className="grid grid-cols-2 gap-3 w-full">
                  <div className="glass-card rounded-xl p-3.5">
                    <dt className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                      <Building2 className="w-3 h-3 text-indigo-400" />
                      <span>Company</span>
                    </dt>
                    <dd className="text-sm font-semibold text-on-surface mt-1.5 truncate">
                      {targetCompany.trim()}
                    </dd>
                  </div>

                  <div className="glass-card rounded-xl p-3.5">
                    <dt className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                      Experience
                    </dt>
                    <dd
                      className={`text-sm mt-1.5 truncate ${
                        experienceLevel ? "font-semibold text-on-surface" : "text-on-surface-variant"
                      }`}
                    >
                      {experienceLevel || "Not set"}
                    </dd>
                  </div>
                </dl>
              </button>
            ) : (
              <div className="glass-card rounded-xl p-5 flex flex-col gap-3.5">
                <div>
                  <div className="text-sm font-semibold text-on-surface">
                    No career target selected
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                    Choose your target role and company before running ATS analysis or compiling a career roadmap.
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={openTargetEditor}
                    className="magnetic-btn px-4 py-2 rounded-xl text-xs font-semibold text-on-primary inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Target className="w-3.5 h-3.5" />
                    <span>Set Career Target</span>
                  </button>
                </div>
              </div>
            )}

            {recentTargets.length > 0 && (
              <div className="mt-4 pt-3.5 border-t border-white/[0.08]">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-secondary" />
                    <span>Recent Targets</span>
                  </span>
                  <span className="text-[10px] text-on-surface-variant">
                    Click to select
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentTargets.map((item) => {
                    const isCurrent =
                      item.targetRole.toLowerCase() === targetRole.trim().toLowerCase() &&
                      item.targetCompany.toLowerCase() === targetCompany.trim().toLowerCase() &&
                      (item.experienceLevel ?? "").toLowerCase() ===
                        experienceLevel.trim().toLowerCase();
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (onSaveCareerTarget) {
                            onSaveCareerTarget(item);
                          } else {
                            onChangeTargetRole(item.targetRole);
                            onChangeTargetCompany(item.targetCompany);
                            onChangeExperienceLevel(item.experienceLevel ?? "");
                          }
                          setIsEditingTarget(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                          isCurrent
                            ? "glass-active text-secondary"
                            : "glass-control text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        <span className="truncate max-w-[200px]">
                          {item.targetRole} — {item.targetCompany}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
            <span className="text-xs text-on-surface-variant">
              Synced across Resume &amp; Copilot
            </span>
            <span className="font-mono-sm text-[11px] text-secondary">
              {isEditingTarget
                ? "Drafting target"
                : hasActiveTarget
                ? "Live profile"
                : "Target required"}
            </span>
          </div>
        </div>

        {/* AI Recommendation */}
        <div
          {...spotlight}
          className="lg:col-span-7 glass-panel-ai glass-spotlight rounded-2xl p-6 flex flex-col justify-between gap-5"
        >
          <div key={recommendation.title} className="relative z-10 animate-fade-blur">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-indigo-500/18 border border-indigo-400/35 flex items-center justify-center text-indigo-300 shadow-[0_0_18px_-4px_rgba(99,102,241,0.45)]">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <div className="font-mono-sm text-[10px] uppercase tracking-widest text-indigo-300">
                    Your next best action
                  </div>
                  <h3 className="font-headline-lg text-base font-semibold text-on-surface">
                    AI Recommendation
                  </h3>
                </div>
              </div>
              <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                {hasScannedResume ? "Live ATS signal" : "Scan required to unlock"}
              </span>
            </div>

            <div className="glass-card rounded-xl p-5 sm:p-6">
              <h4 className="font-headline-xl text-lg sm:text-xl font-semibold text-on-surface mb-2.5 text-balance">
                {recommendation.title}
              </h4>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                {recommendation.description}
              </p>

              {!hasScannedResume && (
                <div className="mt-4 pt-3.5 border-t border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-on-surface-variant">
                  <span className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
                    Unlocks
                  </span>
                  <span>Verified ATS match &amp; keyword gaps</span>
                  <span aria-hidden="true">·</span>
                  <span>Prioritized Copilot strategy</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08] relative z-10">
            <span className="text-xs text-on-surface-variant">
              {hasScannedResume
                ? "Derived from your latest ATS audit and roadmap progress"
                : "Updates dynamically once your first ATS scan completes"}
            </span>
            <button
              type="button"
              onClick={() =>
                onNavigate(recommendation.targetTab, {
                  insightsSection: recommendation.insightsSection,
                })
              }
              className="magnetic-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-on-primary flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{recommendation.ctaLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Section 4: Interactive Intelligence Modules */}
      <section aria-labelledby="modules-heading">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h3
            id="modules-heading"
            className="font-headline-lg text-base sm:text-lg font-semibold text-on-surface"
          >
            Intelligence Modules
          </h3>
          <span className="font-mono-sm text-[11px] text-on-surface-variant">
            4 core workspaces
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.title}
                type="button"
                onClick={mod.onClick}
                aria-label={`Open ${mod.title}: ${mod.status}`}
                {...spotlight}
                className="glass-card-interactive glass-spotlight rounded-2xl p-5 text-left flex flex-col justify-between gap-5 cursor-pointer group h-full"
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <span
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all duration-200 ${mod.iconClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </span>
                    <ArrowRight className="w-4 h-4 text-on-surface-variant group-hover:text-secondary group-hover:translate-x-1 transition-all duration-200" />
                  </div>
                  <h4 className="font-headline-lg text-base font-semibold text-on-surface group-hover:text-secondary transition-colors">
                    {mod.title}
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed">
                    {mod.description}
                  </p>
                </div>

                <div className="relative z-10 pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2 font-mono-sm text-[11px] text-on-surface-variant group-hover:text-on-surface transition-colors tabular-nums">
                  <span className="truncate">{mod.status}</span>
                  <span className="text-[10px] uppercase tracking-wider text-secondary opacity-70 group-hover:opacity-100 transition-opacity shrink-0">
                    Open
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Career Momentum Summary */}
      <section aria-labelledby="momentum-heading" className="glass-panel-primary rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-emerald-500/14 border border-emerald-400/25 flex items-center justify-center text-secondary">
              <TrendingUp className="w-4 h-4" />
            </span>
            <div>
              <h3
                id="momentum-heading"
                className="font-headline-lg text-base font-semibold text-on-surface"
              >
                Career Momentum
              </h3>
              <p className="text-xs text-on-surface-variant">
                Roadmap execution &amp; recent ATS evaluations
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(ActiveTab.INSIGHTS)}
            className="glass-control px-3 py-1.5 rounded-xl text-xs font-semibold text-secondary hover:text-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
          >
            <span>View activity</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Phase completion snapshot */}
          <div className="lg:col-span-7 glass-card rounded-xl p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono-sm text-[11px] uppercase tracking-wider text-on-surface-variant">
                Roadmap Phase Progress
              </span>
              <span className="font-mono-sm text-[11px] text-secondary font-semibold tabular-nums">
                {roadmap.length > 0 ? `${roadmapCompletionPct}% overall` : "Pending"}
              </span>
            </div>
            {roadmap.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                {roadmap.map((step, idx) => {
                  const total = step.milestones.length;
                  const done = step.milestones.filter(
                    (m) => !!completedMilestones[`${step.id}-${m}`]
                  ).length;
                  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                  return (
                    <div key={step.id} title={step.title} className="flex items-center gap-3">
                      <span className="font-mono-sm text-[11px] text-on-surface-variant w-16 flex-shrink-0 tabular-nums">
                        Phase {idx + 1}
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-white/[0.05] border border-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono-sm text-[11px] text-on-surface w-12 text-right tabular-nums">
                        {done}/{total}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="my-auto flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-on-surface">
                  No career roadmap generated yet
                </span>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Compile an evidence-backed transition roadmap in Insights to track sequential phases.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(ActiveTab.INSIGHTS, { insightsSection: "roadmap" })}
                  className="text-xs font-semibold text-secondary hover:underline self-start mt-1 inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 rounded"
                >
                  <span>Build roadmap</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* ATS Activity & Session Snapshot */}
          <div className="lg:col-span-5 glass-card rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono-sm text-[11px] uppercase tracking-wider text-on-surface-variant">
                ATS &amp; Session Activity
              </span>
              <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                {scanHistory.length} {scanHistory.length === 1 ? "ATS scan" : "ATS scans"}
              </span>
            </div>

            {scanHistory.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                {scanHistory.slice(-2).reverse().map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-center justify-between gap-3 text-xs border-b last:border-b-0 border-white/[0.07] pb-2 last:pb-0"
                  >
                    <span className="text-on-surface truncate font-medium">
                      {snap.targetRole} · {snap.targetCompany}
                    </span>
                    <span className="font-mono-sm text-secondary font-semibold tabular-nums flex-shrink-0">
                      {snap.matchScore}% match
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="my-auto flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-on-surface">
                  No ATS scan completed in this session
                </span>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  {careerActivities.length} career{" "}
                  {careerActivities.length === 1 ? "action" : "actions"} tracked in Insights.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(ActiveTab.RESUME)}
                  className="text-xs font-semibold text-secondary hover:underline self-start mt-1 inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 rounded"
                >
                  <span>Run ATS scan</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 5: Recent Activity */}
      <section aria-labelledby="activity-heading" className="glass-panel-primary rounded-2xl p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center text-secondary">
              <Activity className="w-4 h-4" />
            </span>
            <div>
              <h3
                id="activity-heading"
                className="font-headline-lg text-base font-semibold text-on-surface"
              >
                Recent Activity
              </h3>
              <p className="text-xs text-on-surface-variant">
                Latest career events across workspaces
              </p>
            </div>
          </div>
          <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
            {careerActivities.length} {careerActivities.length === 1 ? "event" : "events"}
          </span>
        </div>

        {careerActivities.length === 0 ? (
          <div className="glass-card rounded-xl px-5 py-8 text-center flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-400/25 flex items-center justify-center text-secondary">
              <Activity className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-on-surface">No career activity recorded yet</p>
            <p className="text-xs text-on-surface-variant max-w-md leading-relaxed">
              Your ATS resume scans, generated career roadmaps, completed milestones, and Copilot consultations will appear here as you work.
            </p>
            <button
              type="button"
              onClick={() => onNavigate(ActiveTab.RESUME)}
              className="magnetic-btn mt-1 px-4 py-2 rounded-xl text-xs font-semibold text-on-primary cursor-pointer whitespace-nowrap shrink-0"
            >
              Start with ATS Scan
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.07] border-t border-white/[0.07]">
            {careerActivities.slice(0, 8).map((item) => {
              const Icon = getActivityIcon(item.type);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    onNavigate(item.targetTab, { insightsSection: item.insightsSection })
                  }
                  className="w-full py-3.5 px-3 rounded-xl hover:bg-white/[0.045] active:scale-[0.995] transition-all duration-150 flex items-center justify-between gap-4 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.1] group-hover:border-emerald-400/35 group-hover:bg-emerald-500/12 flex items-center justify-center text-secondary flex-shrink-0 transition-colors">
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-on-surface group-hover:text-secondary transition-colors truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-on-surface-variant truncate mt-0.5">
                        {item.description} · {item.impact}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 flex-shrink-0">
                    <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                      {item.timestamp}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant opacity-55 group-hover:opacity-100 group-hover:text-secondary group-hover:translate-x-0.5 transition-all" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
