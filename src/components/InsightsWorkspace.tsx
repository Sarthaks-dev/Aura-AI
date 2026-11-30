import { useState, type KeyboardEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  GitBranch,
  Info,
  Loader2,
  Lock,
  Radar as RadarIcon,
  Route,
  Sparkles,
  Target,
  Unlock,
  X,
  Zap,
} from "lucide-react";
import RadarChart from "./RadarChart";
import CareerInsightsVisualizer from "./visualization/CareerInsightsVisualizer";
import {
  ActiveTab,
  CareerActivityEvent,
  ResumeAnalysisResult,
  RoadmapInsufficientEvidence,
  RoadmapMetadata,
  RoadmapStep,
  SkillGap,
} from "../types";
import { useCursorSpotlight } from "./ui/useCursorSpotlight";

const EXPERIENCE_LEVEL_OPTIONS = [
  "",
  "Junior (0–2 yrs)",
  "Mid-Level (2–5 yrs)",
  "Senior (5–8 yrs)",
  "Staff / Principal (8+ yrs)",
];

interface InsightsWorkspaceProps {
  skills: SkillGap[];
  missingSkills: { name: string; priority: "High" | "Med" | "Low" }[];
  roadmap: RoadmapStep[];
  roadmapMetadata: RoadmapMetadata | null;
  roadmapInsufficientEvidence: RoadmapInsufficientEvidence | null;
  completedMilestones: Record<string, boolean>;
  completedMilestoneHistory: string[];
  currentRoleInput: string;
  onChangeCurrentRoleInput: (value: string) => void;
  targetRoleInput: string;
  onChangeTargetRoleInput: (value: string) => void;
  targetCompany: string;
  experienceLevel: string;
  onChangeExperienceLevel: (value: string) => void;
  resumeText: string;
  isGeneratingRoadmap: boolean;
  unlockedMessage: string | null;
  roadmapError: string | null;
  hasScannedResume: boolean;
  hasGeneratedRoadmap?: boolean;
  analysisResult: ResumeAnalysisResult | null;
  careerActivities: CareerActivityEvent[];
  onDismissError: () => void;
  onToggleMilestone: (stepId: string, milestone: string) => void;
  onGenerateRoadmap: () => void;
  onNavigate?: (tab: ActiveTab, options?: { insightsSection?: "radar" | "roadmap" }) => void;
}

