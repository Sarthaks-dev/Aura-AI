/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum ActiveTab {
  EXPLORE = "Explore",
  RESUME = "Resume",
  COPILOT = "Copilot",
  INSIGHTS = "Insights",
}

export interface MessageModelMeta {
  modelUsed: GeminiModelId;
  requestedModel: CopilotModelSelection;
  fallbackUsed: boolean;
}

export interface Message {
  id: string;
  sender: "user" | "assistant";
  text: string;
  timestamp: string;
  modelMeta?: MessageModelMeta;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: Message[];
  created: string;
}

export interface SkillGap {
  name: string;
  userScore: number; // 0 - 100
  marketDemand: number; // 0 - 100
  priority: "High" | "Med" | "Low";
}

export type RoadmapCompetencyStatus = "demonstrated" | "partial" | "gap" | "not_required";

export interface RoadmapCompetencyAssessment {
  competency: string;
  relevance: "core" | "supporting" | "contextual";
  status: RoadmapCompetencyStatus;
  priority: "High" | "Med" | "Low";
  currentEvidence: string;
  gap: string;
  whyItMatters: string;
  recommendedAction: string;
  expectedOutcome: string;
  levelExpectation?: string;
  dependencies?: string[];
}

export interface RoadmapStep {
  id: string;
  title: string;
  role: string;
  status: "active" | "locked" | "completed";
  duration: string;
  description: string;
  milestones: string[];
  competency?: string;
  priority?: "High" | "Med" | "Low";
  currentEvidence?: string;
  gap?: string;
  whyItMatters?: string;
  expectedOutcome?: string;
  difficultyLevel?: string;
  dependencies?: string[];
}

export interface RoadmapMetadata {
  targetRole: string;
  targetCompany?: string;
  targetLevel?: string;
  overallReadiness: string;
  competencyAreas: RoadmapCompetencyAssessment[];
  completedWorkSummary?: string;
  generatedAt: string;
}

export interface RoadmapInsufficientEvidence {
  message: string;
  missingEvidence: string[];
}

export interface ResumeData {
  text: string;
  targetRole: string;
  targetCompany: string;
}

export interface ResumeAnalysisResult {
  matchScore: number;
  strengthScore: number;
  atsKeywords: string[];
  suggestedBulletPoints: string[];
  recommendedSkills: { name: string; priority: "High" | "Med" | "Low" }[];
  feedback: string;
}

export type AppMode = "landing" | "workspace";

export type CareerActivityType =
  | "resume_analyzed"
  | "ats_scan_completed"
  | "roadmap_generated"
  | "milestone_completed"
  | "copilot_session"
  | "skill_improvement"
  | "interview_practice"
  | "project_progress"
  | "learning_activity";

export type CareerActivitySource = "resume" | "roadmap" | "copilot" | "insights";

export interface CareerActivityMetric {
  label: string;
  value: string;
}

export interface CareerActivityEvent {
  id: string;
  /** Local calendar date key YYYY-MM-DD */
  dateKey: string;
  timestamp: string;
  type: CareerActivityType;
  title: string;
  description: string;
  /** Contribution intensity 1..4 derived from real action weight */
  intensity: 1 | 2 | 3 | 4;
  source: CareerActivitySource;
  skillsAffected?: string[];
  roadmapPhase?: string;
  milestone?: string;
  metrics?: CareerActivityMetric[];
  evidence?: string[];
  impact: string;
  nextActionLabel?: string;
  targetTab: ActiveTab;
  insightsSection?: "radar" | "roadmap";
}

export interface ScanSnapshot {
  id: string;
  dateKey: string;
  timestamp: string;
  targetRole: string;
  targetCompany: string;
  matchScore: number;
  strengthScore: number;
  keywordCount: number;
  gapCount: number;
}

export interface CareerTargetProfile {
  id: string;
  targetRole: string;
  targetCompany: string;
  experienceLevel?: string;
  savedAt: string;
}

export type GeminiModelId =
  | "gemini-3.8-flash"
  | "gemini-3.6-flash"
  | "gemini-3.1-flash-lite"
  | "gemini-2.5-flash";

export type CopilotModelSelection = "auto" | GeminiModelId;

export type ModelAvailabilityStatus =
  | "available"
  | "warning"
  | "rate_limited"
  | "unavailable"
  | "not_checked";

export type FeatureKey =
  | "resume_ats"
  | "career_roadmap"
  | "skill_intelligence"
  | "copilot"
  | "lightweight_ai";

export interface ModelStatusSnapshot {
  id: GeminiModelId;
  label: string;
  description: string;
  status: ModelAvailabilityStatus;
  statusReason?: string;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastErrorAt?: string;
}

export interface CopilotModelOption {
  id: CopilotModelSelection;
  label: string;
  description: string;
  isAuto: boolean;
  status: ModelAvailabilityStatus;
  statusReason?: string;
}

export interface ModelsStatusResponse {
  defaultCopilotModel: CopilotModelSelection;
  autoFallbackOrder: GeminiModelId[];
  featureAssignments: Record<FeatureKey, CopilotModelSelection>;
  copilotOptions: CopilotModelOption[];
  models: ModelStatusSnapshot[];
}

