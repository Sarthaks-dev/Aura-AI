import {
  AlertCircle,
  ArrowRight,
  Check,
  GitBranch,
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
  RoadmapStep,
  SkillGap,
} from "../types";
import { useCursorSpotlight } from "./ui/useCursorSpotlight";

interface InsightsWorkspaceProps {
  skills: SkillGap[];
  missingSkills: { name: string; priority: "High" | "Med" | "Low" }[];
  roadmap: RoadmapStep[];
  completedMilestones: Record<string, boolean>;
  currentRoleInput: string;
  onChangeCurrentRoleInput: (value: string) => void;
  targetRoleInput: string;
  onChangeTargetRoleInput: (value: string) => void;
  isGeneratingRoadmap: boolean;
  unlockedMessage: string | null;
  roadmapError: string | null;
  hasScannedResume: boolean;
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
  completedMilestones,
  currentRoleInput,
  onChangeCurrentRoleInput,
  targetRoleInput,
  onChangeTargetRoleInput,
  isGeneratingRoadmap,
  unlockedMessage,
  roadmapError,
  hasScannedResume,
  analysisResult,
  careerActivities,
  onDismissError,
  onToggleMilestone,
  onGenerateRoadmap,
  onNavigate,
}: InsightsWorkspaceProps) {
  const spotlight = useCursorSpotlight();

  const totalMilestones = roadmap.reduce((acc, step) => acc + step.milestones.length, 0);
  const completedMilestoneCount = roadmap.reduce(
    (acc, step) =>
      acc + step.milestones.filter((m) => !!completedMilestones[`${step.id}-${m}`]).length,
    0
  );
  const roadmapPct =
    totalMilestones > 0 ? Math.round((completedMilestoneCount / totalMilestones) * 100) : 0;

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
                {hasScannedResume ? "ATS Evidence" : "Starter Baseline"}
              </span>
            </div>

            <RadarChart skills={skills} />

            <div className="glass-card rounded-xl p-3.5 text-xs text-on-surface-variant leading-relaxed">
              {hasScannedResume
                ? "Comparing starter role expectations against skill gaps surfaced by your live ATS resume scan."
                : "Displaying starter capability benchmarks for your target role. Run an ATS scan in Resume to add resume-backed evidence."}
            </div>
          </div>

          {/* Evidence & Gap Focus Card */}
          <div className="glass-panel-primary rounded-2xl p-6 flex-grow flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center text-secondary">
                  <Target className="w-4 h-4" />
                </span>
                <h4 className="font-headline-lg text-base font-semibold text-on-surface">
                  {hasScannedResume ? "ATS-Identified Skill Gaps" : "Role Gap Focus"}
                </h4>
              </div>
              <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                {completedMilestoneCount} milestones done
              </span>
            </div>

            {hasScannedResume ? (
              <div className="flex flex-col gap-3">
                {missingSkills.length > 0 ? (
                  missingSkills.map((sk) => (
                    <div
                      key={sk.name}
                      className="glass-card p-4 rounded-xl flex justify-between items-center gap-3"
                    >
                      <div className="min-w-0">
                        <span className="text-sm text-on-surface font-semibold block truncate">
                          {sk.name}
                        </span>
                        <span className="text-xs text-on-surface-variant">
                          Flagged in latest ATS resume scan
                        </span>
                      </div>
                      <span
                        className={`font-mono-sm text-[11px] tracking-wider uppercase font-semibold flex-shrink-0 ${
                          sk.priority === "High"
                            ? "text-error"
                            : sk.priority === "Med"
                            ? "text-secondary"
                            : "text-on-surface-variant"
                        }`}
                      >
                        {sk.priority} Priority
                      </span>
                    </div>
                  ))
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
                    className="glass-control self-start px-4 py-2 rounded-xl text-xs font-semibold text-secondary hover:text-on-surface flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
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
                  Generate Custom Roadmap
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Compile sequenced AI transition milestones between roles
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4 relative z-10">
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
                  onChange={(e) => onChangeCurrentRoleInput(e.target.value)}
                  placeholder="e.g. React Developer"
                  className="glass-input rounded-xl px-3.5 py-2.5 text-xs sm:text-sm"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="insights-target-role"
                  className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider"
                >
                  Target Objective
                </label>
                <input
                  id="insights-target-role"
                  type="text"
                  value={targetRoleInput}
                  onChange={(e) => onChangeTargetRoleInput(e.target.value)}
                  placeholder="e.g. Staff Graphics Engineer"
                  className="glass-input rounded-xl px-3.5 py-2.5 text-xs sm:text-sm"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onGenerateRoadmap}
              disabled={
                isGeneratingRoadmap || !currentRoleInput.trim() || !targetRoleInput.trim()
              }
              className="glass-control relative z-10 w-full py-3 rounded-xl border-indigo-400/40 hover:border-indigo-300/65 bg-indigo-500/15 hover:bg-indigo-500/22 text-indigo-200 font-label-md text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
            >
              {isGeneratingRoadmap ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Trajectory Roadmap...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-indigo-300" />
                  <span>Generate AI Trajectory Roadmap</span>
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
                  <h3 className="font-headline-lg text-base font-semibold text-on-surface">
                    Career Roadmap
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Check off milestones to unlock sequential phases
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-mono-sm text-xs text-on-surface-variant tabular-nums">
                  <strong className="text-secondary">{completedMilestoneCount}</strong>/{totalMilestones}{" "}
                  milestones ({roadmapPct}%)
                </span>
                <div className="w-24 h-2 rounded-full bg-white/[0.06] border border-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-all duration-500"
                    style={{ width: `${roadmapPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {roadmap.map((step, stepIndex) => {
                const isActive = step.status === "active";
                const isLocked = step.status === "locked";
                const isCompleted = step.status === "completed";

                return (
                  <div
                    key={step.id}
                    className={`rounded-2xl p-5 border transition-all duration-200 ${
                      isCompleted
                        ? "glass-card border-emerald-400/30"
                        : isActive
                        ? "glass-card border-white/[0.14]"
                        : "bg-white/[0.02] border-white/[0.06] opacity-60"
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

                      <span className="font-mono-sm text-[11px] text-secondary flex-shrink-0 tabular-nums">
                        {step.duration}
                      </span>
                    </div>

                    <p className="text-xs sm:text-[13px] text-on-surface-variant mb-4 leading-relaxed">
                      {step.description}
                    </p>

                    {!isLocked && (
                      <div className="flex flex-col gap-2 pt-3 border-t border-white/[0.07]">
                        <span className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider mb-0.5">
                          Milestones to unlock next stage
                        </span>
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
                                  ? "bg-emerald-500/[0.07] border-emerald-400/20"
                                  : "bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.07] hover:border-emerald-400/35 hover:-translate-y-[1px]"
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center mt-0.5 flex-shrink-0 transition-colors ${
                                  isCheck
                                    ? "bg-secondary border-secondary text-on-primary"
                                    : "border-white/30 group-hover:border-secondary"
                                }`}
                              >
                                {isCheck && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                              <span
                                className={`text-xs leading-relaxed ${
                                  isCheck
                                    ? "text-on-surface-variant line-through"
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
        </div>
      </div>
    </div>
  );
}
