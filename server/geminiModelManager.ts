import type {
  CopilotModelOption,
  CopilotModelSelection,
  FeatureKey,
  GeminiModelId,
  ModelAvailabilityStatus,
  ModelsStatusResponse,
  ModelStatusSnapshot,
} from "../src/types.ts";

export interface GeminiModelDefinition {
  id: GeminiModelId;
  label: string;
  description: string;
  supportsThinkingLevel: boolean;
  thinkingLevel?: "MINIMAL" | "LOW";
  supportsJsonSchema: boolean;
}

export const GEMINI_MODEL_CATALOG: Record<GeminiModelId, GeminiModelDefinition> = {
  "gemini-3.8-flash": {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    description: "Primary reasoning and structured career intelligence model",
    supportsThinkingLevel: true,
    thinkingLevel: "LOW",
    supportsJsonSchema: true,
  },
  "gemini-3.6-flash": {
    id: "gemini-3.6-flash",
    label: "Gemini 3.6 Flash",
    description: "Balanced high-accuracy analytical and conversational model",
    supportsThinkingLevel: true,
    thinkingLevel: "LOW",
    supportsJsonSchema: true,
  },
  "gemini-3.1-flash-lite": {
    id: "gemini-3.1-flash-lite",
    label: "Gemini 3.1 Flash-Lite",
    description: "Fast, lightweight, cost-efficient model for quick iterations",
    supportsThinkingLevel: true,
    thinkingLevel: "MINIMAL",
    supportsJsonSchema: true,
  },
  "gemini-2.5-flash": {
    id: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    description: "Compatibility fallback model",
    supportsThinkingLevel: false,
    supportsJsonSchema: true,
  },
};

export const AUTO_MODEL_FALLBACK_ORDER: readonly GeminiModelId[] = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
];

export const FEATURE_MODEL_POLICY: Record<
  FeatureKey,
  {
    primary: CopilotModelSelection;
    fallbackOrder: readonly GeminiModelId[];
  }
> = {
  resume_ats: {
    primary: "gemini-3.8-flash",
    fallbackOrder: AUTO_MODEL_FALLBACK_ORDER,
  },
  career_roadmap: {
    primary: "gemini-3.8-flash",
    fallbackOrder: AUTO_MODEL_FALLBACK_ORDER,
  },
  skill_intelligence: {
    primary: "gemini-3.6-flash",
    fallbackOrder: ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-2.5-flash"],
  },
  lightweight_ai: {
    primary: "gemini-3.1-flash-lite",
    fallbackOrder: ["gemini-3.1-flash-lite", "gemini-2.5-flash", "gemini-3.6-flash"],
  },
  copilot: {
    primary: "auto",
    fallbackOrder: AUTO_MODEL_FALLBACK_ORDER,
  },
};

export type ModelErrorCategory =
  | "quota_exceeded"
  | "rate_limit"
  | "model_unavailable"
  | "upstream_unavailable"
  | "timeout"
  | "invalid_request"
  | "invalid_response"
  | "auth_error"
  | "unknown";

export interface ClassifiedModelError {
  category: ModelErrorCategory;
  status?: number;
  apiStatus?: string;
  isDailyQuota: boolean;
  shouldFallbackInAuto: boolean;
  isRetryableTransient: boolean;
  safeSummary: string;
}

interface InternalModelRuntimeState {
  status: ModelAvailabilityStatus;
  statusReason?: string;
  cooldownUntilMs?: number;
  unavailableForProject?: boolean;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastErrorAt?: string;
}

const DAILY_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000;
const MODEL_UNAVAILABLE_COOLDOWN_MS = 15 * 60 * 1000;
const TRANSIENT_WARNING_COOLDOWN_MS = 30 * 1000;

const modelRuntimeState = new Map<GeminiModelId, InternalModelRuntimeState>(
  (Object.keys(GEMINI_MODEL_CATALOG) as GeminiModelId[]).map((id) => [
    id,
    { status: "not_checked" },
  ])
);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isGeminiModelId(value: unknown): value is GeminiModelId {
  return typeof value === "string" && value in GEMINI_MODEL_CATALOG;
}

