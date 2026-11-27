import express, { Request, Response, NextFunction } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_MODEL = "gemini-4-hydrogen";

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
    super("GEMINI_API_KEY is not configured on the server. Please set it in Settings > Secrets.");
    this.name = "MissingApiKeyError";
  }
}

class UpstreamModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamModelError";
  }
}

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

function extractUpstreamErrorInfo(error: unknown): {
  status?: number;
  apiStatus?: string;
  message: string;
} {
  const errObj = error as { status?: number; code?: number | string; message?: string; cause?: unknown };
  let status = typeof errObj?.status === "number" ? errObj.status : undefined;
  let apiStatus: string | undefined;
  let message = typeof errObj?.message === "string" ? errObj.message : "";

  // @google/genai ApiError often embeds a JSON payload in error.message
  const trimmed = message.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (isPlainObject(parsed) && isPlainObject(parsed.error)) {
        if (typeof parsed.error.code === "number" && !status) {
          status = parsed.error.code;
        }
        if (typeof parsed.error.status === "string") {
          apiStatus = parsed.error.status;
        }
        if (typeof parsed.error.message === "string" && parsed.error.message.trim()) {
          message = parsed.error.message.trim();
        }
      }
    } catch {
      // Keep original message if not JSON
    }
  }

  return { status, apiStatus, message };
}

function isRetryableGeminiError(error: unknown): boolean {
  const { status, apiStatus, message } = extractUpstreamErrorInfo(error);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (apiStatus === "RESOURCE_EXHAUSTED" || apiStatus === "UNAVAILABLE" || apiStatus === "INTERNAL") {
    return true;
  }
  const lower = message.toLowerCase();
  return (
    lower.includes("fetch failed") ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("overloaded") ||
    lower.includes("temporarily unavailable")
  );
}

async function withGeminiRetry<T>(operation: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries && isRetryableGeminiError(error)) {
        const delayMs = 500 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function handleApiError(res: Response, error: unknown, routeName: string) {
  console.error(`Error in ${routeName}:`, error);

  if (error instanceof ValidationError) {
    return res.status(400).json({ error: error.message });
  }
  if (error instanceof MissingApiKeyError) {
    return res.status(503).json({ error: error.message });
  }
  if (error instanceof UpstreamModelError) {
    return res.status(502).json({ error: error.message });
  }

  const { status, apiStatus, message } = extractUpstreamErrorInfo(error);

  if (status === 400 || apiStatus === "INVALID_ARGUMENT" || message.includes("API_KEY_INVALID")) {
    return res.status(400).json({
      error: "Gemini API rejected the request or API key is invalid. Please check GEMINI_API_KEY in Settings > Secrets.",
    });
  }
  if (status === 403 || apiStatus === "PERMISSION_DENIED" || message.includes("PERMISSION_DENIED")) {
    return res.status(403).json({
      error: "Gemini API permission denied. Please verify your GEMINI_API_KEY in Settings > Secrets.",
    });
  }
  if (status === 404 || apiStatus === "NOT_FOUND" || message.includes("NOT_FOUND")) {
    return res.status(404).json({
      error: `Gemini model "${GEMINI_MODEL}" was not found or is unavailable.`,
    });
  }
  if (status === 429 || apiStatus === "RESOURCE_EXHAUSTED" || message.includes("RESOURCE_EXHAUSTED")) {
    return res.status(429).json({
      error: "Gemini API rate limit or quota exceeded. Please wait a moment and try again.",
    });
  }
  if (status === 503 || apiStatus === "UNAVAILABLE") {
    return res.status(503).json({
      error: "Gemini AI service is temporarily unavailable. Please try again in a moment.",
    });
  }
  if (status === 504 || apiStatus === "DEADLINE_EXCEEDED") {
    return res.status(504).json({
      error: "Gemini AI request timed out. Please try again.",
    });
  }
  if (status === 500 || apiStatus === "INTERNAL" || message.toLowerCase().includes("fetch failed")) {
    return res.status(502).json({
      error: message
        ? `Upstream Gemini AI error: ${message}`
        : "Upstream Gemini AI service failed to respond. Please try again.",
    });
  }

  return res.status(500).json({
    error: message
      ? `AI request failed: ${message}`
      : "Failed to complete AI request due to an unexpected server error.",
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
      },
    });
  }
  return aiClient;
}

// -------------------------------------------------------------
// API Endpoints
// -------------------------------------------------------------

