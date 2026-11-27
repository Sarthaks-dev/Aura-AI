import { ActiveTab, CareerActivityEvent, CareerActivityType } from "../../types";

export type ImpactNodeCategory =
  | "activity"
  | "skill_impact"
  | "roadmap_impact"
  | "evidence"
  | "career_impact";

export interface ContributionDetailData {
  headerKicker: string;
  statusLine: string;
  headline: string;
  metricLine?: string;
  skillImpact?: string;
  roadmapImpact?: string;
  evidenceLine?: string;
  careerImpact?: string;
  nextActionLabel?: string;
  targetTab?: ActiveTab;
  insightsSection?: "radar" | "roadmap";
}

export interface ImpactGraphNode {
  id: string;
  eventId: string;
  isContribution: boolean;
  label: string;
  category: ImpactNodeCategory;
  categoryLabel: string;
  activityType?: CareerActivityType;
  summary: string;
  detail: ContributionDetailData;
  /** Deterministic 3D coordinates around center */
  position: [number, number, number];
}

export interface ImpactGraphEdge {
  fromId: string;
  toId: string;
  kind: "contribution_link" | "dimension_link";
}

export interface ImpactGraph {
  nodes: ImpactGraphNode[];
  edges: ImpactGraphEdge[];
}

function categoryForActivityType(type: CareerActivityType): ImpactNodeCategory {
  switch (type) {
    case "milestone_completed":
    case "roadmap_generated":
      return "roadmap_impact";
    case "skill_improvement":
    case "learning_activity":
    case "project_progress":
      return "skill_impact";
    default:
      return "activity";
  }
}

function kickerForActivity(event: CareerActivityEvent): string {
  switch (event.type) {
    case "resume_analyzed":
      return "Resume Analysis";
    case "ats_scan_completed":
      return "ATS Scan";
    case "milestone_completed":
      return "Roadmap Milestone";
    case "roadmap_generated":
      return "Career Roadmap";
    case "copilot_session":
      return "Copilot Session";
    case "interview_practice":
      return "Interview Practice";
    case "skill_improvement":
      return "Skill Improvement";
    case "project_progress":
      return "Project Progress";
    case "learning_activity":
      return "Learning Activity";
  }
}

function buildContributionDetail(event: CareerActivityEvent): ContributionDetailData {
  const metricText =
    event.metrics && event.metrics.length > 0
      ? event.metrics.map((m) => `${m.label}: ${m.value}`).join(" · ")
      : undefined;

  return {
    headerKicker: kickerForActivity(event).toUpperCase(),
    statusLine: `${event.source.charAt(0).toUpperCase() + event.source.slice(1)} · ${event.dateKey} · ${event.timestamp}`,
    headline: event.description || event.title,
    metricLine: metricText,
    skillImpact:
      event.skillsAffected && event.skillsAffected.length > 0
        ? event.skillsAffected.join(", ")
        : undefined,
    roadmapImpact: event.milestone || event.roadmapPhase || undefined,
    evidenceLine:
      event.evidence && event.evidence.length > 0 ? event.evidence[0] : undefined,
    careerImpact: event.impact,
    nextActionLabel: event.nextActionLabel,
    targetTab: event.targetTab,
    insightsSection: event.insightsSection,
  };
}

/**
 * Builds a 3D constellation directly representing the selected day's
 * individual contributions, plus relevant supporting dimensions for the
 * currently focused contribution.
 */