export function parseCopilotModelSelection(
  rawValue: unknown
): { ok: true; selection: CopilotModelSelection } | { ok: false; error: string } {
  if (rawValue === undefined || rawValue === null) {
    return { ok: true, selection: "auto" };
  }
  if (typeof rawValue !== "string") {
    return { ok: false, error: '"model" must be a string when provided.' };
  }
  const normalized = rawValue.trim();
  if (!normalized) {
    return { ok: true, selection: "auto" };
  }
  if (normalized === "auto" || isGeminiModelId(normalized)) {
    return { ok: true, selection: normalized };
  }
  return {
    ok: false,
    error: `Unsupported model selection "${normalized}". Choose "auto" or a supported Gemini model.`,
  };
}

export function getModelDefinition(modelId: GeminiModelId): GeminiModelDefinition {
  return GEMINI_MODEL_CATALOG[modelId];
}

export function extractUpstreamErrorDetails(error: unknown): {
  status?: number;
  apiStatus?: string;
  message: string;
  isDailyQuota: boolean;
} {
  const errObj = error as { status?: number; message?: string };
  let status = typeof errObj?.status === "number" ? errObj.status : undefined;
  let apiStatus: string | undefined;
  let message = typeof errObj?.message === "string" ? errObj.message : "";
  const rawMessage = message;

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

  const combined = `${rawMessage} ${message}`.toLowerCase();
  const isDailyQuota =
    combined.includes("generaterequestsperday") ||
    combined.includes("free_tier") ||
    combined.includes("free tier") ||
    combined.includes("per day limit exceeded");

  return { status, apiStatus, message, isDailyQuota };
}

