import {
  useState,
  useRef,
  useEffect,
  useId,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Loader2,
  RefreshCw,
} from "lucide-react";
import type {
  CopilotModelOption,
  CopilotModelSelection,
  MessageModelMeta,
  ModelAvailabilityStatus,
} from "../../types";

interface CopilotModelSelectorProps {
  selectedModel: CopilotModelSelection;
  onSelectModel: (model: CopilotModelSelection) => void;
  options: CopilotModelOption[];
  isLoading: boolean;
  statusError: string | null;
  lastUsedModel: MessageModelMeta | null;
  autoRequestFailed?: boolean;
  onRefreshStatus?: () => void;
  disabled?: boolean;
}

const FALLBACK_LABELS: Record<CopilotModelSelection, string> = {
  auto: "Auto — Recommended",
  "gemini-3.8-flash": "Gemini 3.8 Flash",
  "gemini-3.6-flash": "Gemini 3.6 Flash",
  "gemini-3.1-flash-lite": "Gemini 3.1 Flash-Lite",
  "gemini-2.5-flash": "Gemini 2.5 Flash",
};

const COMPACT_LABELS: Record<CopilotModelSelection, string> = {
  auto: "Auto",
  "gemini-3.8-flash": "3.8 Flash",
  "gemini-3.6-flash": "3.6 Flash",
  "gemini-3.1-flash-lite": "3.1 Flash-Lite",
  "gemini-2.5-flash": "2.5 Flash",
};

export function formatCopilotModelLabel(
  modelId: CopilotModelSelection,
  options?: CopilotModelOption[]
): string {
  const match = options?.find((opt) => opt.id === modelId);
  return match?.label || FALLBACK_LABELS[modelId] || modelId;
}

function hasWarningOrErrorStatus(status: ModelAvailabilityStatus): boolean {
  return status === "warning" || status === "rate_limited" || status === "unavailable";
}

function getSafeStatusExplanation(option: CopilotModelOption): string {
  if (option.isAuto) {
    if (option.status === "unavailable") {
      return "No auto-routing models are currently available for this project or tier.";
    }
    if (option.status === "rate_limited") {
      return "Auto-routing models recently reached a rate limit. Please try again shortly.";
    }
    if (option.status === "warning") {
      return "A recent request encountered a temporary service issue. Auto chooses the best currently available model.";
    }
    return "Auto chooses the best currently available model.";
  }

  switch (option.status) {
    case "available":
      return "Available";
    case "warning":
      return "A recent request encountered a temporary service issue. The model may still be available.";
    case "rate_limited":
      return "This model recently reached a rate limit. Try Auto or another model.";
    case "unavailable":
      return "This model is currently unavailable for this project or tier.";
    case "not_checked":
    default:
      return "This model has not been checked recently.";
  }
}

function getShortStatusLabel(option: CopilotModelOption): string {
  if (option.isAuto) {
    if (option.status === "warning") return "Temporary issue · Auto routes around it";
    if (option.status === "rate_limited") return "Rate limited";
    if (option.status === "unavailable") return "Unavailable";
    return "Chooses best currently available model";
  }
  switch (option.status) {
    case "available":
      return "Available";
    case "warning":
      return "Temporary issue";
    case "rate_limited":
      return "Rate limited";
    case "unavailable":
      return "Unavailable";
    case "not_checked":
    default:
      return "Not checked";
  }
}

function StatusGlyph({
  status,
  isAuto,
}: {
  status: ModelAvailabilityStatus;
  isAuto?: boolean;
}) {
  if (status === "available") {
    return (
      <span
        aria-hidden="true"
        className="w-2 h-2 rounded-full bg-secondary shadow-[0_0_6px_rgba(52,211,153,0.65)] shrink-0"
      />
    );
  }
  if (status === "warning") {
    return (
      <AlertTriangle
        aria-hidden="true"
        className="w-3.5 h-3.5 text-amber-300 shrink-0"
      />
    );
  }
  if (status === "rate_limited" || status === "unavailable") {
    return (
      <AlertTriangle
        aria-hidden="true"
        className="w-3.5 h-3.5 text-error shrink-0"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`w-2 h-2 rounded-full shrink-0 ${
        isAuto
          ? "bg-secondary/85 shadow-[0_0_6px_rgba(52,211,153,0.45)]"
          : "border border-on-surface-variant/65 bg-transparent"
      }`}
    />
  );
}