// Career Copilot Chat Endpoint
app.post("/api/chat", async (req: Request, res: Response) => {
  try {
    if (!isPlainObject(req.body)) {
      throw new ValidationError("Request body must be a JSON object.");
    }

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
      safeContext = {
        ...(typeof context.resumeStrength === "number" ? { resumeStrength: context.resumeStrength } : {}),
        ...(Array.isArray(context.missingSkills) ? { missingSkills: context.missingSkills } : {}),
        ...(typeof context.activeTab === "string" ? { activeTab: context.activeTab } : {}),
      };
    }

    const ai = getAiClient();

    const systemInstruction = `You are Aura AI, a premium career intelligence copilot for elite tech professionals.
You help engineers, product managers, and designers navigate their trajectories, scan resumes, pass ATS filters, identify high-impact skill gaps, and map out roadmaps.
Speak with a polished, visionary, encouraging, and highly professional tone. Use precise design/tech terminology where appropriate.
Avoid fluffy intros or marketing hype. Focus on structural advice, metric-driven achievements, and tactical actions.
Context about the user's resume and missing skills: ${JSON.stringify(safeContext)}`;

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: validatedMessages,
        config: {
          systemInstruction,
        },
      })
    );

    const botReply = response.text?.trim();
    if (!botReply) {
      throw new UpstreamModelError("Gemini returned an empty reply for chat.");
    }

    res.json({ text: botReply });
  } catch (error) {
    handleApiError(res, error, "/api/chat");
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

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: "You are an elite corporate technical recruiter and ATS specialist. Extract structural insight from resumes.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matchScore: {
                type: Type.INTEGER,
                description: "Estimated ATS match percentage (0 to 100) based on target company/role keywords.",
              },
              strengthScore: {
                type: Type.INTEGER,
                description: "Overall resume formatting, depth, and achievement score (0 to 100).",
              },
              atsKeywords: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "List of 4-6 critical ATS keywords or technologies missing or underrepresented.",
              },
              suggestedBulletPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3 highly polished bullet points rewriting parts of their experience to be metric-driven (X-Y-Z formula).",
              },
              recommendedSkills: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    priority: { type: Type.STRING, description: "Must be 'High', 'Med', or 'Low'" },
                  },
                  required: ["name", "priority"],
                },
                description: "3 key technical skills the user should add to bridge the career gap.",
              },
              feedback: {
                type: Type.STRING,
                description: "Actionable, 2-3 sentence recruiter assessment of the layout, achievements, and impact.",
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
      })
    );

    const result = parseGeminiJson(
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
          throw new UpstreamModelError("Gemini resume analysis returned invalid suggestedBulletPoints.");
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
          throw new UpstreamModelError("Gemini resume analysis returned invalid recommendedSkills.");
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

    res.json(result);
  } catch (error) {
    handleApiError(res, error, "/api/analyze-resume");
  }
});

// Dynamic Roadmap Creator
app.post("/api/roadmap", async (req: Request, res: Response) => {
  try {
    if (!isPlainObject(req.body)) {
      throw new ValidationError("Request body must be a JSON object.");
    }

    const currentRole = requireNonEmptyString(req.body.currentRole, "currentRole", 200);
    const targetRole = requireNonEmptyString(req.body.targetRole, "targetRole", 200);

    const ai = getAiClient();

    const prompt = `Create a detailed step-by-step tactical career roadmap transitioning from "${currentRole}" to "${targetRole}". 
    Structure it as 3 distinct sequential phases (e.g. Phase 1: Foundations, Phase 2: Core Competencies, Phase 3: Transition & Mastery).
    Make each phase realistic, detailing clear timelines, step descriptions, and specific actionable milestones.`;

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: "You are an elite career development officer and systems architect. Map out technical skill acquisitions clearly.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING, description: "e.g. Phase 1: Advanced Architecture Foundations" },
                role: { type: Type.STRING, description: "The milestone goal / role designation during this phase" },
                status: { type: Type.STRING, description: "Must be 'active' for the first phase and 'locked' for subsequent phases" },
                duration: { type: Type.STRING, description: "Estimated timeline, e.g. 1-3 Months" },
                description: { type: Type.STRING, description: "Detailed summary of the tactical steps in this phase" },
                milestones: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "List of 3 concrete checkable milestone goals to unlock the next phase",
                },
              },
              required: ["id", "title", "role", "status", "duration", "description", "milestones"],
            },
          },
        },
      })
    );

    const result = parseGeminiJson(
      response.text,
      (parsed) => {
        if (!Array.isArray(parsed) || parsed.length === 0) {
          throw new UpstreamModelError("Gemini roadmap response must be a non-empty array.");
        }

        return parsed.map((step, index) => {
          if (!isPlainObject(step)) {
            throw new UpstreamModelError(`Roadmap step ${index + 1} is not an object.`);
          }

          const title = typeof step.title === "string" && step.title.trim() ? step.title.trim() : "";
          const role = typeof step.role === "string" && step.role.trim() ? step.role.trim() : "";
          const duration = typeof step.duration === "string" && step.duration.trim() ? step.duration.trim() : "";
          const description = typeof step.description === "string" && step.description.trim() ? step.description.trim() : "";

          if (!title || !role || !duration || !description) {
            throw new UpstreamModelError(`Roadmap step ${index + 1} is missing required text fields.`);
          }

          if (
            !Array.isArray(step.milestones) ||
            step.milestones.length === 0 ||
            !step.milestones.every((m) => typeof m === "string" && m.trim().length > 0)
          ) {
            throw new UpstreamModelError(`Roadmap step ${index + 1} has invalid milestones.`);
          }

          const rawId = typeof step.id === "string" && step.id.trim() ? step.id.trim() : `step-${index + 1}`;
          const validStatus =
            step.status === "active" || step.status === "locked" || step.status === "completed"
              ? step.status
              : index === 0
              ? "active"
              : "locked";

          return {
            id: `${rawId}-${index}`,
            title,
            role,
            status: index === 0 && validStatus === "locked" ? "active" : validStatus,
            duration,
            description,
            milestones: step.milestones.map((m) => (m as string).trim()),
          };
        });
      },
      "career roadmap"
    );

    res.json(result);
  } catch (error) {
    handleApiError(res, error, "/api/roadmap");
  }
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