export function classifyModelError(
  error: unknown,
  options?: { isTimeout?: boolean; isValidation?: boolean; isUpstreamResponseInvalid?: boolean }
): ClassifiedModelError {
  if (options?.isValidation) {
    return {
      category: "invalid_request",
      isDailyQuota: false,
      shouldFallbackInAuto: false,
      isRetryableTransient: false,
      safeSummary: "Invalid request parameters",
    };
  }
  if (options?.isTimeout) {
    return {
      category: "timeout",
      status: 504,
      isDailyQuota: false,
      shouldFallbackInAuto: true,
      isRetryableTransient: false,
      safeSummary: "Upstream request timed out",
    };
  }
  if (options?.isUpstreamResponseInvalid) {
    return {
      category: "invalid_response",
      status: 502,
      isDailyQuota: false,
      shouldFallbackInAuto: true,
      isRetryableTransient: false,
      safeSummary: "Invalid or empty response from model",
    };
  }

  const { status, apiStatus, message, isDailyQuota } = extractUpstreamErrorDetails(error);
  const lower = message.toLowerCase();

  if (
    status === 429 ||
    apiStatus === "RESOURCE_EXHAUSTED" ||
    message.includes("RESOURCE_EXHAUSTED")
  ) {
    return {
      category: isDailyQuota ? "quota_exceeded" : "rate_limit",
      status: 429,
      apiStatus,
      isDailyQuota,
      shouldFallbackInAuto: true,
      isRetryableTransient: false,
      safeSummary: isDailyQuota ? "Daily/tier quota reached" : "Temporary rate limit reached",
    };
  }

  if (status === 404 || apiStatus === "NOT_FOUND" || message.includes("NOT_FOUND")) {
    return {
      category: "model_unavailable",
      status: 404,
      apiStatus,
      isDailyQuota: false,
      shouldFallbackInAuto: true,
      isRetryableTransient: false,
      safeSummary: "Model unavailable on current project or tier",
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    apiStatus === "PERMISSION_DENIED" ||
    message.includes("PERMISSION_DENIED") ||
    message.includes("API_KEY_INVALID")
  ) {
    return {
      category: "auth_error",
      status,
      apiStatus,
      isDailyQuota: false,
      shouldFallbackInAuto: false,
      isRetryableTransient: false,
      safeSummary: "Upstream authentication or permission rejected",
    };
  }

  if (status === 400 || apiStatus === "INVALID_ARGUMENT") {
    return {
      category: "invalid_request",
      status: 400,
      apiStatus,
      isDailyQuota: false,
      shouldFallbackInAuto: false,
      isRetryableTransient: false,
      safeSummary: "Upstream rejected request parameters",
    };
  }

  if (status === 504 || apiStatus === "DEADLINE_EXCEEDED" || lower.includes("etimedout")) {
    return {
      category: "timeout",
      status: 504,
      apiStatus,
      isDailyQuota: false,
      shouldFallbackInAuto: true,
      isRetryableTransient: false,
      safeSummary: "Upstream deadline exceeded",
    };
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    apiStatus === "UNAVAILABLE" ||
    apiStatus === "INTERNAL" ||
    lower.includes("fetch failed") ||
    lower.includes("econnreset") ||
    lower.includes("temporarily unavailable")
  ) {
    return {
      category: "upstream_unavailable",
      status,
      apiStatus,
      isDailyQuota: false,
      shouldFallbackInAuto: true,
      isRetryableTransient: true,
      safeSummary: "Upstream model service temporarily unavailable",
    };
  }

  return {
    category: "unknown",
    status,
    apiStatus,
    isDailyQuota: false,
    shouldFallbackInAuto: false,
    isRetryableTransient: false,
    safeSummary: "Unexpected upstream failure",
  };
}

export function recordModelSuccess(modelId: GeminiModelId): void {
  const now = new Date().toISOString();
  modelRuntimeState.set(modelId, {
    status: "available",
    statusReason: undefined,
    cooldownUntilMs: undefined,
    unavailableForProject: false,
    lastCheckedAt: now,
    lastSuccessAt: now,
    lastErrorAt: modelRuntimeState.get(modelId)?.lastErrorAt,
  });
}

export function recordModelFailure(
  modelId: GeminiModelId,
  classified: ClassifiedModelError
): void {
  const prev = modelRuntimeState.get(modelId) ?? { status: "not_checked" as const };
  const now = new Date().toISOString();
  const nowMs = Date.now();

  if (classified.category === "quota_exceeded") {
    modelRuntimeState.set(modelId, {
      ...prev,
      status: "rate_limited",
      statusReason: "This model recently reached a rate limit",
      cooldownUntilMs: nowMs + DAILY_QUOTA_COOLDOWN_MS,
      lastCheckedAt: now,
      lastErrorAt: now,
    });
    return;
  }

  if (classified.category === "rate_limit") {
    modelRuntimeState.set(modelId, {
      ...prev,
      status: "rate_limited",
      statusReason: "This model recently reached a rate limit",
      cooldownUntilMs: nowMs + RATE_LIMIT_COOLDOWN_MS,
      lastCheckedAt: now,
      lastErrorAt: now,
    });
    return;
  }

  if (classified.category === "model_unavailable") {
    modelRuntimeState.set(modelId, {
      ...prev,
      status: "unavailable",
      statusReason: "Not available for this API project or tier",
      cooldownUntilMs: nowMs + MODEL_UNAVAILABLE_COOLDOWN_MS,
      unavailableForProject: true,
      lastCheckedAt: now,
      lastErrorAt: now,
    });
    return;
  }

  if (classified.category === "upstream_unavailable") {
    modelRuntimeState.set(modelId, {
      ...prev,
      status: "warning",
      statusReason: "Recent temporary upstream service issue",
      cooldownUntilMs: nowMs + TRANSIENT_WARNING_COOLDOWN_MS,
      lastCheckedAt: now,
      lastErrorAt: now,
    });
    return;
  }

  if (classified.category === "timeout") {
    modelRuntimeState.set(modelId, {
      ...prev,
      status: "warning",
      statusReason: "Recent request timed out",
      cooldownUntilMs: nowMs + TRANSIENT_WARNING_COOLDOWN_MS,
      lastCheckedAt: now,
      lastErrorAt: now,
    });
    return;
  }

  if (classified.category === "invalid_response") {
    modelRuntimeState.set(modelId, {
      ...prev,
      status: "warning",
      statusReason: "Recent request returned an incomplete response",
      cooldownUntilMs: nowMs + TRANSIENT_WARNING_COOLDOWN_MS,
      lastCheckedAt: now,
      lastErrorAt: now,
    });
  }
  // Never infer rate_limited or unavailable from invalid_request, invalid_response, or single unknown errors
}

function getEffectiveModelState(modelId: GeminiModelId): InternalModelRuntimeState {
  const state = modelRuntimeState.get(modelId) ?? { status: "not_checked" as const };
  const nowMs = Date.now();

  if (state.cooldownUntilMs && nowMs >= state.cooldownUntilMs) {
    if (state.status === "warning") {
      return {
        ...state,
        status: state.lastSuccessAt ? "available" : "not_checked",
        statusReason: undefined,
        cooldownUntilMs: undefined,
      };
    }

    if (state.status === "rate_limited") {
      return {
        ...state,
        status: "not_checked",
        statusReason: undefined,
        cooldownUntilMs: undefined,
      };
    }

    if (state.status === "unavailable") {
      return {
        ...state,
        status: "not_checked",
        statusReason: undefined,
        cooldownUntilMs: undefined,
      };
    }
  }

  return state;
}

function isModelInActiveCooldown(modelId: GeminiModelId): boolean {
  const state = modelRuntimeState.get(modelId);
  if (!state?.cooldownUntilMs) return false;
  return Date.now() < state.cooldownUntilMs;
}

export function getCandidateModelsForPolicy(
  feature: FeatureKey,
  requestedSelection?: CopilotModelSelection
): {
  mode: "auto" | "manual";
  requestedSelection: CopilotModelSelection;
  candidates: GeminiModelId[];
} {
  if (feature === "copilot" && requestedSelection && requestedSelection !== "auto") {
    return {
      mode: "manual",
      requestedSelection,
      candidates: [requestedSelection],
    };
  }

  const order = FEATURE_MODEL_POLICY[feature].fallbackOrder;
  const unblocked: GeminiModelId[] = [];
  const cooledDown: GeminiModelId[] = [];

  for (const modelId of order) {
    if (isModelInActiveCooldown(modelId)) {
      cooledDown.push(modelId);
    } else {
      unblocked.push(modelId);
    }
  }

  // Prefer non-limited models first; if all models are on cooldown, still try primary order once rather than inventing fake output
  const candidates = unblocked.length > 0 ? unblocked : [...order];

  return {
    mode: "auto",
    requestedSelection: FEATURE_MODEL_POLICY[feature].primary,
    candidates,
  };
}

const AUTO_TOTAL_BUDGET_MS = 30000;
const AUTO_PRIMARY_ATTEMPT_TIMEOUT_MS = 12000;
const AUTO_FALLBACK_ATTEMPT_TIMEOUT_MS = 13500;
const MIN_AUTO_FALLBACK_BUDGET_MS = 2500;

export async function executeWithModelPolicy<T>(params: {
  feature: FeatureKey;
  routeName: string;
  requestedModel?: CopilotModelSelection;
  totalBudgetMs?: number;
  classifyError?: (error: unknown) => ClassifiedModelError;
  runWithModel: (
    modelDef: GeminiModelDefinition,
    execContext: { mode: "auto" | "manual"; remainingMs: number }
  ) => Promise<T>;
}): Promise<{
  result: T;
  modelUsed: GeminiModelId;
  requestedModel: CopilotModelSelection;
  fallbackUsed: boolean;
}> {
  const { feature, routeName, requestedModel, runWithModel } = params;
  const { mode, requestedSelection, candidates } = getCandidateModelsForPolicy(
    feature,
    requestedModel
  );

  const effectiveTotalBudgetMs =
    params.totalBudgetMs ?? (mode === "auto" ? AUTO_TOTAL_BUDGET_MS : 30000);
  const deadlineMs = Date.now() + effectiveTotalBudgetMs;
  let lastError: unknown;

  for (let idx = 0; idx < candidates.length; idx++) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs < MIN_AUTO_FALLBACK_BUDGET_MS && lastError) {
      throw lastError;
    }

    const modelId = candidates[idx];
    const modelDef = getModelDefinition(modelId);
    const isPrimaryCandidate =
      idx === 0 &&
      (mode === "manual" ||
        modelId === FEATURE_MODEL_POLICY[feature].fallbackOrder[0]);

    const hasNextCandidate = idx < candidates.length - 1;
    // In Auto mode, bound non-final candidates so one stalled model cannot exhaust the entire fallback budget
    const perCandidateCapMs =
      idx === 0 ? AUTO_PRIMARY_ATTEMPT_TIMEOUT_MS : AUTO_FALLBACK_ATTEMPT_TIMEOUT_MS;
    const attemptTimeoutMs =
      mode === "auto" && hasNextCandidate
        ? Math.min(remainingMs, perCandidateCapMs)
        : remainingMs;

    try {
      const result = await runWithModel(modelDef, {
        mode,
        remainingMs: Math.max(1000, attemptTimeoutMs),
      });
      recordModelSuccess(modelId);

      const fallbackUsed = mode === "auto" && !isPrimaryCandidate;
      if (fallbackUsed) {
        console.info(
          `[${routeName}] Auto model policy resolved to fallback "${modelId}" (feature=${feature})`
        );
      } else {
        console.info(
          `[${routeName}] Executed with model "${modelId}" (mode=${mode}, feature=${feature})`
        );
      }

      return {
        result,
        modelUsed: modelId,
        requestedModel: requestedSelection,
        fallbackUsed,
      };
    } catch (error) {
      lastError = error;
      const classified = params.classifyError
        ? params.classifyError(error)
        : classifyModelError(error);

      recordModelFailure(modelId, classified);

      console.warn(
        `[${routeName}] Model "${modelId}" failed (mode=${mode}, category=${classified.category}): ${classified.safeSummary}`
      );

      // Manual mode MUST strictly honor the user's selected model — never silently switch
      if (mode === "manual") {
        throw error;
      }

      // Auto mode falls back cleanly for quota, rate-limit, model-unavailable, timeout, or transient upstream unavailability
      if (
        hasNextCandidate &&
        classified.shouldFallbackInAuto &&
        deadlineMs - Date.now() >= MIN_AUTO_FALLBACK_BUDGET_MS
      ) {
        continue;
      }

      throw error;
    }
  }

  throw lastError;
}