export default function CopilotModelSelector({
  selectedModel,
  onSelectModel,
  options,
  isLoading,
  statusError,
  lastUsedModel,
  autoRequestFailed = false,
  onRefreshStatus,
  disabled = false,
}: CopilotModelSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(0);
  const [tooltipOptionId, setTooltipOptionId] = useState<CopilotModelSelection | null>(null);
  const [triggerTooltipOpen, setTriggerTooltipOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const listboxId = useId();
  const triggerTooltipId = useId();

  const baseOptions: CopilotModelOption[] =
    options.length > 0
      ? options
      : (
          ["auto", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite", "gemini-2.5-flash"] as CopilotModelSelection[]
        ).map((id) => ({
          id,
          label: FALLBACK_LABELS[id],
          description:
            id === "auto"
              ? "Automatically routes to the best available Gemini model"
              : "",
          isAuto: id === "auto",
          status: "not_checked" as const,
        }));

  // Auto represents the outcome of the Auto strategy rather than aggregating warnings from fallback candidates
  const resolvedOptions: CopilotModelOption[] = baseOptions.map((option) => {
    if (!option.isAuto) return option;

    if (lastUsedModel?.requestedModel === "auto" && !autoRequestFailed) {
      return {
        ...option,
        status: "available",
        statusReason: undefined,
      };
    }

    if (autoRequestFailed) {
      const failedStatus: ModelAvailabilityStatus =
        option.status === "rate_limited" || option.status === "unavailable"
          ? option.status
          : "warning";
      return {
        ...option,
        status: failedStatus,
      };
    }

    const initialAutoStatus: ModelAvailabilityStatus =
      option.status === "rate_limited" || option.status === "unavailable"
        ? option.status
        : "not_checked";
    return {
      ...option,
      status: initialAutoStatus,
      ...(initialAutoStatus === "not_checked" ? { statusReason: undefined } : {}),
    };
  });

  const selectedOption =
    resolvedOptions.find((opt) => opt.id === selectedModel) || resolvedOptions[0];

  const isInitialLoading = isLoading && options.length === 0;
  const showTriggerWarning = hasWarningOrErrorStatus(selectedOption.status);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setTooltipOptionId(null);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        setTooltipOptionId(null);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const targetIdx = Math.max(
      0,
      resolvedOptions.findIndex((opt) => opt.id === selectedModel)
    );
    setFocusedIndex(targetIdx);
    const frame = requestAnimationFrame(() => {
      optionRefs.current[targetIdx]?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);

  const isOptionDisabled = (option: CopilotModelOption): boolean =>
    !option.isAuto &&
    (option.status === "rate_limited" || option.status === "unavailable");

  const handleSelectOption = (option: CopilotModelOption) => {
    if (isOptionDisabled(option)) return;
    onSelectModel(option.id);
    setIsOpen(false);
    setTooltipOptionId(null);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setIsOpen(true);
    }
  };

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
    option: CopilotModelOption
  ) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = (index + 1) % resolvedOptions.length;
      setFocusedIndex(next);
      optionRefs.current[next]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = (index - 1 + resolvedOptions.length) % resolvedOptions.length;
      setFocusedIndex(prev);
      optionRefs.current[prev]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      setFocusedIndex(0);
      optionRefs.current[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const last = resolvedOptions.length - 1;
      setFocusedIndex(last);
      optionRefs.current[last]?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleSelectOption(option);
    } else if (event.key === "Tab") {
      setIsOpen(false);
      setTooltipOptionId(null);
    }
  };

  const triggerLabel = isInitialLoading
    ? "Loading…"
    : selectedOption.label;
  const compactTriggerLabel = isInitialLoading
    ? "Loading…"
    : COMPACT_LABELS[selectedOption.id] || selectedOption.label;

  return (
    <div
      ref={containerRef}
      className="relative flex items-center gap-2 min-w-0"
    >
      <span className="hidden sm:inline font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant shrink-0">
        Model
      </span>

      <div className="relative flex items-center min-w-0">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-label={`Copilot model: ${selectedOption.label}. ${getShortStatusLabel(selectedOption)}`}
          onClick={() => {
            if (!disabled) {
              setIsOpen((prev) => !prev);
              setTriggerTooltipOpen(false);
            }
          }}
          onKeyDown={handleTriggerKeyDown}
          onMouseEnter={() => {
            if (showTriggerWarning && !isOpen) setTriggerTooltipOpen(true);
          }}
          onMouseLeave={() => setTriggerTooltipOpen(false)}
          onFocus={() => {
            if (showTriggerWarning && !isOpen) setTriggerTooltipOpen(true);
          }}
          onBlur={() => setTriggerTooltipOpen(false)}
          aria-describedby={triggerTooltipOpen ? triggerTooltipId : undefined}
          className={`glass-control h-8 px-2.5 sm:px-3 rounded-xl text-xs font-medium flex items-center justify-between gap-2 min-w-[126px] sm:min-w-[186px] max-w-[168px] sm:max-w-[220px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
            isOpen
              ? "glass-active text-on-surface"
              : "text-on-surface hover:text-on-surface"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {isLoading ? (
              <Loader2
                aria-hidden="true"
                className="w-3 h-3 animate-spin text-secondary shrink-0"
              />
            ) : (
              <StatusGlyph
                status={selectedOption.status}
                isAuto={selectedOption.isAuto}
              />
            )}
            <span className="truncate sm:hidden">{compactTriggerLabel}</span>
            <span className="truncate hidden sm:inline">{triggerLabel}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`w-3.5 h-3.5 text-on-surface-variant shrink-0 transition-transform duration-150 ${
              isOpen ? "rotate-180 text-secondary" : ""
            }`}
          />
        </button>

        {/* Trigger tooltip shown only when selected option has warning/rate_limited/unavailable */}
        {triggerTooltipOpen && !isOpen && showTriggerWarning && (
          <div
            id={triggerTooltipId}
            role="tooltip"
            className="glass-tooltip absolute right-0 top-full mt-2 z-50 w-64 rounded-xl px-3 py-2 text-[11px] leading-snug text-on-surface pointer-events-none"
          >
            {getSafeStatusExplanation(selectedOption)}
          </div>
        )}
      </div>

      {/* Compact Glass Dropdown */}
      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Select Gemini model for Copilot"
          className="glass-tooltip absolute left-0 md:left-auto md:right-0 top-full mt-2 z-50 w-[290px] sm:w-[320px] rounded-2xl p-1.5 flex flex-col gap-0.5 shadow-glass"
        >
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-white/[0.08] mb-0.5">
            <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
              Copilot Model
            </span>
            {onRefreshStatus && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRefreshStatus();
                }}
                disabled={isLoading}
                aria-label="Refresh model availability"
                className="text-[10px] font-mono-sm text-on-surface-variant hover:text-secondary flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:bg-white/[0.06] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 disabled:opacity-50"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 ${isLoading ? "animate-spin text-secondary" : ""}`}
                />
                <span>{isLoading ? "Checking" : "Refresh"}</span>
              </button>
            )}
          </div>

          {resolvedOptions.map((option, index) => {
            const isSelected = option.id === selectedModel;
            const isDisabledOption = isOptionDisabled(option);
            const isWarningOrError = hasWarningOrErrorStatus(option.status);
            const explanation = getSafeStatusExplanation(option);
            const shortStatus = getShortStatusLabel(option);
            const showTooltip = tooltipOptionId === option.id;
            const tooltipId = `${listboxId}-tip-${option.id}`;
            const isFocused = focusedIndex === index;

            return (
              <div key={option.id} className="relative">
                <button
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={isDisabledOption}
                  aria-describedby={showTooltip ? tooltipId : undefined}
                  onClick={() => handleSelectOption(option)}
                  onKeyDown={(e) => handleOptionKeyDown(e, index, option)}
                  onMouseEnter={() => {
                    setFocusedIndex(index);
                    // Only show tooltip on row hover for warning / rate_limited / unavailable
                    if (isWarningOrError) {
                      setTooltipOptionId(option.id);
                    }
                  }}
                  onMouseLeave={() => {
                    setTooltipOptionId((prev) => (prev === option.id ? null : prev));
                  }}
                  onFocus={() => {
                    setFocusedIndex(index);
                    // On keyboard focus, expose explanation for warning/rate_limited/unavailable; keep available & not_checked clean
                    if (isWarningOrError) {
                      setTooltipOptionId(option.id);
                    }
                  }}
                  onBlur={() => {
                    setTooltipOptionId((prev) => (prev === option.id ? null : prev));
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-xl border transition-colors duration-150 flex items-start justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                    isSelected
                      ? "glass-active text-on-surface"
                      : isDisabledOption
                      ? "border-transparent bg-white/[0.015] text-on-surface-variant/75 opacity-60 cursor-not-allowed"
                      : isFocused
                      ? "border-white/[0.12] bg-white/[0.06] text-on-surface cursor-pointer"
                      : "border-transparent text-on-surface-variant hover:bg-white/[0.06] hover:border-white/[0.10] hover:text-on-surface cursor-pointer"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-1.5 flex items-center justify-center shrink-0">
                      <StatusGlyph status={option.status} isAuto={option.isAuto} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-xs font-medium truncate ${
                            isDisabledOption ? "text-on-surface-variant" : "text-on-surface"
                          }`}
                        >
                          {option.label}
                        </span>
                        <span className="sr-only">({shortStatus})</span>
                      </div>

                      {/* Sublabel: neutral Not checked / Available / Temporary issue / Rate limited / Unavailable */}
                      <div
                        onMouseEnter={
                          !option.isAuto && option.status === "not_checked"
                            ? (e) => {
                                e.stopPropagation();
                                setTooltipOptionId(option.id);
                              }
                            : undefined
                        }
                        onMouseLeave={
                          !option.isAuto && option.status === "not_checked"
                            ? () => setTooltipOptionId((prev) => (prev === option.id ? null : prev))
                            : undefined
                        }
                        className={`text-[10px] leading-snug mt-0.5 ${
                          option.status === "available"
                            ? "text-secondary/90"
                            : option.status === "warning"
                            ? "text-amber-300/90"
                            : option.status === "rate_limited" || option.status === "unavailable"
                            ? "text-error/90"
                            : "text-on-surface-variant/80"
                        }`}
                      >
                        {option.isAuto && lastUsedModel?.requestedModel === "auto" && !autoRequestFailed
                          ? `Last used: ${formatCopilotModelLabel(lastUsedModel.modelUsed, resolvedOptions)}`
                          : shortStatus}
                      </div>
                    </div>
                  </div>

                  <span className="mt-0.5 shrink-0 flex items-center gap-1">
                    {isSelected && (
                      <Check
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-secondary"
                      />
                    )}
                  </span>
                </button>

                {showTooltip && (
                  <div
                    id={tooltipId}
                    role="tooltip"
                    className={`glass-tooltip absolute left-2 right-2 z-50 rounded-xl px-2.5 py-2 text-[11px] leading-snug text-on-surface pointer-events-none ${
                      index <= 2 ? "top-full mt-1" : "bottom-full mb-1.5"
                    }`}
                  >
                    {explanation}
                  </div>
                )}
              </div>
            );
          })}

          {statusError && (
            <div className="px-2.5 py-1.5 mt-0.5 border-t border-white/[0.08] text-[10px] text-on-surface-variant/80">
              {statusError} — current selection remains active.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
