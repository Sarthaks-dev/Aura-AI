import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Activity,
  ArrowRight,
  CalendarX2,
  Eye,
  Layers,
  Minus,
  Plus,
  Radar,
  RotateCcw,
  Route,
  Sparkles,
  X,
} from "lucide-react";
import {
  ActiveTab,
  CareerActivityEvent,
  ResumeAnalysisResult,
  RoadmapStep,
} from "../../types";
import { buildContributionField } from "./CareerAnalyticsTypes";
import CareerActivityGrid, { formatReadableDateKey } from "./CareerActivityGrid";
import CareerTrajectoryCanvas, { ZoomCommand } from "./CareerTrajectoryCanvas";
import AnimatedMetricValue from "../ui/AnimatedMetricValue";
import { useCursorSpotlight } from "../ui/useCursorSpotlight";

interface CareerInsightsVisualizerProps {
  careerActivities: CareerActivityEvent[];
  roadmap: RoadmapStep[];
  completedMilestones: Record<string, boolean>;
  hasScannedResume: boolean;
  analysisResult: ResumeAnalysisResult | null;
  onNavigate?: (tab: ActiveTab, options?: { insightsSection?: "radar" | "roadmap" }) => void;
}

type PanelPhase = "closed" | "entering" | "open" | "closing";

