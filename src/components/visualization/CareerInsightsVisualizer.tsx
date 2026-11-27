import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowUpRight, Layers, Radar, Route, Sparkles, X } from "lucide-react";
import {
  ActiveTab,
  CareerActivityEvent,
  ResumeAnalysisResult,
  RoadmapStep,
} from "../../types";
import { buildDayActivityGraph, ImpactGraphNode } from "./CareerAnalyticsTypes";
import CareerActivityGrid, { formatReadableDateKey } from "./CareerActivityGrid";
import CareerTrajectoryCanvas from "./CareerTrajectoryCanvas";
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

  const [focusedEventId, setFocusedEventId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredPayload, setHoveredPayload] = useState<{
    node: ImpactGraphNode;
    x: number;
    y: number;
  } | null>(null);
  const [webGLSupported, setWebGLSupported] = useState(true);

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const spotlight = useCursorSpotlight();

  const clearTimers = () => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Group events by dateKey for fast lookup & recent active day shortcuts
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CareerActivityEvent[]>();
    careerActivities.forEach((ev) => {
      const list = map.get(ev.dateKey) || [];
      list.push(ev);
      map.set(ev.dateKey, list);
    });
    return map;
  }, [careerActivities]);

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

  const dayEvents = useMemo(() => {
    if (!renderedDateKey) return [];
    return eventsByDate.get(renderedDateKey) || [];
  }, [eventsByDate, renderedDateKey]);

  const activeContribution = useMemo(() => {
    if (dayEvents.length === 0) return null;
    return dayEvents.find((ev) => ev.id === focusedEventId) || dayEvents[0];
  }, [dayEvents, focusedEventId]);

  const dayGraph = useMemo(
    () => buildDayActivityGraph(dayEvents, activeContribution?.id ?? null),
    [dayEvents, activeContribution?.id]
  );

  const selectedNode = useMemo(
    () =>
      dayGraph.nodes.find((n) => n.id === selectedNodeId) ||
      dayGraph.nodes.find((n) => n.id === activeContribution?.id) ||
      dayGraph.nodes[0] ||
      null,
    [dayGraph, selectedNodeId, activeContribution?.id]
  );

  const handleCloseDay = useCallback(() => {
    if (!renderedDateKey) return;
    clearTimers();
    setHoveredPayload(null);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPanelPhase("closed");
      setRenderedDateKey(null);
      setSelectedDateKey(null);
      setFocusedEventId(null);
      setSelectedNodeId(null);
      return;
    }

    setPanelPhase("closing");
    const t1 = setTimeout(() => {
      setPanelPhase("closed");
      setRenderedDateKey(null);
      setFocusedEventId(null);
      setSelectedNodeId(null);
    }, 400);
    const t2 = setTimeout(() => {
      setSelectedDateKey(null);
    }, 560);
    timersRef.current.push(t1, t2);
  }, [renderedDateKey]);

  const handleSelectDate = useCallback(
    (dateKey: string | null) => {
      if (!dateKey) {
        handleCloseDay();
        return;
      }

      const targetEvents = eventsByDate.get(dateKey) || [];
      if (targetEvents.length === 0) {
        handleCloseDay();
        return;
      }

      clearTimers();
      setHoveredPayload(null);
      setSelectedDateKey(dateKey);
      setFocusedEventId(targetEvents[0].id);
      setSelectedNodeId(targetEvents[0].id);

      if (renderedDateKey === dateKey && panelPhase === "open") {
        return;
      }

      const wasClosed = !renderedDateKey || panelPhase === "closed" || panelPhase === "closing";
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
    [eventsByDate, handleCloseDay, panelPhase, renderedDateKey]
  );

  // Escape smoothly closes the expanded day view
  useEffect(() => {
    if (!renderedDateKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleCloseDay();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [renderedDateKey, handleCloseDay]);

  const handleSelect3DNode = useCallback(
    (nodeId: string) => {
      const clickedNode = dayGraph.nodes.find((n) => n.id === nodeId);
      if (!clickedNode) return;
      if (clickedNode.isContribution) {
        setFocusedEventId(clickedNode.eventId);
      }
      setSelectedNodeId(nodeId);
    },
    [dayGraph.nodes]
  );

  const handleSelectContributionPill = (eventId: string) => {
    setFocusedEventId(eventId);
    setSelectedNodeId(eventId);
  };

  // Real summary KPIs
  const totalMilestones = roadmap.reduce((acc, s) => acc + s.milestones.length, 0);
  const completedMilestoneCount = roadmap.reduce(
    (acc, s) => acc + s.milestones.filter((m) => !!completedMilestones[`${s.id}-${m}`]).length,
    0
  );
  const roadmapPct =
    totalMilestones > 0 ? Math.round((completedMilestoneCount / totalMilestones) * 100) : 0;

  const isExpandedVisible = Boolean(renderedDateKey && dayEvents.length > 0);
  const isOpenTransitioned = panelPhase === "open";

  return (
    <div className="flex flex-col gap-6">
      {/* 1. CAREER OVERVIEW (Cohesive 3-Cell Glass Intelligence Panel) */}
      <section aria-labelledby="insights-overview-heading">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 font-mono-sm text-[11px] uppercase tracking-widest text-secondary">
            <Layers className="w-3.5 h-3.5" />
            <h2 id="insights-overview-heading">Career Overview</h2>
          </div>
          <span className="font-mono-sm text-[11px] text-on-surface-variant">
            Activity &amp; progress summary
          </span>
        </div>

        <div className="glass-panel-primary rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] overflow-hidden">
          <div className="glass-cell-interactive p-5 sm:p-6 flex items-center justify-between gap-4">
            <div>
              <div className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <Activity className="w-3 h-3 text-secondary" />
                <span>Career Actions Recorded</span>
              </div>
              <div className="font-display-lg text-3xl font-bold text-on-surface mt-1.5 tracking-tight tabular-nums">
                <AnimatedMetricValue value={careerActivities.length} />
              </div>
              <p className="text-xs text-on-surface-variant mt-1.5 tabular-nums">
                Across {recentActiveDays.length} recent active{" "}
                {recentActiveDays.length === 1 ? "day" : "days"}
              </p>
            </div>
          </div>

          <div className="glass-cell-interactive p-5 sm:p-6 flex items-center justify-between gap-4">
            <div className="w-full">
              <div className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <Radar className="w-3 h-3 text-secondary" />
                <span>Latest ATS Match</span>
              </div>
              {hasScannedResume && analysisResult ? (
                <>
                  <div className="font-display-lg text-3xl font-bold text-secondary mt-1.5 tracking-tight tabular-nums">
                    <AnimatedMetricValue value={analysisResult.matchScore} suffix="%" />
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1.5 tabular-nums">
                    Resume strength {analysisResult.strengthScore}%
                  </p>
                </>
              ) : (
                <>
                  <div className="font-display-lg text-2xl font-semibold text-on-surface/85 mt-1.5 tracking-tight">
                    Not analyzed yet
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1.5">
                    Run an ATS scan in Resume to benchmark match
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="glass-cell-interactive p-5 sm:p-6 flex items-center justify-between gap-4">
            <div className="w-full">
              <div className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                <Route className="w-3 h-3 text-indigo-400" />
                <span>Roadmap Completion</span>
              </div>
              <div className="font-display-lg text-3xl font-bold text-indigo-300 mt-1.5 tracking-tight tabular-nums">
                <AnimatedMetricValue value={roadmapPct} suffix="%" />
              </div>
              <p className="text-xs text-on-surface-variant mt-1.5 tabular-nums">
                {completedMilestoneCount}/{totalMilestones} milestones completed
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2 & 3. COMPACT CONTRIBUTION GRID + SMOOTH SIDEWAYS 3D EXPANSION */}
      <section aria-label="Career activity contribution calendar and daily 3D drill-down">
        <div className="flex flex-col lg:flex-row lg:items-start gap-5 relative">
          {/* Left: Compact GitHub-style Career Activity Grid */}
          <CareerActivityGrid
            activities={careerActivities}
            selectedDateKey={selectedDateKey}
            onSelectDate={handleSelectDate}
          />

          {/* Right: Sideways 3D Daily Contribution Expansion OR Intentional Prompt */}
          <div className="flex-1 min-w-0 relative">
            {isExpandedVisible ? (
              <div
                id="insights-activity-drilldown"
                {...spotlight}
                className={`glass-panel-primary glass-spotlight rounded-2xl p-4 sm:p-5 flex flex-col gap-4 origin-left transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isOpenTransitioned
                    ? "opacity-100 translate-x-0 translate-y-0 scale-100"
                    : "opacity-0 lg:-translate-x-5 translate-y-2 lg:translate-y-0 scale-[0.97]"
                }`}
              >
                {/* Header: Selected Day + Contribution Count + Close */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5 relative z-10">
                  <div>
                    <div className="flex items-center gap-2 font-mono-sm text-[10px] uppercase tracking-widest text-secondary">
                      <span>{formatReadableDateKey(renderedDateKey!)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {dayEvents.length}{" "}
                        {dayEvents.length === 1 ? "contribution" : "contributions"}
                      </span>
                    </div>
                    <h3 className="font-headline-lg text-base sm:text-lg font-semibold text-on-surface mt-0.5">
                      Daily Career Contributions
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={handleCloseDay}
                    aria-label="Close daily activity visualization"
                    className="glass-control px-3 py-1.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Close</span>
                  </button>
                </div>

                {/* Day Contributions Switcher */}
                <div className="flex flex-wrap items-center gap-2 relative z-10">
                  {dayEvents.map((ev) => {
                    const isActive = activeContribution?.id === ev.id;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => handleSelectContributionPill(ev.id)}
                        aria-pressed={isActive}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-all duration-150 cursor-pointer flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                          isActive
                            ? "glass-active text-on-surface"
                            : "glass-control text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        <span className="truncate max-w-[200px]">{ev.title}</span>
                        <span className="font-mono-sm text-[10px] opacity-80 tabular-nums">
                          {ev.timestamp}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* 3D Activity Field + Compact Glass Detail Panel */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch relative z-10">
                  {/* 3D Scene (Desktop/Tablet) + Clean Mobile Node Selector */}
                  <div className="xl:col-span-7 glass-card rounded-xl p-3 flex flex-col justify-between gap-3">
                    {webGLSupported ? (
                      <div className="hidden md:block relative rounded-lg bg-[#090c10]/70 border border-white/[0.07] overflow-hidden">
                        <CareerTrajectoryCanvas
                          graph={dayGraph}
                          selectedNodeId={selectedNode?.id ?? null}
                          onHoverNode={setHoveredPayload}
                          onSelectNode={handleSelect3DNode}
                          onWebGLUnsupported={() => setWebGLSupported(false)}
                        />

                        {hoveredPayload && (
                          <div
                            role="tooltip"
                            className="pointer-events-none absolute z-30 glass-tooltip rounded-xl px-3 py-2 max-w-[220px]"
                            style={{
                              left: `${Math.min(hoveredPayload.x + 12, 340)}px`,
                              top: `${Math.max(hoveredPayload.y - 14, 10)}px`,
                            }}
                          >
                            <div className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
                              {hoveredPayload.node.categoryLabel}
                            </div>
                            <div className="text-xs font-semibold text-on-surface mt-0.5">
                              {hoveredPayload.node.label}
                            </div>
                            <div className="text-[11px] text-on-surface-variant mt-0.5 leading-snug">
                              {hoveredPayload.node.summary}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : null}

                    {/* Compact Interactive Element Selector */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dayGraph.nodes.map((node) => {
                        const isSel = selectedNode?.id === node.id;
                        return (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => handleSelect3DNode(node.id)}
                            aria-pressed={isSel}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                              isSel
                                ? "glass-active text-on-surface font-medium"
                                : "glass-control text-on-surface-variant hover:text-on-surface"
                            }`}
                          >
                            {node.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Compact Glass Detail Panel */}
                  {selectedNode && (
                    <aside
                      aria-label="Selected contribution detail"
                      className="xl:col-span-5 glass-card rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3.5"
                    >
                      <div className="flex flex-col gap-3">
                        <div className="border-b border-white/[0.08] pb-3">
                          <div className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
                            {selectedNode.detail.headerKicker}
                          </div>
                          <h4 className="font-headline-lg text-base font-semibold text-on-surface mt-0.5">
                            {selectedNode.label}
                          </h4>
                          <div className="font-mono-sm text-[10px] text-on-surface-variant mt-1 tabular-nums">
                            {selectedNode.detail.statusLine}
                          </div>
                        </div>

                        <p className="text-xs text-on-surface leading-relaxed">
                          {selectedNode.detail.headline}
                        </p>

                        <dl className="flex flex-col gap-2 text-xs border-t border-white/[0.07] pt-3">
                          {selectedNode.detail.metricLine && (
                            <div className="flex items-start justify-between gap-2">
                              <dt className="text-on-surface-variant shrink-0">Metrics</dt>
                              <dd className="text-secondary font-mono-sm text-right tabular-nums">
                                {selectedNode.detail.metricLine}
                              </dd>
                            </div>
                          )}
                          {selectedNode.detail.skillImpact && (
                            <div className="flex items-start justify-between gap-2">
                              <dt className="text-on-surface-variant shrink-0">Skill Impact</dt>
                              <dd className="text-on-surface text-right">
                                {selectedNode.detail.skillImpact}
                              </dd>
                            </div>
                          )}
                          {selectedNode.detail.roadmapImpact && (
                            <div className="flex items-start justify-between gap-2">
                              <dt className="text-on-surface-variant shrink-0">Roadmap</dt>
                              <dd className="text-on-surface text-right">
                                {selectedNode.detail.roadmapImpact}
                              </dd>
                            </div>
                          )}
                          {selectedNode.detail.evidenceLine && (
                            <div className="flex items-start justify-between gap-2">
                              <dt className="text-on-surface-variant shrink-0">Evidence</dt>
                              <dd className="text-on-surface text-right">
                                {selectedNode.detail.evidenceLine}
                              </dd>
                            </div>
                          )}
                        </dl>

                        {selectedNode.detail.careerImpact && (
                          <div className="rounded-xl bg-emerald-500/[0.1] border border-emerald-400/25 px-3.5 py-2.5">
                            <div className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
                              Career Impact
                            </div>
                            <p className="text-xs text-on-surface mt-0.5 leading-snug">
                              {selectedNode.detail.careerImpact}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-2">
                        {!selectedNode.isContribution && activeContribution && (
                          <button
                            type="button"
                            onClick={() => handleSelectContributionPill(activeContribution.id)}
                            className="text-[11px] text-secondary hover:underline self-start cursor-pointer"
                          >
                            ← Back to {activeContribution.title}
                          </button>
                        )}

                        {selectedNode.detail.nextActionLabel &&
                          onNavigate &&
                          selectedNode.detail.targetTab && (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(selectedNode.detail.targetTab!, {
                                  insightsSection: selectedNode.detail.insightsSection,
                                })
                              }
                              className="glass-control w-full py-2.5 px-3.5 rounded-xl text-xs font-semibold text-secondary hover:text-on-surface flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                            >
                              <span className="truncate">
                                Next: {selectedNode.detail.nextActionLabel}
                              </span>
                              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          )}
                      </div>
                    </aside>
                  )}
                </div>
              </div>
            ) : (
              /* Deliberate Collapsed Glass Brief on Desktop until a day is clicked */
              <div
                {...spotlight}
                className="hidden lg:flex glass-panel-primary glass-spotlight rounded-2xl p-6 min-h-[246px] flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-4 relative z-10">
                  <div>
                    <div className="flex items-center gap-2 font-mono-sm text-[10px] uppercase tracking-widest text-secondary">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Daily 3D Activity View</span>
                    </div>
                    <h3 className="font-headline-lg text-base font-semibold text-on-surface mt-1.5">
                      Inspect Daily Career Contributions
                    </h3>
                    <p className="text-sm text-on-surface-variant mt-1.5 max-w-lg leading-relaxed">
                      {careerActivities.length > 0
                        ? "Select any highlighted date on the contribution calendar or choose a recent active day below to expand its events in 3D."
                        : "Complete a resume scan, roadmap milestone, or Copilot session to start populating your calendar."}
                    </p>
                  </div>
                </div>

                {recentActiveDays.length > 0 && (
                  <div className="flex flex-col gap-2.5 pt-4 border-t border-white/[0.08] relative z-10">
                    <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                      Recent active days
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {recentActiveDays.map((day) => (
                        <button
                          key={day.dateKey}
                          type="button"
                          onClick={() => handleSelectDate(day.dateKey)}
                          className="glass-control px-3.5 py-2 rounded-xl text-xs text-on-surface hover:text-secondary flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                        >
                          <span className="font-medium tabular-nums">{day.label}</span>
                          <span className="font-mono-sm text-[10px] text-secondary tabular-nums">
                            {day.count} {day.count === 1 ? "action" : "actions"}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
