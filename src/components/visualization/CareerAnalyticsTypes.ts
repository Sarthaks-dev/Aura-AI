import { CareerActivityEvent, CareerActivityType } from "../../types";
import { formatReadableDateKey, toLocalDateKey } from "./CareerActivityGrid";

export const CONTRIBUTION_WEEKS = 12;
export const CONTRIBUTION_DAYS_PER_WEEK = 7;

export interface ContributionCellData {
  index: number;
  weekIndex: number;
  dayIndex: number;
  dateKey: string;
  dateLabel: string;
  weekdayLabel: string;
  isFuture: boolean;
  isToday: boolean;
  count: number;
  totalIntensity: number;
  intensityLevel: 0 | 1 | 2 | 3 | 4;
  normalizedHeight: number;
  typeSummary: string;
  skillsSummary?: string;
}

export interface ContributionFieldData {
  cells: ContributionCellData[];
  monthLabels: { weekIndex: number; label: string }[];
  totalContributions: number;
  activeDaysCount: number;
  peakDayCount: number;
  maxAggregateScore: number;
  selectedDay: ContributionCellData | null;
}

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function labelForActivityType(type: CareerActivityType): string {
  switch (type) {
    case "resume_analyzed":
      return "Resume analysis";
    case "ats_scan_completed":
      return "ATS scan";
    case "copilot_session":
      return "Copilot";
    case "interview_practice":
      return "Interview prep";
    case "roadmap_generated":
      return "Roadmap";
    case "milestone_completed":
      return "Milestone";
    case "skill_improvement":
      return "Skill progress";
    case "project_progress":
      return "Project progress";
    case "learning_activity":
      return "Learning";
  }
}

/**
 * Aggregates real CareerActivityEvent[] across the 12-week x 7-day contribution period
 * into a unified spatial dataset for the 3D contribution visualization.
 *
 * Strictly uses genuine fields (dateKey, type, intensity, skillsAffected).
 * Zero fabricated activity or scores.
 */
export function buildContributionField(
  activities: CareerActivityEvent[],
  selectedDateKey: string | null
): ContributionFieldData {
  const eventsByDate = new Map<string, CareerActivityEvent[]>();
  activities.forEach((ev) => {
    const existing = eventsByDate.get(ev.dateKey);
    if (existing) {
      existing.push(ev);
    } else {
      eventsByDate.set(ev.dateKey, [ev]);
    }
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = toLocalDateKey(today);

  const jsDay = today.getDay();
  const mondayOffset = jsDay === 0 ? 6 : jsDay - 1;
  const currentWeekMonday = new Date(today);
  currentWeekMonday.setDate(today.getDate() - mondayOffset);

  const startMonday = new Date(currentWeekMonday);
  startMonday.setDate(currentWeekMonday.getDate() - (CONTRIBUTION_WEEKS - 1) * 7);

  // First pass: collect raw aggregate counts & intensity sums
  interface RawCell {
    index: number;
    weekIndex: number;
    dayIndex: number;
    dateKey: string;
    dateLabel: string;
    weekdayLabel: string;
    isFuture: boolean;
    isToday: boolean;
    events: CareerActivityEvent[];
    count: number;
    totalIntensity: number;
    intensityLevel: 0 | 1 | 2 | 3 | 4;
    aggregateScore: number;
  }

  const rawCells: RawCell[] = [];
  const monthLabels: { weekIndex: number; label: string }[] = [];
  let lastMonthSeen = -1;
  let totalContributions = 0;
  let activeDaysCount = 0;
  let peakDayCount = 0;
  let maxAggregateScore = 0;

  let index = 0;
  for (let w = 0; w < CONTRIBUTION_WEEKS; w++) {
    for (let d = 0; d < CONTRIBUTION_DAYS_PER_WEEK; d++) {
      const cellDate = new Date(startMonday);
      cellDate.setDate(startMonday.getDate() + w * 7 + d);
      const dateKey = toLocalDateKey(cellDate);
      const isFuture = cellDate.getTime() > today.getTime();
      const dayEvents = isFuture ? [] : eventsByDate.get(dateKey) || [];

      if (d === 0 && cellDate.getMonth() !== lastMonthSeen) {
        lastMonthSeen = cellDate.getMonth();
        monthLabels.push({
          weekIndex: w,
          label: cellDate.toLocaleDateString("en-US", { month: "short" }),
        });
      }

      const count = dayEvents.length;
      const totalIntensity = dayEvents.reduce((sum, ev) => sum + ev.intensity, 0);
      const rawMaxLevel = dayEvents.reduce(
        (m, ev) => Math.max(m, ev.intensity),
        count > 1 ? Math.min(4, count + 1) : 0
      );
      const intensityLevel = Math.min(4, rawMaxLevel) as 0 | 1 | 2 | 3 | 4;

      // Aggregate magnitude scales monotonically with real count and recorded intensity
      const aggregateScore = count === 0 ? 0 : count * 1.4 + totalIntensity * 0.65;

      if (count > 0) {
        totalContributions += count;
        activeDaysCount += 1;
        if (count > peakDayCount) peakDayCount = count;
        if (aggregateScore > maxAggregateScore) maxAggregateScore = aggregateScore;
      }

      rawCells.push({
        index,
        weekIndex: w,
        dayIndex: d,
        dateKey,
        dateLabel: formatReadableDateKey(dateKey),
        weekdayLabel: WEEKDAY_SHORT[d],
        isFuture,
        isToday: dateKey === todayKey,
        events: dayEvents,
        count,
        totalIntensity,
        intensityLevel,
        aggregateScore,
      });
      index += 1;
    }
  }

  const ceiling = Math.max(maxAggregateScore, 4.5);

  const cells: ContributionCellData[] = rawCells.map((raw) => {
    // Low single-action day (~0.34) up to tall peak day (~2.15)
    const normalizedHeight =
      raw.count === 0
        ? 0
        : Number((0.28 + (raw.aggregateScore / ceiling) * 1.87).toFixed(3));

    const uniqueTypeLabels = Array.from(
      new Set(raw.events.map((ev) => labelForActivityType(ev.type)))
    );

    const uniqueSkills = Array.from(
      new Set(
        raw.events.flatMap((ev) => (ev.skillsAffected ? ev.skillsAffected : []))
      )
    );

    return {
      index: raw.index,
      weekIndex: raw.weekIndex,
      dayIndex: raw.dayIndex,
      dateKey: raw.dateKey,
      dateLabel: raw.dateLabel,
      weekdayLabel: raw.weekdayLabel,
      isFuture: raw.isFuture,
      isToday: raw.isToday,
      count: raw.count,
      totalIntensity: raw.totalIntensity,
      intensityLevel: raw.intensityLevel,
      normalizedHeight,
      typeSummary: uniqueTypeLabels.join(" · "),
      skillsSummary: uniqueSkills.length > 0 ? uniqueSkills.slice(0, 4).join(", ") : undefined,
    };
  });

  const selectedDay = selectedDateKey
    ? cells.find((c) => c.dateKey === selectedDateKey) || null
    : null;

  return {
    cells,
    monthLabels,
    totalContributions,
    activeDaysCount,
    peakDayCount,
    maxAggregateScore,
    selectedDay,
  };
}
