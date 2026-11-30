import { RoadmapCompetencyAssessment, ResumeAnalysisResult, SkillGap } from "../types";

export interface DeterministicResumeReport {
  wordCount: number;
  lineCount: number;
  bulletCount: number;
  quantifiedBulletCount: number;
  detectedSections: string[];
  missingSections: string[];
  keywordCoverage: {
    matchedInText: string[];
    stillMissing: string[];
  };
}

const SECTION_PATTERNS: { label: string; regex: RegExp }[] = [
  {
    label: "Experience",
    regex: /(^|\n)\s*(experience|work\s+history|employment|career\s+history)\b/i,
  },
  {
    label: "Skills",
    regex: /(^|\n)\s*(skills|technical\s+skills|core\s+competencies|technologies)\b/i,
  },
  {
    label: "Education",
    regex: /(^|\n)\s*(education|academic|university|degree)\b/i,
  },
  {
    label: "Projects",
    regex: /(^|\n)\s*(projects|selected\s+projects|portfolio)\b/i,
  },
];

export function analyzeResumeDeterministically(
  resumeText: string,
  flaggedKeywords: string[] = []
): DeterministicResumeReport {
  const trimmed = resumeText.trim();
  if (!trimmed) {
    return {
      wordCount: 0,
      lineCount: 0,
      bulletCount: 0,
      quantifiedBulletCount: 0,
      detectedSections: [],
      missingSections: ["Experience", "Skills", "Education"],
      keywordCoverage: {
        matchedInText: [],
        stillMissing: flaggedKeywords,
      },
    };
  }

  const lines = trimmed.split(/\r?\n/);
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const bullets = lines
    .map((l) => l.trim())
    .filter((l) => l.startsWith("- ") || l.startsWith("* ") || l.startsWith("• "))
    .map((l) => l.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);

  const quantifiedBulletCount = bullets.filter((b) =>
    /(\d+%|\$\d+|\d+\s*(ms|s|x|k|m|users|requests|req\/s|engineers|teams|clients|hours|days|months)|\b\d{2,}\b)/i.test(
      b
    )
  ).length;

  const detectedSections = SECTION_PATTERNS.filter((s) => s.regex.test(trimmed)).map(
    (s) => s.label
  );
  const coreSections = ["Experience", "Skills", "Education"];
  const missingSections = coreSections.filter((s) => !detectedSections.includes(s));

  const lowerText = trimmed.toLowerCase();
  const matchedInText: string[] = [];
  const stillMissing: string[] = [];

  for (const kw of flaggedKeywords) {
    const normalized = kw.trim().toLowerCase();
    if (!normalized) continue;
    if (lowerText.includes(normalized)) {
      matchedInText.push(kw);
    } else {
      stillMissing.push(kw);
    }
  }

  return {
    wordCount,
    lineCount: lines.length,
    bulletCount: bullets.length,
    quantifiedBulletCount,
    detectedSections,
    missingSections,
    keywordCoverage: {
      matchedInText,
      stillMissing,
    },
  };
}

export function deriveSkillEvidenceFromWorkspace(params: {
  hasScannedResume: boolean;
  analysisResult: ResumeAnalysisResult | null;
  competencyAreas?: RoadmapCompetencyAssessment[];
  resumeText: string;
}): SkillGap[] {
  const { hasScannedResume, analysisResult, competencyAreas, resumeText } = params;

  if (competencyAreas && competencyAreas.length > 0) {
    const activeAreas = competencyAreas.filter((area) => area.status !== "not_required");
    if (activeAreas.length >= 3) {
      return activeAreas.slice(0, 6).map((area) => ({
        name: area.competency,
        userScore:
          area.status === "demonstrated" ? 88 : area.status === "partial" ? 55 : 24,
        marketDemand:
          area.relevance === "core" ? 90 : area.relevance === "supporting" ? 76 : 64,
        priority: area.priority,
      }));
    }
  }

  if (hasScannedResume && analysisResult) {
    const lowerResume = resumeText.toLowerCase();
    const axes: SkillGap[] = [];
    const seen = new Set<string>();

    for (const skill of analysisResult.recommendedSkills) {
      const key = skill.name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const mentioned = lowerResume.includes(key);
      axes.push({
        name: skill.name,
        userScore: mentioned
          ? 64
          : skill.priority === "High"
          ? 28
          : skill.priority === "Med"
          ? 48
          : 66,
        marketDemand:
          skill.priority === "High" ? 90 : skill.priority === "Med" ? 80 : 70,
        priority: skill.priority,
      });
    }

    for (const kw of analysisResult.atsKeywords) {
      if (axes.length >= 5) break;
      const key = kw.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const mentioned = lowerResume.includes(key);
      axes.push({
        name: kw,
        userScore: mentioned ? 78 : 26,
        marketDemand: 85,
        priority: mentioned ? "Low" : "High",
      });
    }

    if (axes.length < 3) {
      axes.push(
        {
          name: "Role Keyword Match",
          userScore: analysisResult.matchScore,
          marketDemand: 85,
          priority: analysisResult.matchScore < 65 ? "High" : "Med",
        },
        {
          name: "Formatting & Impact",
          userScore: analysisResult.strengthScore,
          marketDemand: 85,
          priority: analysisResult.strengthScore < 70 ? "Med" : "Low",
        }
      );
    }

    return axes.slice(0, 6);
  }

  return [];
}