export default function InsightsWorkspace({
  skills,
  missingSkills,
  roadmap,
  roadmapMetadata,
  roadmapInsufficientEvidence,
  completedMilestones,
  completedMilestoneHistory,
  currentRoleInput,
  onChangeCurrentRoleInput,
  targetRoleInput,
  onChangeTargetRoleInput,
  targetCompany,
  experienceLevel,
  onChangeExperienceLevel,
  resumeText,
  isGeneratingRoadmap,
  unlockedMessage,
  roadmapError,
  hasScannedResume,
  hasGeneratedRoadmap = false,
  analysisResult,
  careerActivities,
  onDismissError,
  onToggleMilestone,
  onGenerateRoadmap,
  onNavigate,
}: InsightsWorkspaceProps) {
  const [expandedGapName, setExpandedGapName] = useState<string | null>(null);
  const [expandedCompetency, setExpandedCompetency] = useState<string | null>(null);
  const spotlight = useCursorSpotlight();

  const totalMilestones = roadmap.reduce((acc, step) => acc + step.milestones.length, 0);
  const completedMilestoneCount = roadmap.reduce(
    (acc, step) =>
      acc + step.milestones.filter((m) => !!completedMilestones[`${step.id}-${m}`]).length,
    0
  );
  const roadmapPct =
    totalMilestones > 0 ? Math.round((completedMilestoneCount / totalMilestones) * 100) : 0;

  const hasSubstantiveResume = resumeText.trim().length >= 80;
  const activeCheckedList = roadmap.flatMap((step) =>
    step.milestones.filter((m) => !!completedMilestones[`${step.id}-${m}`])
  );
  const totalTrackedCompletedCount = Array.from(
    new Set([...completedMilestoneHistory, ...activeCheckedList])
  ).length;

  const handleRoadmapKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !isGeneratingRoadmap) {
      e.preventDefault();
      onGenerateRoadmap();
    }
  };

  return (
    <div className="flex flex-col gap-6" id="insights-workspace">
      {/* 1. Career Overview + 2. Compact Career Activity + 3. Sideways 3D Daily Drill-Down */}
      <CareerInsightsVisualizer
        careerActivities={careerActivities}
        roadmap={roadmap}
        completedMilestones={completedMilestones}
        hasScannedResume={hasScannedResume}
        analysisResult={analysisResult}
        onNavigate={onNavigate}
      />

      {/* 4. Skill Intelligence & 5. Career Roadmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter">
        {/* 4. Skill Intelligence Column */}
        <div id="insights-radar-section" className="lg:col-span-5 flex flex-col gap-6 scroll-mt-24">
          <div className="glass-panel-primary rounded-2xl p-6 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/14 border border-emerald-400/28 flex items-center justify-center text-secondary shrink-0">
                  <RadarIcon className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="font-headline-lg text-base font-semibold text-on-surface">
                    Skill Intelligence
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Profile coverage vs market expectations
                  </p>
                </div>
              </div>
              <span className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary shrink-0 mt-1">
                {skills.length > 0
                  ? hasGeneratedRoadmap
                    ? "Roadmap + ATS Evidence"
                    : "ATS Scan Evidence"
                  : "Awaiting Evidence"}
              </span>
            </div>

            {skills.length > 0 ? (
              <>
                <RadarChart skills={skills} />

                <div className="glass-card rounded-xl p-3.5 text-xs text-on-surface-variant leading-relaxed">
                  <span>
                    Axes are derived directly from your verified{" "}
                    {hasGeneratedRoadmap
                      ? "roadmap competency assessment and ATS evaluation"
                      : "latest ATS evaluation and resume text"}
                    .
                  </span>
                </div>
              </>
            ) : (
              <div className="glass-card rounded-xl p-5 flex flex-col gap-3">
                <div className="text-sm font-semibold text-on-surface">
                  No verified skill evidence yet.
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Run an ATS resume scan or generate a personalized roadmap to populate verified skill intelligence.
                </p>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate(ActiveTab.RESUME)}
                    className="glass-control self-start px-3.5 py-2 rounded-xl text-xs font-semibold text-secondary hover:text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Analyze Resume</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Evidence & Gap Focus Card */}
          <div className="glass-panel-primary rounded-2xl p-6 flex-grow flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center text-secondary">
                  <Target className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="font-headline-lg text-base font-semibold text-on-surface">
                    {hasScannedResume ? "ATS-Identified Skill Gaps" : "Resume Skill Gaps"}
                  </h4>
                  <p className="text-[11px] text-on-surface-variant">
                    {hasScannedResume
                      ? "Derived from your latest ATS scan"
                      : "Pending ATS evaluation"}
                  </p>
                </div>
              </div>
              <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                {hasScannedResume
                  ? `${missingSkills.length} ${missingSkills.length === 1 ? "gap" : "gaps"}`
                  : "Awaiting scan"}
              </span>
            </div>

            {hasScannedResume ? (
              <div className="flex flex-col gap-3">
                {missingSkills.length > 0 ? (
                  missingSkills.map((sk) => {
                    const isExpanded = expandedGapName === sk.name;
                    const relatedKeywords = (analysisResult?.atsKeywords || []).filter(
                      (kw) =>
                        kw.toLowerCase().includes(sk.name.toLowerCase()) ||
                        sk.name.toLowerCase().includes(kw.toLowerCase())
                    );
                    return (
                      <div
                        key={sk.name}
                        className={`rounded-xl border transition-all duration-150 ${
                          isExpanded
                            ? "glass-active"
                            : "glass-card hover:border-white/[0.18]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedGapName((prev) => (prev === sk.name ? null : sk.name))
                          }
                          aria-expanded={isExpanded}
                          className="w-full p-4 text-left flex justify-between items-center gap-3 cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                        >
                          <div className="min-w-0">
                            <span className="text-sm text-on-surface font-semibold block truncate">
                              {sk.name}
                            </span>
                            <span className="text-xs text-on-surface-variant">
                              Flagged in latest ATS resume scan
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 flex-shrink-0">
                            <span
                              className={`font-mono-sm text-[11px] tracking-wider uppercase font-semibold ${
                                sk.priority === "High"
                                  ? "text-error"
                                  : sk.priority === "Med"
                                  ? "text-secondary"
                                  : "text-on-surface-variant"
                              }`}
                            >
                              {sk.priority} Priority
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-on-surface-variant" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant" />
                            )}
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="px-4 pb-4 pt-2 border-t border-white/[0.08] flex flex-col gap-3 text-xs animate-fade-blur">
                            <p className="text-on-surface-variant leading-relaxed">
                              {sk.priority === "High"
                                ? "High-priority gap affecting ATS keyword match and technical screening alignment."
                                : sk.priority === "Med"
                                ? "Medium-priority capability that strengthens role fit when demonstrated in project bullets."
                                : "Lower-priority supporting skill to reinforce once higher-priority gaps are addressed."}
                            </p>
                            {relatedKeywords.length > 0 && (
                              <div className="font-mono-sm text-[11px] text-secondary">
                                Matched ATS keywords: {relatedKeywords.join(" · ")}
                              </div>
                            )}
                            {onNavigate && (
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => onNavigate(ActiveTab.COPILOT)}
                                  className="glass-control px-3 py-1.5 rounded-lg text-xs font-semibold text-secondary hover:text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <span>Strategize in Copilot</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onNavigate(ActiveTab.RESUME)}
                                  className="glass-control px-3 py-1.5 rounded-lg text-xs font-medium text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <span>Update Resume</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="glass-card rounded-xl p-4 text-xs text-on-surface-variant leading-relaxed">
                    No missing skill gaps were flagged in your latest ATS resume evaluation.
                  </div>
                )}
              </div>
            ) : (
              <div className="glass-card rounded-xl p-5 flex flex-col justify-between gap-4 flex-grow">
                <div>
                  <div className="text-sm font-semibold text-on-surface">
                    Resume evidence not analyzed yet
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed">
                    Prioritized High, Medium, and Low skill gaps populate automatically once you run an ATS resume evaluation.
                  </p>
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate(ActiveTab.RESUME)}
                    className="glass-control self-start px-4 py-2 rounded-xl text-xs font-semibold text-secondary hover:text-on-surface flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Analyze Resume</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 5. Career Roadmap Column */}
        <div id="insights-roadmap-section" className="lg:col-span-7 flex flex-col gap-6 scroll-mt-24">
          {unlockedMessage && (
            <div className="glass-active p-4 rounded-xl text-secondary text-xs font-medium flex items-center gap-2.5 animate-fade-blur border">
              <Unlock className="w-4 h-4 shrink-0" />
              <span>{unlockedMessage}</span>
            </div>
          )}

          {roadmapError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-error/10 border border-error/35 backdrop-blur-md text-error text-xs flex items-start justify-between gap-3 animate-fade-blur"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold mb-0.5">Roadmap Generation Failed</div>
                  <p className="text-on-error-container leading-relaxed">{roadmapError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                className="glass-control text-error hover:text-on-error-container p-1.5 rounded-lg cursor-pointer flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error/70"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Generate Custom Roadmap Card */}
          <div
            {...spotlight}
            className={`glass-panel-ai glass-spotlight rounded-2xl p-6 transition-all duration-200 ${
              isGeneratingRoadmap ? "ai-processing-panel" : ""
            }`}
          >
            <div className="flex items-center gap-2.5 mb-2 relative z-10">
              <span className="w-9 h-9 rounded-xl bg-indigo-500/18 border border-indigo-400/35 flex items-center justify-center text-indigo-300">
                <Route className="w-4 h-4" />
              </span>
              <div>
                <h3 className="font-headline-lg text-base font-semibold text-on-surface">
                  Generate Personalized Roadmap
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Evidence-backed transition plan calibrated to your target role, level, and resume
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 my-4 relative z-10">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="insights-current-role"
                  className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider"
                >
                  Current Position
                </label>
                <input
                  id="insights-current-role"
                  type="text"
                  value={currentRoleInput}
                  disabled={isGeneratingRoadmap}
                  onChange={(e) => onChangeCurrentRoleInput(e.target.value)}
                  onKeyDown={handleRoadmapKeyDown}
                  placeholder="e.g. Full-Stack Web Developer"
                  className="glass-input rounded-xl h-10 px-3.5 text-xs sm:text-sm"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="insights-target-role"
                  className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider"
                >
                  Target Role
                </label>
                <input
                  id="insights-target-role"
                  type="text"
                  value={targetRoleInput}
                  disabled={isGeneratingRoadmap}
                  aria-invalid={!targetRoleInput.trim()}
                  onChange={(e) => onChangeTargetRoleInput(e.target.value)}
                  onKeyDown={handleRoadmapKeyDown}
                  placeholder="e.g. Senior React Architect"
                  className="glass-input rounded-xl h-10 px-3.5 text-xs sm:text-sm"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="insights-experience-level"
                  className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider"
                >
                  Target Level
                </label>
                <select
                  id="insights-experience-level"
                  value={experienceLevel}
                  disabled={isGeneratingRoadmap}
                  onChange={(e) => onChangeExperienceLevel(e.target.value)}
                  className="glass-input rounded-xl h-10 px-3 text-xs sm:text-sm"
                >
                  {EXPERIENCE_LEVEL_OPTIONS.map((lvl) => (
                    <option key={lvl || "unset"} value={lvl} className="bg-background">
                      {lvl || "Infer from target role"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Real Evidence Context Bar */}
            <div className="relative z-10 mb-4 px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-sm text-on-surface-variant tabular-nums">
              <span className={hasSubstantiveResume ? "text-secondary" : "text-error"}>
                {hasSubstantiveResume
                  ? `Resume text ready (${resumeText.trim().length} chars)`
                  : "Resume evidence missing"}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {hasScannedResume && analysisResult
                  ? `ATS Match ${analysisResult.matchScore}%`
                  : "ATS scan not run"}
              </span>
              {targetCompany.trim() && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Company context: {targetCompany.trim()}</span>
                </>
              )}
              {totalTrackedCompletedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-secondary">
                    {totalTrackedCompletedCount} completed{" "}
                    {totalTrackedCompletedCount === 1 ? "milestone" : "milestones"} carried forward
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onGenerateRoadmap}
              disabled={isGeneratingRoadmap}
              className="magnetic-btn-indigo relative z-10 w-full py-3 rounded-xl font-label-md text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {isGeneratingRoadmap ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing Gaps &amp; Compiling Roadmap...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-indigo-300" />
                  <span>
                    {hasGeneratedRoadmap
                      ? "Regenerate Gap-Driven Roadmap"
                      : "Generate AI Trajectory Roadmap"}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Career Roadmap Timeline */}
          <div className="glass-panel-primary rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/14 border border-emerald-400/28 flex items-center justify-center text-secondary">
                  <GitBranch className="w-4 h-4" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-headline-lg text-base font-semibold text-on-surface">
                      Career Roadmap
                    </h3>
                    {roadmap.length > 0 && (
                      <span className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
                        · {roadmapMetadata?.targetLevel || "Custom AI Plan"}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-on-surface-variant">
                    {roadmap.length > 0
                      ? "Check off milestones to track real progress and unlock subsequent phases"
                      : "Personalized from verified resume evidence, target level, and completed progress"}
                  </p>
                </div>
              </div>

              {roadmap.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="font-mono-sm text-xs text-on-surface-variant tabular-nums">
                    <strong className="text-secondary">{completedMilestoneCount}</strong>/
                    {totalMilestones} milestones ({roadmapPct}%)
                  </span>
                  <div className="w-24 h-2 rounded-full bg-white/[0.06] border border-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-all duration-500"
                      style={{ width: `${roadmapPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {roadmapInsufficientEvidence ? (
              /* Honest Insufficient-Evidence State */
              <div className="glass-card rounded-2xl p-6 flex flex-col gap-4 animate-fade-blur">
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-xl bg-amber-500/14 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                    <Info className="w-4 h-4" />
                  </span>
                  <div>
                    <h4 className="font-headline-lg text-base font-semibold text-on-surface">
                      {roadmapInsufficientEvidence.message}
                    </h4>
                    <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
                      Aura does not fabricate generic roadmaps when candidate evidence is missing. Add the missing details below and generate again:
                    </p>
                  </div>
                </div>

                {roadmapInsufficientEvidence.missingEvidence.length > 0 && (
                  <ul className="flex flex-col gap-2 pl-12 text-xs text-on-surface">
                    {roadmapInsufficientEvidence.missingEvidence.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="text-amber-300 mt-0.5">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {onNavigate && (
                  <div className="pl-12 pt-1 flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigate(ActiveTab.RESUME)}
                      className="magnetic-btn px-4 py-2 rounded-xl text-xs font-semibold text-on-primary inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Upload or Scan Resume</span>
                    </button>
                  </div>
                )}
              </div>
            ) : roadmap.length === 0 ? (
              /* Honest Empty / Not-Yet-Generated State */
              <div className="glass-card rounded-2xl p-6 flex flex-col gap-4">
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-xl bg-indigo-500/14 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
                    <Route className="w-4 h-4" />
                  </span>
                  <div>
                    <h4 className="font-headline-lg text-base font-semibold text-on-surface">
                      No personalized roadmap generated yet
                    </h4>
                    <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed max-w-xl">
                      {hasSubstantiveResume || hasScannedResume
                        ? "Your resume evidence is loaded. Confirm your Current Position, Target Role, and Target Level above, then click Generate AI Trajectory Roadmap to map demonstrated strengths vs real gaps."
                        : "Your roadmap needs more career evidence before it can be personalized. Add or upload your resume in the Resume workspace, then generate your roadmap."}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pl-12">
                  <button
                    type="button"
                    onClick={onGenerateRoadmap}
                    disabled={isGeneratingRoadmap}
                    className="magnetic-btn-indigo px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                    <span>Generate Roadmap</span>
                  </button>
                  {onNavigate && !hasScannedResume && (
                    <button
                      type="button"
                      onClick={() => onNavigate(ActiveTab.RESUME)}
                      className="glass-control px-4 py-2 rounded-xl text-xs font-semibold text-secondary hover:text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Run ATS Scan First</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {/* Readiness & Competency Assessment Summary */}
                {roadmapMetadata && (
                  <div className="glass-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-sm text-[10px] uppercase tracking-widest text-secondary">
                        Evidence &amp; Competency Assessment
                      </span>
                      <span className="font-mono-sm text-[11px] text-on-surface-variant">
                        {roadmapMetadata.targetRole}
                        {roadmapMetadata.targetCompany
                          ? ` · ${roadmapMetadata.targetCompany} context`
                          : ""}
                      </span>
                    </div>

                    {roadmapMetadata.overallReadiness && (
                      <p className="text-xs sm:text-[13px] text-on-surface leading-relaxed">
                        {roadmapMetadata.overallReadiness}
                      </p>
                    )}

                    {roadmapMetadata.completedWorkSummary && (
                      <div className="px-3 py-2 rounded-xl bg-emerald-500/[0.08] border border-emerald-400/20 text-xs text-secondary">
                        {roadmapMetadata.completedWorkSummary}
                      </div>
                    )}

                    {roadmapMetadata.competencyAreas.length > 0 && (
                      <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.08]">
                        <div className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant mb-0.5">
                          Competency Matrix (Click to inspect evidence &amp; outcome)
                        </div>
                        {roadmapMetadata.competencyAreas.map((area) => {
                          const isOpen = expandedCompetency === area.competency;
                          const statusLabel =
                            area.status === "demonstrated"
                              ? "Demonstrated"
                              : area.status === "partial"
                              ? "Partial"
                              : area.status === "not_required"
                              ? "Not Required"
                              : "Gap";
                          const statusClass =
                            area.status === "demonstrated"
                              ? "text-secondary"
                              : area.status === "partial"
                              ? "text-indigo-300"
                              : area.status === "not_required"
                              ? "text-on-surface-variant"
                              : "text-error";

                          return (
                            <div
                              key={area.competency}
                              className="rounded-xl border border-white/[0.08] bg-white/[0.02] overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCompetency((prev) =>
                                    prev === area.competency ? null : area.competency
                                  )
                                }
                                aria-expanded={isOpen}
                                className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.03]"
                              >
                                <div className="min-w-0">
                                  <span className="text-xs font-semibold text-on-surface block truncate">
                                    {area.competency}
                                  </span>
                                  <span className="font-mono-sm text-[10px] text-on-surface-variant">
                                    {area.relevance} · {area.priority} Priority
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`font-mono-sm text-[10px] uppercase tracking-wider font-semibold ${statusClass}`}
                                  >
                                    {statusLabel}
                                  </span>
                                  {isOpen ? (
                                    <ChevronUp className="w-3.5 h-3.5 text-on-surface-variant" />
                                  ) : (
                                    <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant" />
                                  )}
                                </div>
                              </button>

                              {isOpen && (
                                <dl className="px-3.5 pb-3 pt-2 border-t border-white/[0.07] flex flex-col gap-1.5 text-xs">
                                  <div>
                                    <dt className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                                      Current Evidence
                                    </dt>
                                    <dd className="text-on-surface mt-0.5">{area.currentEvidence}</dd>
                                  </div>
                                  <div>
                                    <dt className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                                      Gap vs Target Level
                                    </dt>
                                    <dd className="text-on-surface mt-0.5">{area.gap}</dd>
                                  </div>
                                  <div>
                                    <dt className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                                      Why It Matters
                                    </dt>
                                    <dd className="text-on-surface-variant mt-0.5">
                                      {area.whyItMatters}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                                      Recommended Action
                                    </dt>
                                    <dd className="text-secondary mt-0.5">{area.recommendedAction}</dd>
                                  </div>
                                  <div>
                                    <dt className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                                      Expected Outcome
                                    </dt>
                                    <dd className="text-on-surface mt-0.5">{area.expectedOutcome}</dd>
                                  </div>
                                  {area.dependencies && area.dependencies.length > 0 && (
                                    <div>
                                      <dt className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                                        Dependencies
                                      </dt>
                                      <dd className="text-on-surface-variant mt-0.5">
                                        {area.dependencies.join(" · ")}
                                      </dd>
                                    </div>
                                  )}
                                </dl>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Sequential Phases */}
                <div className="flex flex-col gap-4">
                  {roadmap.map((step, stepIndex) => {
                    const isActive = step.status === "active";
                    const isLocked = step.status === "locked";
                    const isCompleted = step.status === "completed";
                    const phaseDone = step.milestones.filter(
                      (m) => !!completedMilestones[`${step.id}-${m}`]
                    ).length;
                    const phaseTotal = step.milestones.length;
                    const phasePct =
                      phaseTotal > 0 ? Math.round((phaseDone / phaseTotal) * 100) : 0;

                    return (
                      <div
                        key={step.id}
                        className={`rounded-2xl p-5 border transition-all duration-200 ${
                          isCompleted
                            ? "glass-card !border-emerald-400/30 bg-emerald-500/[0.04]"
                            : isActive
                            ? "glass-card !border-white/[0.15]"
                            : "bg-white/[0.02] border-white/[0.06] opacity-75"
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
                          <div className="flex items-start gap-3">
                            <span
                              className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                                isCompleted
                                  ? "bg-emerald-500/20 border-emerald-400/45 text-secondary"
                                  : isActive
                                  ? "bg-emerald-500/14 border-emerald-400/35 text-primary"
                                  : "bg-white/[0.04] border-white/[0.1] text-on-surface-variant"
                              }`}
                            >
                              {isCompleted ? (
                                <Check className="w-4 h-4" />
                              ) : isLocked ? (
                                <Lock className="w-3.5 h-3.5" />
                              ) : (
                                <Zap className="w-4 h-4" />
                              )}
                            </span>

                            <div>
                              <div className="flex flex-wrap items-center gap-2 font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                                <span>Phase 0{stepIndex + 1}</span>
                                <span aria-hidden="true">·</span>
                                <span>{step.role}</span>
                                {step.priority && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{step.priority} Priority</span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    isCompleted
                                      ? "text-secondary font-semibold"
                                      : isActive
                                      ? "text-indigo-300 font-semibold"
                                      : "text-on-surface-variant"
                                  }
                                >
                                  {isCompleted ? "Completed" : isLocked ? "Locked" : "Active"}
                                </span>
                              </div>
                              <h4 className="font-headline-lg text-base font-semibold text-on-surface mt-1">
                                {step.title}
                              </h4>
                            </div>
                          </div>

                          <div className="flex sm:flex-col sm:items-end items-center justify-between gap-1.5 flex-shrink-0">
                            <span className="font-mono-sm text-[11px] text-secondary tabular-nums">
                              {step.duration}
                            </span>
                            <span className="font-mono-sm text-[10px] text-on-surface-variant tabular-nums">
                              {phaseDone}/{phaseTotal} complete
                            </span>
                          </div>
                        </div>

                        <p className="text-xs sm:text-[13px] text-on-surface-variant mb-3 leading-relaxed">
                          {step.description}
                        </p>

                        {(step.competency || step.currentEvidence || step.gap || step.expectedOutcome) && (
                          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4 p-3 rounded-xl bg-white/[0.025] border border-white/[0.06] text-[11px]">
                            {step.competency && (
                              <div>
                                <dt className="font-mono-sm text-[9px] uppercase tracking-wider text-on-surface-variant">
                                  Focus Competency
                                </dt>
                                <dd className="text-on-surface font-medium mt-0.5">
                                  {step.competency}
                                </dd>
                              </div>
                            )}
                            {step.currentEvidence && (
                              <div>
                                <dt className="font-mono-sm text-[9px] uppercase tracking-wider text-on-surface-variant">
                                  Current Evidence
                                </dt>
                                <dd className="text-on-surface-variant mt-0.5">
                                  {step.currentEvidence}
                                </dd>
                              </div>
                            )}
                            {step.gap && (
                              <div>
                                <dt className="font-mono-sm text-[9px] uppercase tracking-wider text-on-surface-variant">
                                  Addressed Gap
                                </dt>
                                <dd className="text-on-surface mt-0.5">{step.gap}</dd>
                              </div>
                            )}
                            {step.expectedOutcome && (
                              <div>
                                <dt className="font-mono-sm text-[9px] uppercase tracking-wider text-on-surface-variant">
                                  Expected Evidence / Outcome
                                </dt>
                                <dd className="text-secondary mt-0.5">{step.expectedOutcome}</dd>
                              </div>
                            )}
                            {step.dependencies && step.dependencies.length > 0 && (
                              <div className="sm:col-span-2">
                                <dt className="font-mono-sm text-[9px] uppercase tracking-wider text-on-surface-variant">
                                  Dependencies
                                </dt>
                                <dd className="text-on-surface-variant mt-0.5">
                                  {step.dependencies.join(" · ")}
                                </dd>
                              </div>
                            )}
                          </dl>
                        )}

                        {isLocked ? (
                          <div className="pt-3 border-t border-white/[0.06] flex items-center gap-2 text-xs text-on-surface-variant">
                            <Lock className="w-3.5 h-3.5 shrink-0 opacity-80" />
                            <span>
                              Complete Phase 0{stepIndex} milestones to unlock this stage.
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-2 pt-3 border-t border-white/[0.07]">
                            <div className="flex items-center justify-between gap-3 mb-1">
                              <span className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider">
                                {isCompleted
                                  ? "Completed milestones"
                                  : "Milestones to unlock next stage"}
                              </span>
                              <div className="w-20 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-secondary transition-all duration-400"
                                  style={{ width: `${phasePct}%` }}
                                />
                              </div>
                            </div>
                            {step.milestones.map((m) => {
                              const isCheck = !!completedMilestones[`${step.id}-${m}`];
                              return (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => onToggleMilestone(step.id, m)}
                                  aria-pressed={isCheck}
                                  className={`w-full text-left flex items-start gap-3 px-3.5 py-2.5 rounded-xl border transition-all duration-150 cursor-pointer select-none group active:scale-[0.992] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                                    isCheck
                                      ? "bg-emerald-500/[0.08] border-emerald-400/25 hover:border-emerald-400/40"
                                      : "bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.07] hover:border-emerald-400/35 hover:-translate-y-[1px]"
                                  }`}
                                >
                                  <span
                                    className={`w-4 h-4 rounded border flex items-center justify-center mt-0.5 flex-shrink-0 transition-colors ${
                                      isCheck
                                        ? "bg-secondary border-secondary text-on-primary shadow-[0_0_8px_rgba(52,211,153,0.45)]"
                                        : "border-white/30 group-hover:border-secondary"
                                    }`}
                                  >
                                    {isCheck && <Check className="w-3 h-3 stroke-[3]" />}
                                  </span>
                                  <span
                                    className={`text-xs leading-relaxed ${
                                      isCheck
                                        ? "text-on-surface/80 line-through decoration-emerald-400/50"
                                        : "text-on-surface group-hover:text-secondary transition-colors"
                                    }`}
                                  >
                                    {m}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