export function getModelsStatusSnapshot(): ModelsStatusResponse {
  const models: ModelStatusSnapshot[] = AUTO_MODEL_FALLBACK_ORDER.map((id) => {
    const def = GEMINI_MODEL_CATALOG[id];
    const state = getEffectiveModelState(id);
    return {
      id: def.id,
      label: def.label,
      description: def.description,
      status: state.status,
      ...(state.statusReason ? { statusReason: state.statusReason } : {}),
      ...(state.lastCheckedAt ? { lastCheckedAt: state.lastCheckedAt } : {}),
      ...(state.lastSuccessAt ? { lastSuccessAt: state.lastSuccessAt } : {}),
      ...(state.lastErrorAt ? { lastErrorAt: state.lastErrorAt } : {}),
    };
  });

  // Derive Auto aggregate status from the fallback pool without inventing credits or penalizing unchecked models
  let autoStatus: ModelAvailabilityStatus = "not_checked";
  let autoReason: string | undefined;
  const statuses = models.map((m) => m.status);
  const primaryStatus = models[0]?.status;

  if (statuses.every((s) => s === "unavailable")) {
    autoStatus = "unavailable";
    autoReason = "No auto-routing models are available for this project";
  } else if (statuses.every((s) => s === "rate_limited" || s === "unavailable")) {
    autoStatus = "rate_limited";
    autoReason = "Auto-routing models recently reached rate limits";
  } else if (statuses.some((s) => s === "available")) {
    if (primaryStatus === "warning" || primaryStatus === "rate_limited" || primaryStatus === "unavailable") {
      autoStatus = "warning";
      autoReason = "Primary model had a recent issue; Auto will route around it";
    } else {
      autoStatus = "available";
    }
  } else if (primaryStatus === "warning" || primaryStatus === "rate_limited" || primaryStatus === "unavailable") {
    autoStatus = "warning";
    autoReason = "Primary model had a recent issue; Auto will route around it";
  }

  const copilotOptions: CopilotModelOption[] = [
    {
      id: "auto",
      label: "Auto — Recommended",
      description: "Automatically routes to the best available Gemini model",
      isAuto: true,
      status: autoStatus,
      ...(autoReason ? { statusReason: autoReason } : {}),
    },
    ...models.map((m) => ({
      id: m.id as CopilotModelSelection,
      label: m.label,
      description: m.description,
      isAuto: false,
      status: m.status,
      ...(m.statusReason ? { statusReason: m.statusReason } : {}),
    })),
  ];

  return {
    defaultCopilotModel: "auto",
    autoFallbackOrder: [...AUTO_MODEL_FALLBACK_ORDER],
    featureAssignments: {
      resume_ats: FEATURE_MODEL_POLICY.resume_ats.primary,
      career_roadmap: FEATURE_MODEL_POLICY.career_roadmap.primary,
      skill_intelligence: FEATURE_MODEL_POLICY.skill_intelligence.primary,
      lightweight_ai: FEATURE_MODEL_POLICY.lightweight_ai.primary,
      copilot: FEATURE_MODEL_POLICY.copilot.primary,
    },
    copilotOptions,
    models,
  };
}
