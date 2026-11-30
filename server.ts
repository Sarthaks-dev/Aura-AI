import express, { Request, Response, NextFunction } from "express";
import path from "path";
import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentResponse } from "@google/genai";
import dotenv from "dotenv";
import {
  classifyModelError,
  executeWithModelPolicy,
  extractUpstreamErrorDetails,
  getModelsStatusSnapshot,
  parseCopilotModelSelection,
} from "./server/geminiModelManager.ts";
import type { CopilotModelSelection } from "./src/types.ts";

dotenv.config();

const app = express();
app.use(express.json({ limit: "1mb" }));

// Handle malformed JSON request bodies cleanly
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON in request body." });
  }
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request payload exceeds the 1MB limit." });
  }
  return next(err);
});

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

class MissingApiKeyError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not configured on the server.");
    this.name = "MissingApiKeyError";
  }
}

class UpstreamModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamModelError";
  }
}

class TimeoutError extends Error {
  constructor(message = "The AI request took too long to complete.") {
    super(message);
    this.name = "TimeoutError";
  }
}

const GEMINI_REQUEST_TIMEOUT_MS = 30000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireNonEmptyString(value: unknown, fieldName: string, maxLength: number): string {
  if (typeof value !== "string") {
    throw new ValidationError(`"${fieldName}" must be a string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new ValidationError(`"${fieldName}" cannot be empty.`);
  }
  if (trimmed.length > maxLength) {
    throw new ValidationError(`"${fieldName}" exceeds maximum length of ${maxLength} characters.`);
  }
  return trimmed;
}

function stripMarkdownCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function parseGeminiJson<T>(
  rawText: string | undefined,
  validate: (parsed: unknown) => T,
  label: string
): T {
  if (typeof rawText !== "string" || !rawText.trim()) {
    throw new UpstreamModelError(`Gemini returned an empty response for ${label}.`);
  }

  const cleaned = stripMarkdownCodeFence(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new UpstreamModelError(`Gemini returned malformed JSON for ${label}.`);
  }

  return validate(parsed);
}

function extractVisibleChatText(response: GenerateContentResponse): string {
  const directText = response.text?.trim();
  if (directText) {
    return directText;
  }

  for (const candidate of response.candidates ?? []) {
    const parts = candidate.content?.parts ?? [];
    const visible = parts
      .filter((part) => typeof part.text === "string" && part.thought !== true)
      .map((part) => part.text as string)
      .join("")
      .trim();
    if (visible) {
      return visible;
    }
  }

  return "";
}

function isRetryableGeminiError(error: unknown): boolean {
  if (error instanceof TimeoutError || error instanceof UpstreamModelError) {
    return false;
  }
  return classifyModelError(error).isRetryableTransient;
}

function classifyRouteError(error: unknown) {
  return classifyModelError(error, {
    isTimeout: error instanceof TimeoutError,
    isValidation: error instanceof ValidationError,
    isUpstreamResponseInvalid: error instanceof UpstreamModelError,
  });
}

async function withTimeout<T>(operation: Promise<T>, timeoutMs = GEMINI_REQUEST_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new TimeoutError()), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

async function withGeminiRetry<T>(
  operation: () => Promise<T>,
  options?: { maxRetries?: number; totalTimeoutMs?: number }
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 1;
  const deadlineMs = Date.now() + (options?.totalTimeoutMs ?? GEMINI_REQUEST_TIMEOUT_MS);
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) {
      throw new TimeoutError();
    }
    try {
      return await withTimeout(operation(), remainingMs);
    } catch (error) {
      lastError = error;
      const delayMs = 600 * (attempt + 1);
      if (
        attempt < maxRetries &&
        isRetryableGeminiError(error) &&
        deadlineMs - Date.now() > delayMs + 1000
      ) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function handleApiError(
  res: Response,
  error: unknown,
  routeName: string,
  options?: { requestedModel?: CopilotModelSelection }
) {
  if (error instanceof ValidationError) {
    return res.status(400).json({ error: error.message });
  }
  if (error instanceof MissingApiKeyError) {
    console.warn(`[${routeName}] Missing server GEMINI_API_KEY`);
    return res.status(503).json({
      error: "AI service is temporarily unavailable. Please try again shortly.",
    });
  }
  if (error instanceof TimeoutError) {
    console.warn(`[${routeName}] Request timed out after ${GEMINI_REQUEST_TIMEOUT_MS}ms`);
    return res.status(504).json({
      error: "The AI request took too long to complete. Please try again.",
    });
  }
  if (error instanceof UpstreamModelError) {
    console.warn(`[${routeName}] Invalid AI response structure: ${error.message}`);
    return res.status(502).json({
      error: "We couldn't process the AI response. Please try again.",
    });
  }

  const { status, apiStatus, message, isDailyQuota } = extractUpstreamErrorDetails(error);
  const isManualSelection =
    options?.requestedModel !== undefined && options.requestedModel !== "auto";

  if (status === 400 || apiStatus === "INVALID_ARGUMENT" || message.includes("API_KEY_INVALID")) {
    console.warn(`[${routeName}] Upstream rejected request/credentials (400)`);
    return res.status(503).json({
      error: "AI service is temporarily unavailable. Please try again shortly.",
    });
  }
  if (status === 403 || apiStatus === "PERMISSION_DENIED" || message.includes("PERMISSION_DENIED")) {
    console.warn(`[${routeName}] Upstream permission denied (403)`);
    return res.status(503).json({
      error: "AI service is temporarily unavailable. Please try again shortly.",
    });
  }
  if (status === 404 || apiStatus === "NOT_FOUND" || message.includes("NOT_FOUND")) {
    console.warn(
      `[${routeName}] Requested model unavailable (404)${isManualSelection ? ` [manual=${options?.requestedModel}]` : ""}`
    );
    return res.status(503).json({
      error: isManualSelection
        ? "The selected Gemini model is unavailable in this environment. Switch to Auto or choose another model."
        : "AI service is temporarily unavailable. Please try again shortly.",
    });
  }
  if (status === 429 || apiStatus === "RESOURCE_EXHAUSTED" || message.includes("RESOURCE_EXHAUSTED")) {
    console.warn(
      `[${routeName}] Upstream quota/rate limit (429): ${isDailyQuota ? "daily quota exhausted" : "rate limit"}${isManualSelection ? ` [manual=${options?.requestedModel}]` : ""}`
    );
    return res.status(429).json({
      error: isManualSelection
        ? "The selected Gemini model is temporarily limited. Switch to Auto or try another model."
        : "AI service is temporarily unavailable. Please try again later.",
    });
  }
  if (status === 504 || apiStatus === "DEADLINE_EXCEEDED" || message.toLowerCase().includes("etimedout")) {
    console.warn(`[${routeName}] Upstream deadline exceeded (504)`);
    return res.status(504).json({
      error: "The AI request took too long to complete. Please try again.",
    });
  }

  console.warn(`[${routeName}] Upstream failure (${status ?? apiStatus ?? "unknown"})`);
  return res.status(status && status >= 500 && status <= 599 ? status : 502).json({
    error: "AI service is temporarily unavailable. Please try again shortly.",
  });
}

// Initialize Gemini client lazily to prevent crashing on startup if the key is missing
let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new MissingApiKeyError();
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
        retryOptions: {
          attempts: 1,
        },
      },
    });
  }
  return aiClient;
}

// -------------------------------------------------------------
// API Endpoints
// -------------------------------------------------------------

// Model policy & live availability metadata (no secrets or raw upstream errors)
app.get("/api/health", (_req: Request, res: Response) => {
  res.status(200).json({ status: "ok" });
});

app.get("/api/models/status", (_req: Request, res: Response) => {
  res.json(getModelsStatusSnapshot());
});

// Career Copilot Chat Endpoint
app.post("/api/chat", async (req: Request, res: Response) => {
  let requestedModel: CopilotModelSelection = "auto";
  try {
    if (!isPlainObject(req.body)) {
      throw new ValidationError("Request body must be a JSON object.");
    }

    const parsedModel = parseCopilotModelSelection(req.body.model);
    if ("error" in parsedModel) {
      throw new ValidationError(parsedModel.error);
    }
    requestedModel = parsedModel.selection;

    const { messages, context } = req.body;

    if (!Array.isArray(messages) || messages.length === 0) {
      throw new ValidationError('"messages" must be a non-empty array.');
    }
    if (messages.length > 50) {
      throw new ValidationError('"messages" cannot exceed 50 items.');
    }

    const validatedMessages = messages.map((m, idx) => {
      if (!isPlainObject(m)) {
        throw new ValidationError(`messages[${idx}] must be an object.`);
      }
      if (m.sender !== "user" && m.sender !== "assistant") {
        throw new ValidationError(`messages[${idx}].sender must be "user" or "assistant".`);
      }
      const text = requireNonEmptyString(m.text, `messages[${idx}].text`, 10000);
      return {
        role: m.sender === "user" ? ("user" as const) : ("model" as const),
        parts: [{ text }],
      };
    });

    if (!validatedMessages.some((m) => m.role === "user")) {
      throw new ValidationError('At least one message with sender "user" is required.');
    }

    let safeContext: Record<string, unknown> = {};
    if (context !== undefined) {
      if (!isPlainObject(context)) {
        throw new ValidationError('"context" must be a JSON object when provided.');
      }

      const sanitizedMissingSkills = Array.isArray(context.missingSkills)
        ? context.missingSkills
            .filter(
              (item): item is { name: string; priority: "High" | "Med" | "Low" } =>
                isPlainObject(item) &&
                typeof item.name === "string" &&
                item.name.trim().length > 0 &&
                (item.priority === "High" || item.priority === "Med" || item.priority === "Low")
            )
            .slice(0, 15)
            .map((item) => ({
              name: item.name.trim().slice(0, 80),
              priority: item.priority,
            }))
        : undefined;

      const sanitizedKeywords = Array.isArray(context.missingKeywords)
        ? context.missingKeywords
            .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
            .slice(0, 15)
            .map((k) => k.trim().slice(0, 80))
        : undefined;

      const sanitizedSuggestedBullets = Array.isArray(context.atsSuggestedBullets)
        ? context.atsSuggestedBullets
            .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
            .slice(0, 5)
            .map((b) => b.trim().slice(0, 350))
        : undefined;

      const sanitizedCompetencyEvidence = Array.isArray(context.competencyEvidence)
        ? context.competencyEvidence
            .filter(
              (item): item is {
                competency: string;
                status: "demonstrated" | "partial" | "gap" | "not_required";
                currentEvidence: string;
              } =>
                isPlainObject(item) &&
                typeof item.competency === "string" &&
                item.competency.trim().length > 0 &&
                (item.status === "demonstrated" ||
                  item.status === "partial" ||
                  item.status === "gap" ||
                  item.status === "not_required") &&
                typeof item.currentEvidence === "string"
            )
            .slice(0, 10)
            .map((item) => ({
              competency: item.competency.trim().slice(0, 100),
              status: item.status,
              currentEvidence: item.currentEvidence.trim().slice(0, 240),
            }))
        : undefined;

      const sanitizedRoadmapProgress =
        isPlainObject(context.roadmapProgress) &&
        typeof context.roadmapProgress.completedMilestones === "number" &&
        Number.isFinite(context.roadmapProgress.completedMilestones) &&
        typeof context.roadmapProgress.totalMilestones === "number" &&
        Number.isFinite(context.roadmapProgress.totalMilestones)
          ? {
              completedMilestones: Math.max(0, Math.round(context.roadmapProgress.completedMilestones)),
              totalMilestones: Math.max(0, Math.round(context.roadmapProgress.totalMilestones)),
              ...(typeof context.roadmapProgress.nextMilestone === "string" &&
              context.roadmapProgress.nextMilestone.trim()
                ? { nextMilestone: context.roadmapProgress.nextMilestone.trim().slice(0, 200) }
                : {}),
            }
          : undefined;

      const hasScanned =
        typeof context.hasScannedResume === "boolean" ? context.hasScannedResume : false;

      safeContext = {
        hasScannedResume: hasScanned,
        ...(hasScanned &&
        typeof context.atsMatchScore === "number" &&
        Number.isFinite(context.atsMatchScore)
          ? { atsMatchScore: Math.max(0, Math.min(100, Math.round(context.atsMatchScore))) }
          : {}),
        ...(hasScanned &&
        typeof context.resumeStrength === "number" &&
        Number.isFinite(context.resumeStrength)
          ? { resumeStrength: Math.max(0, Math.min(100, Math.round(context.resumeStrength))) }
          : {}),
        ...(hasScanned && sanitizedKeywords && sanitizedKeywords.length > 0
          ? { missingKeywords: sanitizedKeywords }
          : {}),
        ...(hasScanned &&
        typeof context.atsFeedback === "string" &&
        context.atsFeedback.trim()
          ? { atsFeedback: context.atsFeedback.trim().slice(0, 1000) }
          : {}),
        ...(hasScanned && sanitizedSuggestedBullets && sanitizedSuggestedBullets.length > 0
          ? { atsSuggestedBullets: sanitizedSuggestedBullets }
          : {}),
        ...(sanitizedMissingSkills ? { missingSkills: sanitizedMissingSkills } : {}),
        ...(sanitizedCompetencyEvidence && sanitizedCompetencyEvidence.length > 0
          ? { competencyEvidence: sanitizedCompetencyEvidence }
          : {}),
        ...(typeof context.targetRole === "string" && context.targetRole.trim()
          ? { targetRole: context.targetRole.trim().slice(0, 160) }
          : {}),
        ...(typeof context.targetCompany === "string" && context.targetCompany.trim()
          ? { targetCompany: context.targetCompany.trim().slice(0, 160) }
          : {}),
        ...(typeof context.experienceLevel === "string" && context.experienceLevel.trim()
          ? { experienceLevel: context.experienceLevel.trim().slice(0, 80) }
          : {}),
        ...(sanitizedRoadmapProgress ? { roadmapProgress: sanitizedRoadmapProgress } : {}),
        ...(typeof context.resumeExcerpt === "string" && context.resumeExcerpt.trim()
          ? { resumeExcerpt: context.resumeExcerpt.trim().slice(0, 2500) }
          : {}),
        ...(typeof context.activeTab === "string" && context.activeTab.trim()
          ? { activeTab: context.activeTab.trim().slice(0, 40) }
          : {}),
      };
    }

    const ai = getAiClient();

    const systemInstruction = `You are Aura AI, an executive career intelligence copilot for software engineers, product managers, and designers.

RESPONSE STRUCTURE & READABILITY RULES:
1. Direct answer first: Open immediately with 1-3 crisp sentences giving the main takeaway. Never start with filler openings like "Great question!", "Absolutely!", "Sure!", or "Let's dive in".
2. Scannable hierarchy:
   - Keep paragraphs to 2-4 short sentences in plain, direct language without hype or buzzwords.
   - When evaluating the user's status or strategy, include a **Current position** bullet list summarizing verified workspace context (actual ATS match score, resume strength, target role/company, verified demonstrated skills from resumeExcerpt, and flagged ATS gaps/weaknesses).
   - Present actionable guidance as numbered recommendations (1., 2., 3.) using consistent priority labels: **High Priority**, **Medium Priority**, or **Lower Priority**, and include explicit **Evidence / reasoning** tied directly to the ATS scan or resume text.
   - Keep bullet lists concise (3-6 items, 1 sentence per bullet, at most 2 indentation levels).
   - Use Markdown tables only when comparing options, timelines, or skill priorities side-by-side.
   - Never output horizontal separator lines (---, ***, or escaped \\---) anywhere in the response, and never bold full sentences.
3. Evidence-safe X-Y-Z resume rewrite formatting (when bullet rewrites are helpful):
   - Always base any rewrite on an actual bullet or experience line present in resumeExcerpt (or clearly state when no matching bullet exists in resumeExcerpt).
   - Separate current vs suggested phrasing cleanly using blockquotes (>):
     **Current style**
     > [Quote or accurately summarize only what is present in resumeExcerpt]
     **Stronger version — only if accurate**
     > [Improve verb strength and X-Y-Z clarity using ONLY actions, technologies, tools, and features explicitly present in resumeExcerpt. NEVER inject missing keywords or unverified tools/mechanisms (such as TypeScript, Jest, JWT, Docker, or CI/CD) into a rewrite of an existing project if they are absent from resumeExcerpt. Never invent numbers. If an exact metric is genuinely unavailable in resumeExcerpt, keep placeholders such as [X%], [Y], [Z], [N ms], [N users], or [metric] clearly as template slots.]
   - Whenever placeholders appear, explicitly label the rewrite as a template and state: "Replace any bracketed placeholder ([X], [Y], [Z], [metric]) only with a real, verifiable figure from your own work—never keep or treat placeholders as completed achievements."
   - Never present placeholder tokens ([N], [X], [Y], [Z], [metric], etc.) as if they were real achievements or literal facts.
4. Factual integrity & evidence classification (mandatory):
   - Treat the verified context JSON below (atsMatchScore, resumeStrength, missingKeywords, missingSkills, atsFeedback, atsSuggestedBullets, competencyEvidence, resumeExcerpt, targetRole, targetCompany, roadmapProgress) as the SOLE verified source of truth.
   - Use ONLY the actual ATS score, missing keywords, detected weaknesses (atsFeedback), and projects, skills, and experience actually present in resumeExcerpt or safeContext.
   - NEVER invent experience, metrics, users, latency, architecture scale, production impact, employers, projects, implementation details (e.g., JWT if only "user authentication" is stated), or technologies absent from resumeExcerpt and safeContext.
   - NEVER make unsupported external or company-specific claims about what a company or ATS scanner prioritizes, screens for most, or requires (for example, NEVER say "this is the most frequent technical filter for [Company] engineers" or claim inside knowledge of a company's hiring rubric) unless that fact is explicitly provided in safeContext. Instead, anchor every claim directly in the actual scan evidence (e.g., "Your ATS scan currently flags TypeScript as a High-priority gap" or "TypeScript appears in your missing ATS keywords and is not yet evidenced in your resume").
   - When recommending or referencing a technology or skill, explicitly distinguish its status in the verified evidence:
     - **Already demonstrated in your resume**: explicitly evidenced in resumeExcerpt (or competencyEvidence status "demonstrated")
     - **Partially demonstrated**: mentioned or adjacent in resumeExcerpt without clear depth/outcomes (or competencyEvidence status "partial")
     - **Missing from your ATS evidence**: flagged in missingKeywords, missingSkills, or atsFeedback and absent from resumeExcerpt
     - **Recommended to learn / add**: target skill to build or demonstrate going forward (only recommend adding it to the resume AFTER the user actually builds and verifies that work)
   - NEVER imply the user already has experience with a flagged technology merely because it appears in missingKeywords or missingSkills.
   - If hasScannedResume is false, state clearly that an ATS scan has not been run yet and do NOT quote or invent an ATS or resume score.
5. Depth & closing:
   - Scale response length to the question: short and focused for simple questions; structured sections for resume reviews, skill gap plans, interview prep, or roadmap guidance.
   - End substantive advice with a clear closing section:
     ### Recommended next step
     Followed by 1-2 concrete sentences naming the highest-leverage next action.

Verified user career context: ${JSON.stringify(safeContext)}`;

    const execution = await executeWithModelPolicy({
      feature: "copilot",
      routeName: "/api/chat",
      requestedModel,
      classifyError: classifyRouteError,
      runWithModel: async (modelDef, execContext) => {
        const config: {
          systemInstruction: string;
          thinkingConfig?: { thinkingLevel: ThinkingLevel };
        } = {
          systemInstruction,
        };

        if (modelDef.supportsThinkingLevel) {
          config.thinkingConfig = {
            thinkingLevel:
              modelDef.thinkingLevel === "MINIMAL"
                ? ThinkingLevel.MINIMAL
                : ThinkingLevel.LOW,
          };
        }

        const response = await withGeminiRetry(
          () =>
            ai.models.generateContent({
              model: modelDef.id,
              contents: validatedMessages,
              config,
            }),
          {
            maxRetries: execContext.mode === "auto" ? 0 : 1,
            totalTimeoutMs: execContext.remainingMs,
          }
        );

        const botReply = extractVisibleChatText(response);
        if (!botReply) {
          const finishReason = response.candidates?.[0]?.finishReason;
          const blockReason = response.promptFeedback?.blockReason;
          console.warn(
            `[/api/chat] Empty visible reply from ${modelDef.id} (finishReason=${finishReason ?? "none"}, blockReason=${blockReason ?? "none"})`
          );
          throw new UpstreamModelError("Gemini returned an empty reply for chat.");
        }

        return botReply;
      },
    });

    res.json({
      text: execution.result,
      modelUsed: execution.modelUsed,
      requestedModel: execution.requestedModel,
      fallbackUsed: execution.fallbackUsed,
    });
  } catch (error) {
    handleApiError(res, error, "/api/chat", { requestedModel });
  }
});

// Resume ATS Analysis & Optimization Endpoint
app.post("/api/analyze-resume", async (req: Request, res: Response) => {
  try {
    if (!isPlainObject(req.body)) {
      throw new ValidationError("Request body must be a JSON object.");
    }

    const resumeText = requireNonEmptyString(req.body.resumeText, "resumeText", 50000);
    const targetRole = requireNonEmptyString(req.body.targetRole, "targetRole", 200);
    const targetCompany = requireNonEmptyString(req.body.targetCompany, "targetCompany", 200);

    const ai = getAiClient();

    const prompt = `Analyze the following resume text for a candidate aiming to transition into a "${targetRole}" position at "${targetCompany}".
    
    Resume Text:
    """
    ${resumeText}
    """
    
    Perform a complete ATS scan, calculate realistic scores, find critical missing keywords for this target role, draft 3 highly optimized metrics-driven bullet points for their experience, recommend 3 top skills they should acquire (prioritized), and provide strategic feedback.`;

    const execution = await executeWithModelPolicy({
      feature: "resume_ats",
      routeName: "/api/analyze-resume",
      classifyError: classifyRouteError,
      runWithModel: async (modelDef, execContext) => {
        const response = await withGeminiRetry(
          () =>
            ai.models.generateContent({
              model: modelDef.id,
              contents: prompt,
              config: {
              systemInstruction:
                "You are an elite corporate technical recruiter and ATS specialist. Extract structural insight from resumes.",
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  matchScore: {
                    type: Type.INTEGER,
                    description:
                      "Estimated ATS match percentage (0 to 100) based on target company/role keywords.",
                  },
                  strengthScore: {
                    type: Type.INTEGER,
                    description:
                      "Overall resume formatting, depth, and achievement score (0 to 100).",
                  },
                  atsKeywords: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description:
                      "List of 4-6 critical ATS keywords or technologies missing or underrepresented.",
                  },
                  suggestedBulletPoints: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description:
                      "3 highly polished bullet points rewriting parts of their experience to be metric-driven (X-Y-Z formula).",
                  },
                  recommendedSkills: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        priority: {
                          type: Type.STRING,
                          format: "enum",
                          enum: ["High", "Med", "Low"],
                          description: "Must be 'High', 'Med', or 'Low'",
                        },
                      },
                      required: ["name", "priority"],
                    },
                    description: "3 key technical skills the user should add to bridge the career gap.",
                  },
                  feedback: {
                    type: Type.STRING,
                    description:
                      "Actionable, 2-3 sentence recruiter assessment of the layout, achievements, and impact.",
                  },
                },
                required: [
                  "matchScore",
                  "strengthScore",
                  "atsKeywords",
                  "suggestedBulletPoints",
                  "recommendedSkills",
                  "feedback",
                ],
              },
            },
          }),
          {
            maxRetries: execContext.mode === "auto" ? 0 : 1,
            totalTimeoutMs: execContext.remainingMs,
          }
        );

        return parseGeminiJson(
          response.text,
          (parsed) => {
            if (!isPlainObject(parsed)) {
              throw new UpstreamModelError("Gemini resume analysis response was not a JSON object.");
            }

            const {
              matchScore,
              strengthScore,
              atsKeywords,
              suggestedBulletPoints,
              recommendedSkills,
              feedback,
            } = parsed;

            if (
              typeof matchScore !== "number" ||
              !Number.isFinite(matchScore) ||
              typeof strengthScore !== "number" ||
              !Number.isFinite(strengthScore)
            ) {
              throw new UpstreamModelError("Gemini resume analysis returned invalid numeric scores.");
            }

            if (
              !Array.isArray(atsKeywords) ||
              !atsKeywords.every((k) => typeof k === "string" && k.trim().length > 0)
            ) {
              throw new UpstreamModelError("Gemini resume analysis returned invalid atsKeywords.");
            }

            if (
              !Array.isArray(suggestedBulletPoints) ||
              !suggestedBulletPoints.every((b) => typeof b === "string" && b.trim().length > 0)
            ) {
              throw new UpstreamModelError(
                "Gemini resume analysis returned invalid suggestedBulletPoints."
              );
            }

            if (
              !Array.isArray(recommendedSkills) ||
              !recommendedSkills.every(
                (s) =>
                  isPlainObject(s) &&
                  typeof s.name === "string" &&
                  s.name.trim().length > 0 &&
                  (s.priority === "High" || s.priority === "Med" || s.priority === "Low")
              )
            ) {
              throw new UpstreamModelError(
                "Gemini resume analysis returned invalid recommendedSkills."
              );
            }

            if (typeof feedback !== "string" || !feedback.trim()) {
              throw new UpstreamModelError("Gemini resume analysis returned empty feedback.");
            }

            return {
              matchScore: Math.max(0, Math.min(100, Math.round(matchScore))),
              strengthScore: Math.max(0, Math.min(100, Math.round(strengthScore))),
              atsKeywords: atsKeywords.map((k) => k.trim()),
              suggestedBulletPoints: suggestedBulletPoints.map((b) => b.trim()),
              recommendedSkills: recommendedSkills.map((s) => ({
                name: (s.name as string).trim(),
                priority: s.priority as "High" | "Med" | "Low",
              })),
              feedback: feedback.trim(),
            };
          },
          "resume analysis"
        );
      },
    });

    res.json(execution.result);
  } catch (error) {
    handleApiError(res, error, "/api/analyze-resume");
  }
});

// Dynamic Roadmap Creator (Evidence- & Target-Driven)
app.post("/api/roadmap", async (req: Request, res: Response) => {
  try {
    if (!isPlainObject(req.body)) {
      throw new ValidationError("Request body must be a JSON object.");
    }

    const targetRole = requireNonEmptyString(req.body.targetRole, "targetRole", 200);

    const currentRole =
      typeof req.body.currentRole === "string"
        ? req.body.currentRole.trim().slice(0, 200)
        : "";
    const targetCompany =
      typeof req.body.targetCompany === "string"
        ? req.body.targetCompany.trim().slice(0, 200)
        : "";
    const experienceLevel =
      typeof req.body.experienceLevel === "string"
        ? req.body.experienceLevel.trim().slice(0, 120)
        : "";
    const resumeText =
      typeof req.body.resumeText === "string"
        ? req.body.resumeText.trim().slice(0, 50000)
        : "";
    const hasScannedResume =
      typeof req.body.hasScannedResume === "boolean" ? req.body.hasScannedResume : false;

    const completedMilestones = Array.isArray(req.body.completedMilestones)
      ? req.body.completedMilestones
          .filter((m): m is string => typeof m === "string" && m.trim().length > 0)
          .map((m) => m.trim().slice(0, 240))
          .slice(0, 40)
      : [];

    let safeAnalysis:
      | {
          matchScore?: number;
          strengthScore?: number;
          atsKeywords: string[];
          recommendedSkills: { name: string; priority: "High" | "Med" | "Low" }[];
          feedback?: string;
        }
      | undefined;

    if (hasScannedResume && isPlainObject(req.body.analysisResult)) {
      const ar = req.body.analysisResult;
      safeAnalysis = {
        ...(typeof ar.matchScore === "number" && Number.isFinite(ar.matchScore)
          ? { matchScore: Math.max(0, Math.min(100, Math.round(ar.matchScore))) }
          : {}),
        ...(typeof ar.strengthScore === "number" && Number.isFinite(ar.strengthScore)
          ? { strengthScore: Math.max(0, Math.min(100, Math.round(ar.strengthScore))) }
          : {}),
        atsKeywords: Array.isArray(ar.atsKeywords)
          ? ar.atsKeywords
              .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
              .map((k) => k.trim().slice(0, 80))
              .slice(0, 15)
          : [],
        recommendedSkills: Array.isArray(ar.recommendedSkills)
          ? ar.recommendedSkills
              .filter(
                (s): s is { name: string; priority: "High" | "Med" | "Low" } =>
                  isPlainObject(s) &&
                  typeof s.name === "string" &&
                  s.name.trim().length > 0 &&
                  (s.priority === "High" || s.priority === "Med" || s.priority === "Low")
              )
              .map((s) => ({ name: s.name.trim().slice(0, 80), priority: s.priority }))
              .slice(0, 15)
          : [],
        ...(typeof ar.feedback === "string" && ar.feedback.trim()
          ? { feedback: ar.feedback.trim().slice(0, 1200) }
          : {}),
      };
    }

    // Deterministic insufficient-evidence gate: never fabricate a roadmap without real user evidence
    const hasSubstantiveResume = resumeText.length >= 80;
    const hasAtsEvidence = Boolean(hasScannedResume && safeAnalysis);
    const hasRoleContext = currentRole.length >= 2;
    const hasLevelContext = experienceLevel.length >= 2;

    if (!hasSubstantiveResume && !hasAtsEvidence) {
      const missingEvidence: string[] = [
        "Resume text or uploaded PDF (at least 80 characters describing your experience and skills)",
      ];
      if (!hasRoleContext) {
        missingEvidence.push("Current role or position");
      }
      if (!hasLevelContext) {
        missingEvidence.push("Target experience level (e.g., Junior, Mid-Level, Senior, Staff)");
      }
      missingEvidence.push("Optional but recommended: Baseline ATS scan in Resume");

      return res.status(422).json({
        insufficientEvidence: true,
        message: "Your roadmap needs more career evidence before it can be personalized.",
        missingEvidence,
      });
    }

    const ai = getAiClient();

    const evidencePacket = {
      currentRole: currentRole || "Not explicitly stated (infer strictly from resumeText)",
      targetRole,
      targetCompanyContext: targetCompany || "Not specified",
      targetExperienceLevel: experienceLevel || "Infer realistic level from targetRole",
      hasScannedResume: hasAtsEvidence,
      ...(safeAnalysis ? { atsAnalysis: safeAnalysis } : {}),
      completedMilestonesAlreadyAchieved: completedMilestones,
      resumeText: resumeText.slice(0, 12000),
    };

    const prompt = `Build an evidence-backed, level-calibrated career transition roadmap using ONLY the verified candidate evidence packet below.

Candidate Evidence Packet:
${JSON.stringify(evidencePacket, null, 2)}

REASONING & CALIBRATION REQUIREMENTS:
1. Calibrate expectations strictly to "${targetRole}"${
      experienceLevel ? ` at experience level "${experienceLevel}"` : ""
    }:
   - Junior (0-2 yrs): emphasize core implementation reliability, debugging, testing, code review discipline, and shipping scoped features.
   - Mid-Level (2-5 yrs): emphasize autonomous end-to-end ownership, service/component boundaries, latency/reliability trade-offs, and cross-functional delivery.
   - Senior (5-8 yrs): emphasize multi-quarter architecture, ambiguity resolution, operational excellence, mentoring, and measurable product/system impact.
   - Staff / Principal (8+ yrs): emphasize cross-org technical direction, platform leverage, RFC alignment, complex trade-off governance, and org-wide multipliers.
2. Separate existing strengths from true gaps:
   - Inspect resumeText, atsAnalysis (if present), and completedMilestonesAlreadyAchieved.
   - Classify each required competency accurately as "demonstrated", "partial", "gap", or "not_required".
   - Do NOT assume proficiency that is absent from the evidence packet, and do NOT invent gaps for competencies already clearly demonstrated in the resume.
   - Omit irrelevant or tangential technologies.
3. No generic filler tasks:
   - NEVER output untied generic tasks like "Learn PostgreSQL", "Learn Docker", "Learn AWS", or "Build a project".
   - Every phase and milestone must cite the concrete evidence gap and specify a verifiable deliverable or outcome tied directly to the target role & level.
4. Target company framing:
   - If targetCompanyContext is provided, use it ONLY as general domain/scale engineering context (e.g. reliability, payment integrity, developer tooling). NEVER claim unverified internal company hiring rules or policies.
5. Respect completed milestones on regeneration:
   - If completedMilestonesAlreadyAchieved is non-empty, DO NOT recommend those already-completed items as new pending gaps or milestones. Treat them as completed foundation and sequence the roadmap around the remaining/next-tier gaps.
6. Sequential execution structure:
   - Produce 3 sequential phases in "phases". Phase 1 must have status "active"; phases 2 and 3 must have status "locked".
   - Each phase must include 3 concrete, checkable milestones whose completion produces verifiable portfolio/resume evidence.`;

    const execution = await executeWithModelPolicy({
      feature: "career_roadmap",
      routeName: "/api/roadmap",
      classifyError: classifyRouteError,
      runWithModel: async (modelDef, execContext) => {
        const response = await withGeminiRetry(
          () =>
            ai.models.generateContent({
              model: modelDef.id,
              contents: prompt,
              config: {
              systemInstruction:
                "You are an executive technical career strategist and engineering bar calibrator. Produce strictly evidence-backed, non-generic career transition roadmaps calibrated to exact role and seniority.",
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  targetRole: { type: Type.STRING },
                  targetLevel: {
                    type: Type.STRING,
                    description: "Calibrated seniority level for this roadmap",
                  },
                  overallReadiness: {
                    type: Type.STRING,
                    description:
                      "2-sentence honest readiness assessment grounded strictly in the provided evidence",
                  },
                  completedWorkSummary: {
                    type: Type.STRING,
                    description:
                      "Short note acknowledging any already-completed milestones respected by this plan, or empty string if none",
                  },
                  competencyAreas: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        competency: { type: Type.STRING },
                        relevance: {
                          type: Type.STRING,
                          description: "Must be 'core', 'supporting', or 'contextual'",
                        },
                        status: {
                          type: Type.STRING,
                          description: "Must be 'demonstrated', 'partial', 'gap', or 'not_required'",
                        },
                        priority: {
                          type: Type.STRING,
                          description: "Must be 'High', 'Med', or 'Low'",
                        },
                        currentEvidence: {
                          type: Type.STRING,
                          description:
                            "Exact evidence observed in resume/ATS/completed milestones, or state explicitly that no evidence was provided",
                        },
                        gap: {
                          type: Type.STRING,
                          description:
                            "Specific missing capability relative to target role & level (or 'None — demonstrated' if demonstrated)",
                        },
                        whyItMatters: { type: Type.STRING },
                        recommendedAction: { type: Type.STRING },
                        expectedOutcome: { type: Type.STRING },
                        levelExpectation: { type: Type.STRING },
                        dependencies: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                      },
                      required: [
                        "competency",
                        "relevance",
                        "status",
                        "priority",
                        "currentEvidence",
                        "gap",
                        "whyItMatters",
                        "recommendedAction",
                        "expectedOutcome",
                      ],
                    },
                    description:
                      "4 to 6 key role competencies separated into demonstrated, partial, and gap states",
                  },
                  phases: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        title: { type: Type.STRING },
                        role: { type: Type.STRING },
                        status: {
                          type: Type.STRING,
                          description: "Must be 'active' for phase 1 and 'locked' for phases 2-3",
                        },
                        duration: { type: Type.STRING },
                        description: { type: Type.STRING },
                        competency: { type: Type.STRING },
                        priority: {
                          type: Type.STRING,
                          description: "Must be 'High', 'Med', or 'Low'",
                        },
                        currentEvidence: { type: Type.STRING },
                        gap: { type: Type.STRING },
                        whyItMatters: { type: Type.STRING },
                        expectedOutcome: { type: Type.STRING },
                        difficultyLevel: { type: Type.STRING },
                        dependencies: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        milestones: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                          description:
                            "3 concrete, verifiable milestone deliverables not duplicating completedMilestonesAlreadyAchieved",
                        },
                      },
                      required: [
                        "id",
                        "title",
                        "role",
                        "status",
                        "duration",
                        "description",
                        "competency",
                        "priority",
                        "currentEvidence",
                        "gap",
                        "whyItMatters",
                        "expectedOutcome",
                        "milestones",
                      ],
                    },
                  },
                },
                required: [
                  "targetRole",
                  "targetLevel",
                  "overallReadiness",
                  "competencyAreas",
                  "phases",
                ],
              },
            },
          }),
          {
            maxRetries: execContext.mode === "auto" ? 0 : 1,
            totalTimeoutMs: execContext.remainingMs,
          }
        );

        return parseGeminiJson(
          response.text,
          (parsed) => {
            if (!isPlainObject(parsed)) {
              throw new UpstreamModelError("Gemini roadmap response was not a JSON object.");
            }

            const parsedTargetRole =
              typeof parsed.targetRole === "string" && parsed.targetRole.trim()
                ? parsed.targetRole.trim()
                : targetRole;
            const parsedTargetLevel =
              typeof parsed.targetLevel === "string" && parsed.targetLevel.trim()
                ? parsed.targetLevel.trim()
                : experienceLevel || "Role-aligned";
            const overallReadiness =
              typeof parsed.overallReadiness === "string" && parsed.overallReadiness.trim()
                ? parsed.overallReadiness.trim()
                : "";

            if (!overallReadiness) {
              throw new UpstreamModelError("Gemini roadmap response is missing overallReadiness.");
            }

            const completedWorkSummary =
              typeof parsed.completedWorkSummary === "string" && parsed.completedWorkSummary.trim()
                ? parsed.completedWorkSummary.trim()
                : undefined;

            if (!Array.isArray(parsed.competencyAreas) || parsed.competencyAreas.length === 0) {
              throw new UpstreamModelError("Gemini roadmap response is missing competencyAreas.");
            }

            const competencyAreas = parsed.competencyAreas.map((item, idx) => {
              if (!isPlainObject(item)) {
                throw new UpstreamModelError(`Competency item ${idx + 1} is not an object.`);
              }
              const competency =
                typeof item.competency === "string" && item.competency.trim()
                  ? item.competency.trim()
                  : "";
              const currentEvidence =
                typeof item.currentEvidence === "string" && item.currentEvidence.trim()
                  ? item.currentEvidence.trim()
                  : "";
              const gap =
                typeof item.gap === "string" && item.gap.trim() ? item.gap.trim() : "";
              const whyItMatters =
                typeof item.whyItMatters === "string" && item.whyItMatters.trim()
                  ? item.whyItMatters.trim()
                  : "";
              const recommendedAction =
                typeof item.recommendedAction === "string" && item.recommendedAction.trim()
                  ? item.recommendedAction.trim()
                  : "";
              const expectedOutcome =
                typeof item.expectedOutcome === "string" && item.expectedOutcome.trim()
                  ? item.expectedOutcome.trim()
                  : "";

              if (
                !competency ||
                !currentEvidence ||
                !gap ||
                !whyItMatters ||
                !recommendedAction ||
                !expectedOutcome
              ) {
                throw new UpstreamModelError(
                  `Competency item ${idx + 1} is missing required reasoning fields.`
                );
              }

              const relevance =
                item.relevance === "core" ||
                item.relevance === "supporting" ||
                item.relevance === "contextual"
                  ? item.relevance
                  : "core";
              const status =
                item.status === "demonstrated" ||
                item.status === "partial" ||
                item.status === "gap" ||
                item.status === "not_required"
                  ? item.status
                  : "gap";
              const priority =
                item.priority === "High" || item.priority === "Med" || item.priority === "Low"
                  ? item.priority
                  : "Med";

              return {
                competency,
                relevance,
                status,
                priority,
                currentEvidence,
                gap,
                whyItMatters,
                recommendedAction,
                expectedOutcome,
                ...(typeof item.levelExpectation === "string" && item.levelExpectation.trim()
                  ? { levelExpectation: item.levelExpectation.trim() }
                  : {}),
                ...(Array.isArray(item.dependencies)
                  ? {
                      dependencies: item.dependencies
                        .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
                        .map((d) => d.trim()),
                    }
                  : {}),
              };
            });

            if (!Array.isArray(parsed.phases) || parsed.phases.length === 0) {
              throw new UpstreamModelError("Gemini roadmap response must include non-empty phases.");
            }

            const phases = parsed.phases.map((step, index) => {
              if (!isPlainObject(step)) {
                throw new UpstreamModelError(`Roadmap phase ${index + 1} is not an object.`);
              }

              const title =
                typeof step.title === "string" && step.title.trim() ? step.title.trim() : "";
              const role =
                typeof step.role === "string" && step.role.trim() ? step.role.trim() : "";
              const duration =
                typeof step.duration === "string" && step.duration.trim()
                  ? step.duration.trim()
                  : "";
              const description =
                typeof step.description === "string" && step.description.trim()
                  ? step.description.trim()
                  : "";

              if (!title || !role || !duration || !description) {
                throw new UpstreamModelError(
                  `Roadmap phase ${index + 1} is missing required text fields.`
                );
              }

              if (
                !Array.isArray(step.milestones) ||
                step.milestones.length === 0 ||
                !step.milestones.every((m) => typeof m === "string" && m.trim().length > 0)
              ) {
                throw new UpstreamModelError(`Roadmap phase ${index + 1} has invalid milestones.`);
              }

              const rawId =
                typeof step.id === "string" && step.id.trim()
                  ? step.id.trim()
                  : `step-${index + 1}`;
              const validStatus = index === 0 ? "active" : "locked";
              const priority =
                step.priority === "High" || step.priority === "Med" || step.priority === "Low"
                  ? step.priority
                  : undefined;

              return {
                id: `${rawId}-${index}-${Date.now().toString(36)}`,
                title,
                role,
                status: validStatus,
                duration,
                description,
                milestones: step.milestones.map((m) => (m as string).trim()),
                ...(typeof step.competency === "string" && step.competency.trim()
                  ? { competency: step.competency.trim() }
                  : {}),
                ...(priority ? { priority } : {}),
                ...(typeof step.currentEvidence === "string" && step.currentEvidence.trim()
                  ? { currentEvidence: step.currentEvidence.trim() }
                  : {}),
                ...(typeof step.gap === "string" && step.gap.trim()
                  ? { gap: step.gap.trim() }
                  : {}),
                ...(typeof step.whyItMatters === "string" && step.whyItMatters.trim()
                  ? { whyItMatters: step.whyItMatters.trim() }
                  : {}),
                ...(typeof step.expectedOutcome === "string" && step.expectedOutcome.trim()
                  ? { expectedOutcome: step.expectedOutcome.trim() }
                  : {}),
                ...(typeof step.difficultyLevel === "string" && step.difficultyLevel.trim()
                  ? { difficultyLevel: step.difficultyLevel.trim() }
                  : {}),
                ...(Array.isArray(step.dependencies)
                  ? {
                      dependencies: step.dependencies
                        .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
                        .map((d) => d.trim()),
                    }
                  : {}),
              };
            });

            return {
              targetRole: parsedTargetRole,
              targetCompany: targetCompany || undefined,
              targetLevel: parsedTargetLevel,
              overallReadiness,
              completedWorkSummary,
              competencyAreas,
              phases,
              generatedAt: new Date().toISOString(),
            };
          },
          "career roadmap"
        );
      },
    });

    res.json(execution.result);
  } catch (error) {
    handleApiError(res, error, "/api/roadmap");
  }
});

// Reject unmatched /api/* routes with JSON 404 instead of falling through to SPA HTML
app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ error: "API endpoint not found." });
});

// -------------------------------------------------------------
// Vite Middleware / Static Assets serving
// -------------------------------------------------------------

const PORT = 3000;

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Aura AI] Server running on http://localhost:${PORT}`);
  });
}

startServer();