export function buildDayActivityGraph(
  dayEvents: CareerActivityEvent[],
  focusedEventId: string | null
): ImpactGraph {
  const nodes: ImpactGraphNode[] = [];
  const edges: ImpactGraphEdge[] = [];

  if (dayEvents.length === 0) {
    return { nodes, edges };
  }

  const activeEvent =
    dayEvents.find((ev) => ev.id === focusedEventId) || dayEvents[0];

  // Case 1: Single contribution on this day -> focal contribution + relevant supporting dimensions
  if (dayEvents.length === 1) {
    const ev = dayEvents[0];
    const rootPos: [number, number, number] = [0, 1.95, 0];
    nodes.push({
      id: ev.id,
      eventId: ev.id,
      isContribution: true,
      label: ev.title,
      category: categoryForActivityType(ev.type),
      categoryLabel: kickerForActivity(ev),
      activityType: ev.type,
      summary: ev.description,
      detail: buildContributionDetail(ev),
      position: rootPos,
    });

    const satellites: Omit<ImpactGraphNode, "position">[] = [];

    if (ev.metrics && ev.metrics.length > 0) {
      const m = ev.metrics[0];
      satellites.push({
        id: `${ev.id}::impact`,
        eventId: ev.id,
        isContribution: false,
        label: `${m.label}: ${m.value}`,
        category: "career_impact",
        categoryLabel: "Career Impact",
        summary: ev.impact,
        detail: {
          headerKicker: "CAREER IMPACT",
          statusLine: `${ev.title} · ${ev.dateKey}`,
          headline: `${m.label}: ${m.value}`,
          careerImpact: ev.impact,
          nextActionLabel: ev.nextActionLabel,
          targetTab: ev.targetTab,
          insightsSection: ev.insightsSection,
        },
      });
    } else {
      satellites.push({
        id: `${ev.id}::impact`,
        eventId: ev.id,
        isContribution: false,
        label: "Career Impact",
        category: "career_impact",
        categoryLabel: "Career Impact",
        summary: ev.impact,
        detail: {
          headerKicker: "CAREER IMPACT",
          statusLine: `${ev.title} · ${ev.dateKey}`,
          headline: ev.impact,
          careerImpact: ev.impact,
          nextActionLabel: ev.nextActionLabel,
          targetTab: ev.targetTab,
          insightsSection: ev.insightsSection,
        },
      });
    }

    if (ev.skillsAffected && ev.skillsAffected.length > 0) {
      const primarySkill = ev.skillsAffected[0];
      satellites.push({
        id: `${ev.id}::skill`,
        eventId: ev.id,
        isContribution: false,
        label: primarySkill,
        category: "skill_impact",
        categoryLabel: "Skill Impact",
        summary: `Reinforced via ${ev.title}`,
        detail: {
          headerKicker: "SKILL IMPACT",
          statusLine: `${ev.title} · ${ev.dateKey}`,
          headline: ev.skillsAffected.join(", "),
          skillImpact: ev.skillsAffected.join(", "),
          careerImpact: ev.impact,
          nextActionLabel: ev.nextActionLabel,
          targetTab: ev.targetTab,
          insightsSection: ev.insightsSection,
        },
      });
    }

    if (ev.milestone || ev.roadmapPhase) {
      satellites.push({
        id: `${ev.id}::roadmap`,
        eventId: ev.id,
        isContribution: false,
        label: ev.milestone || ev.roadmapPhase || "Roadmap",
        category: "roadmap_impact",
        categoryLabel: "Roadmap Impact",
        summary: ev.roadmapPhase || "Roadmap progression updated",
        detail: {
          headerKicker: "ROADMAP IMPACT",
          statusLine: `${ev.title} · ${ev.dateKey}`,
          headline: ev.milestone || ev.roadmapPhase || "Milestone updated",
          roadmapImpact: ev.roadmapPhase || ev.milestone,
          careerImpact: ev.impact,
          nextActionLabel: ev.nextActionLabel,
          targetTab: ev.targetTab,
          insightsSection: ev.insightsSection,
        },
      });
    }

    if (ev.evidence && ev.evidence.length > 0) {
      satellites.push({
        id: `${ev.id}::evidence`,
        eventId: ev.id,
        isContribution: false,
        label: "Evidence",
        category: "evidence",
        categoryLabel: "Supporting Evidence",
        summary: ev.evidence[0],
        detail: {
          headerKicker: "EVIDENCE",
          statusLine: `${ev.title} · ${ev.dateKey}`,
          headline: ev.evidence[0],
          evidenceLine: ev.evidence.join(" · "),
          careerImpact: ev.impact,
          nextActionLabel: ev.nextActionLabel,
          targetTab: ev.targetTab,
          insightsSection: ev.insightsSection,
        },
      });
    }

    const radius = 1.95;
    satellites.slice(0, 4).forEach((sat, idx, arr) => {
      const angle = (idx / arr.length) * Math.PI * 2 + Math.PI * 0.25;
      const pos: [number, number, number] = [
        Number((Math.cos(angle) * radius).toFixed(2)),
        Number((1.05 + (idx % 2) * 0.22).toFixed(2)),
        Number((Math.sin(angle) * radius * 0.72).toFixed(2)),
      ];
      nodes.push({ ...sat, position: pos });
      edges.push({ fromId: ev.id, toId: sat.id, kind: "dimension_link" });
    });

    return { nodes, edges };
  }

  // Case 2: Multiple contributions on the selected day (each contribution is a distinct primary 3D object)
  const count = dayEvents.length;
  const presetPositions: Record<number, [number, number, number][]> = {
    2: [
      [-1.35, 1.65, 0.35],
      [1.35, 1.75, -0.3],
    ],
    3: [
      [-1.75, 1.45, 0.55],
      [0, 2.05, -0.75],
      [1.75, 1.45, 0.55],
    ],
  };

  dayEvents.forEach((ev, idx) => {
    let pos: [number, number, number];
    if (presetPositions[count]?.[idx]) {
      pos = presetPositions[count][idx];
    } else {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      pos = [
        Number((Math.cos(angle) * 1.9).toFixed(2)),
        Number((1.45 + (idx % 2) * 0.4).toFixed(2)),
        Number((Math.sin(angle) * 1.35).toFixed(2)),
      ];
    }

    nodes.push({
      id: ev.id,
      eventId: ev.id,
      isContribution: true,
      label: ev.title,
      category: categoryForActivityType(ev.type),
      categoryLabel: kickerForActivity(ev),
      activityType: ev.type,
      summary: ev.description,
      detail: buildContributionDetail(ev),
      position: pos,
    });
  });

  // Connect the day's contributions into a cohesive daily activity network
  for (let i = 0; i < dayEvents.length - 1; i++) {
    edges.push({
      fromId: dayEvents[i].id,
      toId: dayEvents[i + 1].id,
      kind: "contribution_link",
    });
  }
  if (dayEvents.length >= 3) {
    edges.push({
      fromId: dayEvents[dayEvents.length - 1].id,
      toId: dayEvents[0].id,
      kind: "contribution_link",
    });
  }

  // Attach 1-2 supporting dimension satellites ONLY to the focused contribution
  const activeNode = nodes.find((n) => n.id === activeEvent.id);
  if (activeNode) {
    const [ax, ay, az] = activeNode.position;
    const dirX = ax === 0 ? 0.35 : Math.sign(ax) * 0.85;
    const dirZ = az === 0 ? 0.75 : Math.sign(az) * 0.75;

    if (activeEvent.skillsAffected && activeEvent.skillsAffected.length > 0) {
      const skillLabel = activeEvent.skillsAffected[0];
      const skillNodeId = `${activeEvent.id}::skill`;
      nodes.push({
        id: skillNodeId,
        eventId: activeEvent.id,
        isContribution: false,
        label: skillLabel,
        category: "skill_impact",
        categoryLabel: "Skill Impact",
        summary: `Linked to ${activeEvent.title}`,
        detail: {
          headerKicker: "SKILL IMPACT",
          statusLine: `${activeEvent.title} · ${activeEvent.dateKey}`,
          headline: activeEvent.skillsAffected.join(", "),
          skillImpact: activeEvent.skillsAffected.join(", "),
          careerImpact: activeEvent.impact,
          nextActionLabel: activeEvent.nextActionLabel,
          targetTab: activeEvent.targetTab,
          insightsSection: activeEvent.insightsSection,
        },
        position: [
          Number((ax + dirX * 0.95).toFixed(2)),
          Number(Math.max(0.85, ay - 0.58).toFixed(2)),
          Number((az + dirZ * 0.65).toFixed(2)),
        ],
      });
      edges.push({
        fromId: activeEvent.id,
        toId: skillNodeId,
        kind: "dimension_link",
      });
    }

    if (activeEvent.metrics && activeEvent.metrics.length > 0) {
      const m = activeEvent.metrics[0];
      const metricNodeId = `${activeEvent.id}::metric`;
      nodes.push({
        id: metricNodeId,
        eventId: activeEvent.id,
        isContribution: false,
        label: `${m.label}: ${m.value}`,
        category: "career_impact",
        categoryLabel: "Career Impact",
        summary: activeEvent.impact,
        detail: {
          headerKicker: "CAREER IMPACT",
          statusLine: `${activeEvent.title} · ${activeEvent.dateKey}`,
          headline: `${m.label}: ${m.value}`,
          careerImpact: activeEvent.impact,
          evidenceLine: activeEvent.evidence?.[0],
          nextActionLabel: activeEvent.nextActionLabel,
          targetTab: activeEvent.targetTab,
          insightsSection: activeEvent.insightsSection,
        },
        position: [
          Number((ax - dirX * 0.65).toFixed(2)),
          Number(Math.max(0.85, ay - 0.65).toFixed(2)),
          Number((az + (dirZ > 0 ? 0.85 : -0.85)).toFixed(2)),
        ],
      });
      edges.push({
        fromId: activeEvent.id,
        toId: metricNodeId,
        kind: "dimension_link",
      });
    }
  }

  return { nodes, edges };
}