export default function CareerInsightsVisualizer({
  careerActivities,
  roadmap,
  completedMilestones,
  hasScannedResume,
  analysisResult,
  onNavigate,
}: CareerInsightsVisualizerProps) {
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [renderedDateKey, setRenderedDateKey] = useState<string | null>(null);
  const [panelPhase, setPanelPhase] = useState<PanelPhase>("closed");

  const [webGLSupported, setWebGLSupported] = useState(true);
  const [resetViewNonce, setResetViewNonce] = useState(0);
  const [zoomCommand, setZoomCommand] = useState<ZoomCommand | null>(null);

  // Strictly isolated development-only preview state
  const [devPreviewEnabled, setDevPreviewEnabled] = useState(false);
  const [previewEvents, setPreviewEvents] = useState<CareerActivityEvent[]>([]);

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const spotlight = useCursorSpotlight();

  const clearTimers = () => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Load dev-only preview fixtures dynamically only in development when toggled on
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (!devPreviewEnabled) {
      setPreviewEvents([]);
      return;
    }
    let cancelled = false;
    import("../../data/devPreviewCareerActivities").then((mod) => {
      if (!cancelled) {
        setPreviewEvents(mod.DEV_PREVIEW_CAREER_ACTIVITIES);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [devPreviewEnabled]);

  const isDevPreviewActive = import.meta.env.DEV && devPreviewEnabled;

  // Real active days strictly from genuine careerActivities (never preview fixtures)
  const realEventsByDate = useMemo(() => {
    const map = new Map<string, CareerActivityEvent[]>();
    careerActivities.forEach((ev) => {
      const list = map.get(ev.dateKey) || [];
      list.push(ev);
      map.set(ev.dateKey, list);
    });
    return map;
  }, [careerActivities]);

  // Calendar + 3D aggregate contribution source (dev preview strictly isolated)
  const calendarActivities = isDevPreviewActive ? previewEvents : careerActivities;

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CareerActivityEvent[]>();
    calendarActivities.forEach((ev) => {
      const list = map.get(ev.dateKey) || [];
      list.push(ev);
      map.set(ev.dateKey, list);
    });
    return map;
  }, [calendarActivities]);

  const recentActiveDays = useMemo(() => {
    return Array.from(eventsByDate.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 4)
      .map(([dateKey, events]) => ({
        dateKey,
        label: formatReadableDateKey(dateKey),
        count: events.length,
      }));
  }, [eventsByDate]);

  // Aggregate 12-week x 7-day spatial contribution dataset
  const contributionField = useMemo(
    () => buildContributionField(calendarActivities, renderedDateKey),
    [calendarActivities, renderedDateKey]
  );

  const selectedDay = contributionField.selectedDay;
  const selectedDayCount = selectedDay?.count ?? 0;

  const restorePreviousFocus = useCallback(() => {
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && typeof prev.focus === "function") {
      requestAnimationFrame(() => prev.focus());
    }
  }, []);

  const handleCloseDay = useCallback(() => {
    if (!renderedDateKey) return;
    clearTimers();

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPanelPhase("closed");
      setRenderedDateKey(null);
      // Selected calendar day remains highlighted after closing
      restorePreviousFocus();
      return;
    }

    setPanelPhase("closing");
    const t = setTimeout(() => {
      setPanelPhase("closed");
      setRenderedDateKey(null);
      // Selected calendar day remains highlighted after closing
      restorePreviousFocus();
    }, 650);
    timersRef.current.push(t);
  }, [renderedDateKey, restorePreviousFocus]);

  const handleSelectDate = useCallback(
    (dateKey: string | null) => {
      if (!dateKey) {
        handleCloseDay();
        return;
      }

      clearTimers();
      setSelectedDateKey(dateKey);

      if (renderedDateKey === dateKey && panelPhase === "open") {
        return;
      }

      const wasClosed = !renderedDateKey || panelPhase === "closed" || panelPhase === "closing";
      if (wasClosed && document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      setRenderedDateKey(dateKey);

      if (wasClosed) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduced) {
          setPanelPhase("open");
        } else {
          setPanelPhase("entering");
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              setPanelPhase("open");
            });
          });
        }
      } else {
        setPanelPhase("open");
      }
    },
    [handleCloseDay, panelPhase, renderedDateKey]
  );

  const handleClearSelection = useCallback(() => {
    clearTimers();
    setSelectedDateKey(null);
    if (renderedDateKey) {
      setPanelPhase("closed");
      setRenderedDateKey(null);
    }
  }, [renderedDateKey]);

  // Focus any active day column inside the 3D contribution skyline
  const handleSelect3DDay = useCallback((dateKey: string) => {
    setSelectedDateKey(dateKey);
    setRenderedDateKey(dateKey);
  }, []);

  // Move keyboard focus to Close button when drill-down opens
  useEffect(() => {
    if (panelPhase === "open" && renderedDateKey) {
      closeButtonRef.current?.focus();
    }
  }, [panelPhase, renderedDateKey]);

  // Escape smoothly closes the drill-down overlay
  useEffect(() => {
    if (!renderedDateKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleCloseDay();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [renderedDateKey, handleCloseDay]);

  const handleToggleDevPreview = () => {
    if (!import.meta.env.DEV) return;
    clearTimers();
    setPanelPhase("closed");
    setRenderedDateKey(null);
    setSelectedDateKey(null);
    setDevPreviewEnabled((prev) => !prev);
  };

  // Real summary KPIs (always strictly driven by genuine careerActivities)
  const totalMilestones = roadmap.reduce((acc, s) => acc + s.milestones.length, 0);
  const completedMilestoneCount = roadmap.reduce(
    (acc, s) => acc + s.milestones.filter((m) => !!completedMilestones[`${s.id}-${m}`]).length,
    0
  );
  const roadmapPct =
    totalMilestones > 0 ? Math.round((completedMilestoneCount / totalMilestones) * 100) : 0;

  const isOverlayMounted = Boolean(renderedDateKey);
  const isOpenTransitioned = panelPhase === "open";

  return (
    <div className="flex flex-col gap-6">
      {/* 1. CAREER OVERVIEW (Cohesive 3-Cell Glass Intelligence Panel) */}
      <section aria-labelledby="insights-overview-heading">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 font-mono-sm text-[11px] uppercase tracking-widest text-secondary">
            <Layers className="w-3.5 h-3.5" />
            <h2 id="insights-overview-heading">Career Overview</h2>
          </div>
          <span className="font-mono-sm text-[11px] text-on-surface-variant">
            Activity &amp; progress summary
          </span>
        </div>

        <div className="glass-panel-primary rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] overflow-hidden">
          <div className="glass-cell-static p-5 sm:p-6 flex flex-col justify-between gap-2">
            <div className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
              <Activity className="w-3 h-3 text-secondary" />
              <span>Career Actions Recorded</span>
            </div>
            <div>
              <div className="font-display-lg text-3xl font-bold text-on-surface tracking-tight tabular-nums">
                <AnimatedMetricValue value={careerActivities.length} />
              </div>
              <p className="text-xs text-on-surface-variant mt-2 tabular-nums">
                {careerActivities.length === 0
                  ? "No activity yet"
                  : `Across ${realEventsByDate.size} active ${realEventsByDate.size === 1 ? "day" : "days"}`}
              </p>
            </div>
          </div>

          <div className="glass-cell-static p-5 sm:p-6 flex flex-col justify-between gap-2">
            <div className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
              <Radar className="w-3 h-3 text-secondary" />
              <span>Latest ATS Match</span>
            </div>
            {hasScannedResume && analysisResult ? (
              <div>
                <div className="font-display-lg text-3xl font-bold text-secondary tracking-tight tabular-nums">
                  <AnimatedMetricValue value={analysisResult.matchScore} suffix="%" />
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-1.5 mt-2.5 overflow-hidden">
                  <div
                    className="bg-secondary h-full rounded-full transition-all duration-500"
                    style={{ width: `${analysisResult.matchScore}%` }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant mt-2 tabular-nums">
                  Resume strength {analysisResult.strengthScore}%
                </p>
              </div>
            ) : (
              <div>
                <div className="font-display-lg text-2xl font-semibold text-on-surface/85 tracking-tight">
                  Not analyzed yet
                </div>
                <div className="flex items-center justify-between gap-2 mt-2">
                  <p className="text-xs text-on-surface-variant">
                    Run an ATS scan in Resume to benchmark match
                  </p>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(ActiveTab.RESUME)}
                      className="text-xs font-semibold text-secondary hover:underline shrink-0 inline-flex items-center gap-1 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                    >
                      <span>Scan</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="glass-cell-static p-5 sm:p-6 flex flex-col justify-between gap-2">
            <div className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
              <Route className="w-3 h-3 text-indigo-400" />
              <span>Roadmap Completion</span>
            </div>
            {totalMilestones > 0 ? (
              <div>
                <div className="font-display-lg text-3xl font-bold text-indigo-300 tracking-tight tabular-nums">
                  <AnimatedMetricValue value={roadmapPct} suffix="%" />
                </div>
                <div className="w-full bg-white/[0.06] rounded-full h-1.5 mt-2.5 overflow-hidden">
                  <div
                    className="bg-indigo-400 h-full rounded-full transition-all duration-500"
                    style={{ width: `${roadmapPct}%` }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant mt-2 tabular-nums">
                  {completedMilestoneCount}/{totalMilestones} milestones completed
                </p>
              </div>
            ) : (
              <div>
                <div className="font-display-lg text-2xl font-semibold text-on-surface/85 tracking-tight">
                  Not generated yet
                </div>
                <p className="text-xs text-on-surface-variant mt-2">
                  Generate a personalized roadmap below to track milestones
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. CAREER ACTIVITY CONTRIBUTION GRID + COLLAPSED LAUNCH BRIEF */}
      <section aria-label="Career activity contribution calendar and 3D contribution visualization">
        {import.meta.env.DEV && (
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-xs">
              {isDevPreviewActive && (
                <span className="font-mono-sm text-[11px] uppercase tracking-wider text-amber-300 border border-amber-400/30 bg-amber-500/10 rounded-lg px-2.5 py-1">
                  PREVIEW DATA — NOT REAL CAREER ACTIVITY
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleToggleDevPreview}
              className={`glass-control px-3 py-1.5 rounded-xl text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                isDevPreviewActive
                  ? "text-amber-200 border-amber-400/35"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{isDevPreviewActive ? "Exit Dev Preview" : "Preview Sample Data (Dev)"}</span>
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-start gap-5 relative">
          {/* Left: Compact GitHub-style Career Activity Grid */}
          <CareerActivityGrid
            activities={calendarActivities}
            selectedDateKey={selectedDateKey}
            isDrilldownOpen={isOverlayMounted && panelPhase !== "closing"}
            onSelectDate={handleSelectDate}
            onClearSelection={handleClearSelection}
          />

          {/* Right: Calm Summary Brief when drill-down is closed */}
          <div
            {...spotlight}
            className="flex-1 min-w-0 glass-panel-primary glass-spotlight rounded-2xl p-5 sm:p-6 min-h-[246px] flex flex-col justify-between"
          >
            <div className="flex items-start justify-between gap-4 relative z-10">
              <div>
                <div className="flex items-center gap-2 font-mono-sm text-[10px] uppercase tracking-widest text-secondary">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>3D Contribution Visualization</span>
                </div>
                <h3 className="font-headline-lg text-base font-semibold text-on-surface mt-1.5">
                  Explore Career Contribution Pattern
                </h3>
                <p className="text-sm text-on-surface-variant mt-1.5 max-w-lg leading-relaxed">
                  {calendarActivities.length > 0
                    ? "Select any active day on the contribution calendar or pick a recent day below to open the 3D contribution visualization."
                    : "No activity yet — Complete a resume scan, generate a roadmap, check off a milestone, or ask Copilot to populate your calendar."}
                </p>
              </div>
            </div>

            {recentActiveDays.length > 0 && (
              <div className="flex flex-col gap-2.5 pt-4 border-t border-white/[0.08] relative z-10 mt-4">
                <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                  Recent active days
                </span>
                <div className="flex flex-wrap gap-2">
                  {recentActiveDays.map((day) => (
                    <button
                      key={day.dateKey}
                      type="button"
                      onClick={() => handleSelectDate(day.dateKey)}
                      className="glass-control px-3.5 py-2 rounded-xl text-xs text-on-surface hover:text-secondary flex items-center gap-2 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                    >
                      <span className="font-medium tabular-nums">{day.label}</span>
                      <span className="font-mono-sm text-[10px] text-secondary tabular-nums">
                        {day.count} {day.count === 1 ? "contribution" : "contributions"}
                      </span>
                      <ArrowRight className="w-3 h-3 text-on-surface-variant group-hover:text-secondary group-hover:translate-x-0.5 transition-all" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. OVERLAPPING SIDEWAYS 3D CONTRIBUTION VISUALIZATION OVERLAY */}
      {isOverlayMounted &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex justify-end items-center p-2.5 sm:p-4 lg:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="drilldown-dialog-title"
          >
            {/* Smooth non-blurring scrim keeping underlying Career Activity visible */}
            <div
              aria-hidden="true"
              onClick={handleCloseDay}
              className={`absolute inset-0 bg-black/52 transition-opacity duration-[620ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isOpenTransitioned ? "opacity-100" : "opacity-0"
              }`}
            />

            {/* Gliding Elevated 3D Analytics Panel (no backdrop-filter over WebGL canvas) */}
            <div
              id="insights-activity-drilldown"
              className={`relative z-10 w-full md:w-[min(940px,calc(100vw-130px))] lg:w-[min(1060px,calc(100vw-240px))] xl:w-[min(1140px,calc(100vw-300px))] max-h-[calc(100vh-1.25rem)] sm:max-h-[calc(100vh-2rem)] rounded-2xl bg-[#090c11]/[0.97] border border-white/[0.11] flex flex-col overflow-hidden transition-[transform,opacity,box-shadow] duration-[620ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                isOpenTransitioned
                  ? "opacity-100 translate-x-0 shadow-[0_32px_96px_-16px_rgba(0,0,0,0.92)]"
                  : "opacity-0 translate-x-10 shadow-none"
              }`}
            >
              {/* Concise Panel Header */}
              <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-white/[0.09] shrink-0">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono-sm text-[10px] uppercase tracking-widest text-secondary">
                    <span>{formatReadableDateKey(renderedDateKey!)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {selectedDayCount === 0
                        ? "NO RECORDED ACTIVITY"
                        : `${selectedDayCount} ${
                            selectedDayCount === 1 ? "CONTRIBUTION" : "CONTRIBUTIONS"
                          }`}
                    </span>
                    {isDevPreviewActive && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-300">
                          PREVIEW DATA — NOT REAL CAREER ACTIVITY
                        </span>
                      </>
                    )}
                  </div>
                  <h3
                    id="drilldown-dialog-title"
                    className="font-headline-lg text-base sm:text-lg font-semibold text-on-surface mt-0.5"
                  >
                    Daily Career Contributions
                  </h3>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="hidden sm:inline font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider">
                    Esc
                  </span>
                  <button
                    ref={closeButtonRef}
                    type="button"
                    onClick={handleCloseDay}
                    aria-label="Close daily activity visualization"
                    className="glass-control px-3 py-1.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Close</span>
                  </button>
                </div>
              </header>

              {/* Body: Empty Day vs Full Aggregate 3D Contribution Skyline */}
              {selectedDayCount === 0 ? (
                <div className="p-8 sm:p-12 flex flex-col items-center justify-center text-center gap-3 min-h-[280px]">
                  <div className="w-11 h-11 rounded-xl border border-white/[0.1] bg-white/[0.03] flex items-center justify-center text-on-surface-variant">
                    <CalendarX2 className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-on-surface">
                    No career activity recorded for this day.
                  </p>
                  <p className="text-xs text-on-surface-variant max-w-sm">
                    Actions appear here automatically when you analyze a resume, generate a
                    roadmap, complete a milestone, or consult Career Copilot.
                  </p>
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-6 flex flex-col gap-3.5">
                  {/* Large Aggregate 3D Contribution Visualization */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#080b10] p-3 sm:p-4 flex flex-col gap-3">
                    {webGLSupported ? (
                      <div className="relative h-[360px] sm:h-[440px] lg:h-[490px] rounded-lg bg-[#070a0f] border border-white/[0.06] overflow-hidden">
                        <CareerTrajectoryCanvas
                          field={contributionField}
                          selectedDateKey={renderedDateKey}
                          onSelectDateKey={handleSelect3DDay}
                          onWebGLUnsupported={() => setWebGLSupported(false)}
                          resetViewNonce={resetViewNonce}
                          zoomCommand={zoomCommand}
                        />
                      </div>
                    ) : (
                      <div className="rounded-lg border border-white/[0.08] bg-[#090d14] px-4 py-8 text-center text-xs text-on-surface-variant">
                        Interactive 3D view is unavailable in this browser context. Summary details
                        for the selected contribution period are shown below.
                      </div>
                    )}

                    {/* Interactive Camera Controls + Intensity Scale */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono-sm text-[10px] text-on-surface-variant">
                          Drag to orbit · Scroll to zoom · Right-drag to pan · Click bar to focus
                        </span>
                        <div className="hidden sm:flex items-center gap-1 font-mono-sm text-[10px] text-on-surface-variant">
                          <span className="mr-0.5">Less</span>
                          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#131924] border border-white/10" />
                          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#2c3750]" />
                          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1a5b58]" />
                          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#187d62]" />
                          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#259976]" />
                          <span className="ml-0.5">More</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setZoomCommand((prev) => ({
                              id: (prev?.id ?? 0) + 1,
                              delta: -1,
                            }))
                          }
                          aria-label="Zoom in 3D visualization"
                          className="glass-control p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setZoomCommand((prev) => ({
                              id: (prev?.id ?? 0) + 1,
                              delta: 1,
                            }))
                          }
                          aria-label="Zoom out 3D visualization"
                          className="glass-control p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setResetViewNonce((n) => n + 1)}
                          aria-label="Reset 3D camera view"
                          className="glass-control px-2.5 py-1 rounded-lg text-[11px] font-medium text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset View</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Compact Contextual Summary Footer (Non-intrusive, strictly real aggregated data) */}
                  <div className="rounded-xl border border-white/[0.08] bg-[#0d1118]/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                      <span className="font-mono-sm text-[11px] font-semibold text-secondary tabular-nums">
                        {selectedDay?.dateLabel}
                      </span>
                      <span aria-hidden="true" className="text-on-surface-variant">
                        ·
                      </span>
                      <span className="text-on-surface font-medium tabular-nums">
                        {selectedDayCount}{" "}
                        {selectedDayCount === 1 ? "contribution" : "contributions"}
                      </span>
                      {selectedDay?.typeSummary && (
                        <>
                          <span aria-hidden="true" className="text-on-surface-variant">
                            ·
                          </span>
                          <span className="text-on-surface-variant truncate">
                            {selectedDay.typeSummary}
                          </span>
                        </>
                      )}
                      {selectedDay?.skillsSummary && (
                        <>
                          <span aria-hidden="true" className="text-on-surface-variant">
                            ·
                          </span>
                          <span className="text-on-surface-variant/85 truncate">
                            Skills: {selectedDay.skillsSummary}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums shrink-0">
                      12-week window: {contributionField.totalContributions}{" "}
                      {contributionField.totalContributions === 1 ? "action" : "actions"} ·{" "}
                      {contributionField.activeDaysCount}{" "}
                      {contributionField.activeDaysCount === 1 ? "active day" : "active days"} ·
                      Peak {contributionField.peakDayCount}/day
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
