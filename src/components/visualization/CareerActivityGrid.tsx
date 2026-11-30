import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CareerActivityEvent } from "../../types";

interface CareerActivityGridProps {
  activities: CareerActivityEvent[];
  selectedDateKey: string | null;
  isDrilldownOpen?: boolean;
  onSelectDate: (dateKey: string | null) => void;
  onClearSelection?: () => void;
}

interface CalendarCell {
  dateKey: string;
  dateLabel: string;
  isFuture: boolean;
  isToday: boolean;
  events: CareerActivityEvent[];
  maxIntensity: 0 | 1 | 2 | 3 | 4;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatReadableDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKS_TO_SHOW = 12;

export default function CareerActivityGrid({
  activities,
  selectedDateKey,
  isDrilldownOpen = false,
  onSelectDate,
  onClearSelection,
}: CareerActivityGridProps) {
  const [hoveredCellKey, setHoveredCellKey] = useState<string | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState<{
    left: number;
    top: number;
    width: number;
    placement: "below" | "above";
  } | null>(null);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const hoveredAnchorRef = useRef<HTMLButtonElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CareerActivityEvent[]>();
    activities.forEach((ev) => {
      const existing = map.get(ev.dateKey) || [];
      existing.push(ev);
      map.set(ev.dateKey, existing);
    });
    return map;
  }, [activities]);

  const { weeks, monthLabels, activeDaysCount } = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = toLocalDateKey(today);

    const jsDay = today.getDay();
    const mondayOffset = jsDay === 0 ? 6 : jsDay - 1;
    const currentWeekMonday = new Date(today);
    currentWeekMonday.setDate(today.getDate() - mondayOffset);

    const startMonday = new Date(currentWeekMonday);
    startMonday.setDate(currentWeekMonday.getDate() - (WEEKS_TO_SHOW - 1) * 7);

    const builtWeeks: CalendarCell[][] = [];
    const builtMonthLabels: { colIndex: number; label: string }[] = [];
    let lastMonthSeen = -1;
    let activeDays = 0;

    for (let w = 0; w < WEEKS_TO_SHOW; w++) {
      const col: CalendarCell[] = [];
      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(startMonday);
        cellDate.setDate(startMonday.getDate() + w * 7 + d);
        const key = toLocalDateKey(cellDate);
        const isFuture = cellDate.getTime() > today.getTime();
        const dayEvents = eventsByDate.get(key) || [];
        if (dayEvents.length > 0) activeDays += 1;

        const rawMax = dayEvents.reduce(
          (m, ev) => Math.max(m, ev.intensity),
          dayEvents.length > 1 ? Math.min(4, dayEvents.length + 1) : 0
        );
        const maxIntensity = Math.min(4, rawMax) as 0 | 1 | 2 | 3 | 4;

        if (d === 0 && cellDate.getMonth() !== lastMonthSeen) {
          lastMonthSeen = cellDate.getMonth();
          builtMonthLabels.push({
            colIndex: w,
            label: cellDate.toLocaleDateString("en-US", { month: "short" }),
          });
        }

        col.push({
          dateKey: key,
          dateLabel: formatReadableDateKey(key),
          isFuture,
          isToday: key === todayKey,
          events: dayEvents,
          maxIntensity,
        });
      }
      builtWeeks.push(col);
    }

    return { weeks: builtWeeks, monthLabels: builtMonthLabels, activeDaysCount: activeDays };
  }, [eventsByDate]);

  const hoveredCell = useMemo(() => {
    if (!hoveredCellKey || isDrilldownOpen) return null;
    for (const week of weeks) {
      const found = week.find((c) => c.dateKey === hoveredCellKey);
      if (found) return found;
    }
    return null;
  }, [hoveredCellKey, isDrilldownOpen, weeks]);

  const clearHover = useCallback(() => {
    hoveredAnchorRef.current = null;
    setHoveredCellKey(null);
    setTooltipPosition(null);
  }, []);

  const updateTooltipPosition = useCallback(() => {
    if (!hoveredCell || isDrilldownOpen) {
      setTooltipPosition(null);
      return;
    }
    const anchor = hoveredAnchorRef.current;
    if (!anchor || !anchor.isConnected) {
      setTooltipPosition(null);
      return;
    }

    const rect = anchor.getBoundingClientRect();
    const cardRect = cardRef.current?.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = cardRect
      ? Math.min(Math.max(cardRect.width - 24, 240), vw - 24)
      : Math.min(308, vw - 24);

    const minLeft = cardRect ? Math.max(12, cardRect.left - 12) : 12;
    const maxLeft = cardRect
      ? Math.min(vw - width - 12, cardRect.right - width + 12)
      : vw - width - 12;
    const centeredLeft = rect.left + rect.width / 2 - width / 2;
    const left =
      maxLeft >= minLeft
        ? Math.max(minLeft, Math.min(centeredLeft, maxLeft))
        : Math.max(12, Math.min(centeredLeft, vw - width - 12));

    const measuredHeight =
      tooltipRef.current?.offsetHeight ||
      (hoveredCell.events.length > 0
        ? 46 + Math.min(3, hoveredCell.events.length) * 18
        : 36);

    const spaceBelow = vh - (rect.bottom + 8);
    const spaceAbove = rect.top - 8;
    const placement: "below" | "above" =
      spaceBelow >= measuredHeight + 12 || spaceBelow >= spaceAbove ? "below" : "above";
    const top = placement === "below" ? rect.bottom + 8 : rect.top - 8;

    const next = {
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
      placement,
    };

    setTooltipPosition((prev) =>
      prev &&
      prev.left === next.left &&
      prev.top === next.top &&
      prev.width === next.width &&
      prev.placement === next.placement
        ? prev
        : next
    );
  }, [hoveredCell, isDrilldownOpen]);

  useEffect(() => {
    if (isDrilldownOpen) {
      clearHover();
    }
  }, [isDrilldownOpen, clearHover]);

  useLayoutEffect(() => {
    if (!hoveredCell) {
      setTooltipPosition(null);
      return;
    }
    updateTooltipPosition();
  }, [hoveredCell, tooltipPosition?.placement, updateTooltipPosition]);

  useEffect(() => {
    if (!hoveredCell) return;
    const handleReposition = () => updateTooltipPosition();
    window.addEventListener("scroll", handleReposition, true);
    window.addEventListener("resize", handleReposition);
    return () => {
      window.removeEventListener("scroll", handleReposition, true);
      window.removeEventListener("resize", handleReposition);
    };
  }, [hoveredCell, updateTooltipPosition]);

  const getCellStyle = (cell: CalendarCell, isSelected: boolean, hasSelection: boolean) => {
    if (cell.isFuture) {
      return "bg-white/[0.015] border-white/[0.03] opacity-25 cursor-default";
    }

    if (isSelected) {
      return cell.events.length > 0
        ? "bg-emerald-400/60 border-emerald-200 ring-2 ring-secondary/85 shadow-[0_0_12px_rgba(52,211,153,0.55)] scale-110 z-10 cursor-pointer"
        : "bg-white/[0.12] border-white/65 ring-2 ring-white/45 scale-110 z-10 cursor-pointer";
    }

    const dimClass = hasSelection ? "opacity-55 hover:opacity-100" : "";

    switch (cell.maxIntensity) {
      case 4:
        return `bg-emerald-400/60 border-emerald-300/60 hover:border-emerald-200 hover:scale-110 cursor-pointer ${dimClass}`;
      case 3:
        return `bg-emerald-500/42 border-emerald-400/45 hover:border-emerald-300 hover:scale-110 cursor-pointer ${dimClass}`;
      case 2:
        return `bg-emerald-500/26 border-emerald-400/32 hover:border-emerald-300 hover:scale-110 cursor-pointer ${dimClass}`;
      case 1:
        return `bg-emerald-500/14 border-emerald-400/22 hover:border-emerald-300 hover:scale-110 cursor-pointer ${dimClass}`;
      default:
        return `bg-white/[0.035] border-white/[0.06] hover:border-white/[0.22] cursor-pointer ${dimClass}`;
    }
  };

  return (
    <div
      ref={cardRef}
      onMouseLeave={clearHover}
      className="glass-panel-primary rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5 relative w-full lg:w-[320px] xl:w-[336px] shrink-0"
      id="insights-activity-section"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-headline-lg text-sm sm:text-base font-semibold text-on-surface tracking-tight">
            Career Activity
          </h3>
          <p className="text-[11px] text-on-surface-variant">
            Click any active day to inspect in 3D
          </p>
        </div>
        <span className="font-mono-sm text-[11px] text-secondary tabular-nums shrink-0">
          12 weeks
        </span>
      </div>

      {/* Compact Contribution Calendar Matrix */}
      <div className="glass-card rounded-xl p-3 overflow-x-auto custom-scrollbar">
        <div className="w-fit mx-auto">
          {/* Month Labels */}
          <div className="flex items-center mb-1.5 pl-7">
            <div className="grid grid-cols-12 gap-1">
              {Array.from({ length: WEEKS_TO_SHOW }).map((_, colIdx) => {
                const match = monthLabels.find((m) => m.colIndex === colIdx);
                return (
                  <span
                    key={colIdx}
                    className="w-3.5 font-mono-sm text-[9px] text-on-surface-variant leading-none whitespace-nowrap"
                  >
                    {match ? match.label : ""}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Weekday Labels + 12x7 Square Grid */}
          <div className="flex items-start gap-1.5">
            <div className="grid grid-rows-7 gap-1 w-5.5 shrink-0">
              {WEEKDAY_LABELS.map((day, idx) => (
                <span
                  key={day}
                  className="h-3.5 font-mono-sm text-[9px] text-on-surface-variant flex items-center justify-end pr-0.5 leading-none"
                >
                  {idx % 2 === 0 ? day : ""}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-12 gap-1">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1">
                  {week.map((cell) => {
                    const hasEvents = cell.events.length > 0;
                    const isSelected = selectedDateKey === cell.dateKey;
                    const hasSelection = selectedDateKey !== null;

                    const ariaText = hasEvents
                      ? `${cell.dateLabel}: ${cell.events.length} ${
                          cell.events.length === 1 ? "contribution" : "contributions"
                        } — ${cell.events.map((e) => e.title).join(", ")}`
                      : `${cell.dateLabel}: No recorded career activity`;

                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        disabled={cell.isFuture}
                        aria-label={ariaText}
                        aria-pressed={isSelected}
                        onMouseEnter={(e) => {
                          hoveredAnchorRef.current = e.currentTarget;
                          setHoveredCellKey(cell.dateKey);
                        }}
                        onMouseLeave={clearHover}
                        onFocus={(e) => {
                          hoveredAnchorRef.current = e.currentTarget;
                          setHoveredCellKey(cell.dateKey);
                        }}
                        onBlur={clearHover}
                        onClick={() => {
                          clearHover();
                          onSelectDate(isSelected && isDrilldownOpen ? null : cell.dateKey);
                        }}
                        className={`relative w-3.5 h-3.5 rounded-[3px] border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/80 ${getCellStyle(
                          cell,
                          isSelected,
                          hasSelection
                        )}`}
                      >
                        {!hasEvents && cell.isToday && !cell.isFuture && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 m-auto w-1 h-1 rounded-full bg-on-surface-variant/60"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Compact Footer Legend */}
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono-sm text-on-surface-variant">
        <div className="flex items-center gap-1">
          <span className="mr-0.5">Less</span>
          <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.035] border border-white/[0.07]" />
          <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-500/14 border border-emerald-400/22" />
          <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-500/26 border border-emerald-400/32" />
          <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-500/42 border border-emerald-400/45" />
          <span className="w-2.5 h-2.5 rounded-[2px] bg-emerald-400/60 border border-emerald-300/60" />
          <span className="ml-0.5">More</span>
        </div>

        <span className="tabular-nums">
          {activities.length === 0
            ? "No activity yet"
            : `${activities.length} ${activities.length === 1 ? "action" : "actions"} · ${activeDaysCount}d`}
        </span>
      </div>

      {/* Selected Day Persistence Bar (All viewports) */}
      {selectedDateKey && (
        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.08] text-[11px] animate-fade-blur">
          <span className="text-on-surface-variant truncate">
            Selected:{" "}
            <strong className="text-secondary font-medium tabular-nums">
              {formatReadableDateKey(selectedDateKey)}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => (onClearSelection ? onClearSelection() : onSelectDate(null))}
            aria-label="Clear selected calendar day"
            className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant hover:text-on-surface cursor-pointer rounded px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
          >
            Clear
          </button>
        </div>
      )}

      {/* Portaled Hover / Focus Detail Tooltip (Escapes backdrop-filter stacking context & parent clipping) */}
      {hoveredCell &&
        tooltipPosition &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            style={{
              left: `${tooltipPosition.left}px`,
              top: `${tooltipPosition.top}px`,
              width: `${tooltipPosition.width}px`,
              transform:
                tooltipPosition.placement === "above" ? "translateY(-100%)" : undefined,
            }}
            className="pointer-events-none hidden sm:block fixed z-40"
          >
            <div className="glass-tooltip rounded-xl px-3 py-2 animate-fade-blur">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-sm text-[10px] text-secondary font-semibold tabular-nums">
                  {hoveredCell.dateLabel}
                </span>
                <span className="font-mono-sm text-[10px] text-on-surface-variant tabular-nums">
                  {hoveredCell.events.length === 0
                    ? "No activity"
                    : `${hoveredCell.events.length} ${
                        hoveredCell.events.length === 1 ? "contribution" : "contributions"
                      }`}
                </span>
              </div>
              {hoveredCell.events.length > 0 && (
                <ul className="mt-1 pt-1 border-t border-white/[0.08] flex flex-col gap-0.5">
                  {hoveredCell.events.slice(0, 3).map((ev) => (
                    <li key={ev.id} className="text-[11px] text-on-surface truncate">
                      • {ev.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
