import { useState, useRef, useMemo, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileText,
  Info,
  Layers,
  Loader2,
  Radar,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from "lucide-react";
import { ActiveTab, CareerTargetProfile, ResumeAnalysisResult, ScanSnapshot } from "../types";
import { SAMPLE_RESUME_TEXT } from "../data";
import AnimatedMetricValue from "./ui/AnimatedMetricValue";
import { useCursorSpotlight } from "./ui/useCursorSpotlight";
import { extractTextFromPdfFile } from "../utils/pdfExtractor";
import { analyzeResumeDeterministically } from "../utils/resumeMetrics";

export const RESUME_SCAN_STEPS = [
  "Parsing resume structure...",
  "Extracting experience signals...",
  "Benchmarking target role keywords...",
  "Evaluating semantic ATS alignment...",
  "Drafting X-Y-Z accomplishment rewrites...",
  "Prioritizing skill gap recommendations...",
];

export interface UploadedResumeMeta {
  name: string;
  pageCount: number;
  sizeBytes: number;
}

interface ResumeWorkspaceProps {
  resumeText: string;
  onChangeResumeText: (value: string) => void;
  targetRole: string;
  onChangeTargetRole: (value: string) => void;
  targetCompany: string;
  onChangeTargetCompany: (value: string) => void;
  experienceLevel?: string;
  onChangeExperienceLevel?: (value: string) => void;
  recentTargets?: CareerTargetProfile[];
  onSelectRecentTarget?: (target: {
    targetRole: string;
    targetCompany: string;
    experienceLevel?: string;
  }) => void;
  isScanning: boolean;
  scanStep: number;
  analysisResult: ResumeAnalysisResult | null;
  scanError: string | null;
  scanNotice?: string | null;
  hasScannedResume?: boolean;
  scanHistory?: ScanSnapshot[];
  uploadedResumeFile?: UploadedResumeMeta | null;
  onChangeUploadedResumeFile?: (file: UploadedResumeMeta | null) => void;
  onRunScan: () => void;
  onDismissError?: () => void;
  onDismissNotice?: () => void;
  onNavigate?: (tab: ActiveTab, options?: { insightsSection?: "radar" | "roadmap" }) => void;
}

const TARGET_COMPANIES = ["Stripe", "Vercel", "Google", "Apple", "OpenAI", "Linear", "Netflix"];
const EXPERIENCE_LEVELS = [
  "",
  "Junior (0–2 yrs)",
  "Mid-Level (2–5 yrs)",
  "Senior (5–8 yrs)",
  "Staff / Principal (8+ yrs)",
];

export default function ResumeWorkspace({
  resumeText,
  onChangeResumeText,
  targetRole,
  onChangeTargetRole,
  targetCompany,
  onChangeTargetCompany,
  experienceLevel = "",
  onChangeExperienceLevel,
  recentTargets = [],
  onSelectRecentTarget,
  isScanning,
  scanStep,
  analysisResult,
  scanError,
  scanNotice = null,
  hasScannedResume = false,
  scanHistory = [],
  uploadedResumeFile,
  onChangeUploadedResumeFile,
  onRunScan,
  onDismissError,
  onDismissNotice,
  onNavigate,
}: ResumeWorkspaceProps) {
  const [copiedBulletIdx, setCopiedBulletIdx] = useState<number | null>(null);
  const [copiedKeyword, setCopiedKeyword] = useState<string | null>(null);
  const [selectedKeyword, setSelectedKeyword] = useState<string | null>(null);
  const [expandedBreakdown, setExpandedBreakdown] = useState<"match" | "strength" | null>(null);
  const [expandedCompareIdx, setExpandedCompareIdx] = useState<number | null>(null);
  const [lockedOutputHeight, setLockedOutputHeight] = useState<number | null>(null);
  const [localUploadedFile, setLocalUploadedFile] = useState<UploadedResumeMeta | null>(null);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const outputColumnRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const spotlight = useCursorSpotlight();

  const activeUploadedFile =
    uploadedResumeFile !== undefined ? uploadedResumeFile : localUploadedFile;
  const setActiveUploadedFile = (next: UploadedResumeMeta | null) => {
    if (onChangeUploadedResumeFile) {
      onChangeUploadedResumeFile(next);
    } else {
      setLocalUploadedFile(next);
    }
  };

  const companyOptions =
    TARGET_COMPANIES.includes(targetCompany) || !targetCompany
      ? TARGET_COMPANIES
      : [targetCompany, ...TARGET_COMPANIES];

  // Lock output column height before triggering scan to preserve browser scroll position
  const handleScan = () => {
    if (outputColumnRef.current) {
      const currentHeight = Math.ceil(outputColumnRef.current.getBoundingClientRect().height);
      if (currentHeight > 0) {
        setLockedOutputHeight((prev) => (prev ? Math.max(prev, currentHeight) : currentHeight));
      }
    }
    onRunScan();
  };

  const processPdfFile = async (file: File) => {
    setUploadError(null);
    setIsExtractingPdf(true);
    try {
      const extracted = await extractTextFromPdfFile(file);
      onChangeResumeText(extracted.text);
      setActiveUploadedFile({
        name: extracted.fileName,
        pageCount: extracted.pageCount,
        sizeBytes: extracted.fileSizeBytes,
      });
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : "Unable to extract text from the selected PDF."
      );
    } finally {
      setIsExtractingPdf(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processPdfFile(file);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isExtractingPdf && !isScanning) {
      setIsDraggingFile(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (isExtractingPdf || isScanning) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processPdfFile(file);
    }
  };

  const handleRemoveUploadedPdf = () => {
    setActiveUploadedFile(null);
    setUploadError(null);
    onChangeResumeText("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    editorRef.current?.focus();
  };

  const handleClearEditorText = () => {
    setUploadError(null);
    onChangeResumeText("");
    editorRef.current?.focus();
  };

  const copyBullet = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedBulletIdx(index);
    setTimeout(() => setCopiedBulletIdx(null), 2000);
  };

  const copyKeyword = (kw: string) => {
    navigator.clipboard.writeText(kw);
    setCopiedKeyword(kw);
    setTimeout(() => setCopiedKeyword(null), 1800);
  };

  const focusEditor = () => {
    editorRef.current?.focus();
  };

  const canScan = Boolean(resumeText.trim() && targetRole.trim() && targetCompany.trim());

  const documentMetrics = useMemo(() => {
    const trimmed = resumeText.trim();
    if (!trimmed) {
      return { words: 0, lines: 0, bullets: [] as string[] };
    }
    const lines = trimmed.split(/\r?\n/);
    const words = trimmed.split(/\s+/).length;
    const bullets = lines
      .map((l) => l.trim())
      .filter((l) => l.startsWith("- ") || l.startsWith("* ") || l.startsWith("• "))
      .map((l) => l.replace(/^[-*•]\s*/, "").trim())
      .filter(Boolean);
    return { words, lines: lines.length, bullets };
  }, [resumeText]);

  const deterministicReport = useMemo(
    () => analyzeResumeDeterministically(resumeText, analysisResult?.atsKeywords ?? []),
    [resumeText, analysisResult?.atsKeywords]
  );

  const hasTarget = Boolean(targetRole.trim() || targetCompany.trim());
  const targetSummary = hasTarget
    ? [targetRole.trim() || "Role unset", targetCompany.trim(), experienceLevel.trim()]
        .filter(Boolean)
        .join(" · ")
    : "No career target selected";

  const isQuotaError = Boolean(
    scanError && /rate\s*limit|quota|429|resource_exhausted|temporarily unavailable/i.test(scanError)
  );

  const getMatchTierLabel = (score: number) => {
    if (score >= 80) return "Strong ATS Alignment";
    if (score >= 60) return "Moderate Alignment";
    return "Needs Targeted Alignment";
  };

  const activeStage = isScanning
    ? "analyze"
    : analysisResult && hasScannedResume
    ? "results"
    : "input";

  const orderedHistory = useMemo(() => [...scanHistory].reverse(), [scanHistory]);

  return (
    <div className="flex flex-col gap-5" id="resume-workspace">
      {/* Compact Resume Intelligence Header */}
      <section
        {...spotlight}
        className="glass-panel-hero glass-spotlight rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
      >
        <div className="min-w-0 relative z-10">
          <div className="flex items-center gap-2 font-mono-sm text-[11px] uppercase tracking-widest text-secondary mb-1.5">
            <FileText className="w-3.5 h-3.5" />
            <span>Resume Intelligence</span>
          </div>
          <h2 className="font-headline-xl text-xl sm:text-2xl font-bold text-on-surface tracking-tight">
            Optimize your resume against your current career target.
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-on-surface-variant">
            <span>
              Target: <strong className="text-on-surface font-semibold">{targetSummary}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-sm text-[11px] tabular-nums">
              {analysisResult && hasScannedResume
                ? `Latest ATS Match ${analysisResult.matchScore}%`
                : "Not analyzed yet"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 flex-shrink-0 relative z-10">
          <button
            type="button"
            onClick={handleScan}
            disabled={isScanning || isExtractingPdf || !canScan}
            className="magnetic-btn px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-on-primary flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/75"
          >
            {isScanning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Analyzing Resume...</span>
              </>
            ) : (
              <>
                <Radar className="w-4 h-4" />
                <span>Run ATS Scan</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Subtle Workflow Indicator */}
      <nav
        aria-label="Resume intelligence workflow stages"
        className="glass-panel rounded-2xl px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
          <span
            className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
              activeStage === "input"
                ? "glass-active text-secondary"
                : "border-transparent text-on-surface-variant"
            }`}
          >
            1. Resume &amp; Target
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-outline" />
          <span
            className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
              activeStage === "analyze"
                ? "glass-active text-secondary"
                : "border-transparent text-on-surface-variant"
            }`}
          >
            2. Analyze
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-outline" />
          <span
            className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
              activeStage === "results"
                ? "glass-active text-secondary"
                : "border-transparent text-on-surface-variant"
            }`}
          >
            3. ATS Intelligence &amp; Actions
          </span>
        </div>
        <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
          {documentMetrics.words} words · {documentMetrics.bullets.length} bullet lines
        </span>
      </nav>

      {/* Main Split Workspace: Left = Document + Target Editor | Right = ATS Intelligence Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter items-start">
        {/* LEFT COLUMN: Document Editor & Target Controls */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div className="glass-panel-primary rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
            {/* Target Configuration Block */}
            <div className="glass-card rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-secondary" />
                  <h3 className="font-headline-lg text-sm font-semibold text-on-surface">
                    Evaluation Target
                  </h3>
                </div>
                <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                  Synced with Explore
                </span>
              </div>

              <div
                className={`grid grid-cols-1 gap-3.5 ${
                  onChangeExperienceLevel ? "sm:grid-cols-3" : "sm:grid-cols-2"
                }`}
              >
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="resume-target-role"
                    className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider"
                  >
                    Target Role
                  </label>
                  <input
                    id="resume-target-role"
                    type="text"
                    value={targetRole}
                    onChange={(e) => onChangeTargetRole(e.target.value)}
                    placeholder="e.g. Senior React Architect"
                    className="glass-input rounded-xl px-3 py-2 text-xs sm:text-sm placeholder:text-outline"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="resume-target-company"
                    className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider"
                  >
                    Target Company
                  </label>
                  <select
                    id="resume-target-company"
                    value={targetCompany}
                    onChange={(e) => onChangeTargetCompany(e.target.value)}
                    className="glass-input rounded-xl px-3 py-2 text-xs sm:text-sm cursor-pointer"
                  >
                    <option value="" className="bg-background">
                      Select company
                    </option>
                    {companyOptions.map((c) => (
                      <option key={c} value={c} className="bg-background">
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {onChangeExperienceLevel && (
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="resume-experience-level"
                      className="font-mono-sm text-[10px] text-on-surface-variant uppercase tracking-wider"
                    >
                      Experience
                    </label>
                    <select
                      id="resume-experience-level"
                      value={experienceLevel}
                      onChange={(e) => onChangeExperienceLevel(e.target.value)}
                      className="glass-input rounded-xl px-3 py-2 text-xs sm:text-sm cursor-pointer"
                    >
                      {EXPERIENCE_LEVELS.map((lvl) => (
                        <option key={lvl || "unset"} value={lvl} className="bg-background">
                          {lvl || "Not specified"}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {recentTargets.length > 0 && onSelectRecentTarget && (
                <div className="mt-3.5 pt-3 border-t border-white/[0.07] flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant mr-1">
                    Recent:
                  </span>
                  {recentTargets.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectRecentTarget(item)}
                      className="glass-control px-2 py-1 rounded-lg text-[11px] text-on-surface-variant hover:text-secondary cursor-pointer truncate max-w-[200px]"
                    >
                      {item.targetRole} — {item.targetCompany}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Distinct Document Editing Surface */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-3 px-0.5">
                <label
                  htmlFor="resume-plain-text"
                  className="font-headline-lg text-sm font-semibold text-on-surface flex items-center gap-2"
                >
                  <span>Resume Document</span>
                </label>
                <div className="flex items-center gap-3">
                  <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                    {documentMetrics.words > 0
                      ? `${documentMetrics.words} words · ${documentMetrics.lines} lines`
                      : "Empty document"}
                  </span>
                  {!activeUploadedFile && resumeText.trim().length === 0 && (
                    <button
                      type="button"
                      onClick={() => onChangeResumeText(SAMPLE_RESUME_TEXT)}
                      disabled={isScanning || isExtractingPdf}
                      className="text-[11px] font-medium text-secondary hover:underline transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:underline"
                    >
                      Load sample
                    </button>
                  )}
                  {!activeUploadedFile && resumeText.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearEditorText}
                      disabled={isScanning || isExtractingPdf}
                      className="text-[11px] font-medium text-on-surface-variant hover:text-error transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Compact PDF Resume Upload Row */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`rounded-xl px-3.5 py-2.5 border transition-all duration-150 flex flex-wrap items-center justify-between gap-2.5 ${
                  isDraggingFile
                    ? "bg-emerald-500/12 border-emerald-400/55 shadow-[0_0_20px_-8px_rgba(16,185,129,0.35)]"
                    : "glass-card"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={handleFileInputChange}
                  className="sr-only"
                  aria-label="Upload resume PDF"
                />

                {isExtractingPdf ? (
                  <div className="flex items-center gap-2 text-xs text-secondary py-0.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span className="font-medium">Extracting text from PDF...</span>
                  </div>
                ) : activeUploadedFile ? (
                  <>
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="w-7 h-7 rounded-lg bg-emerald-500/14 border border-emerald-400/28 flex items-center justify-center text-secondary shrink-0">
                        <FileText className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-on-surface truncate">
                          {activeUploadedFile.name}
                        </div>
                        <div className="font-mono-sm text-[10px] text-on-surface-variant tabular-nums">
                          {activeUploadedFile.pageCount}{" "}
                          {activeUploadedFile.pageCount === 1 ? "page" : "pages"} ·{" "}
                          {Math.max(1, Math.round(activeUploadedFile.sizeBytes / 1024))} KB
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isScanning}
                        className="glass-control px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-on-surface hover:text-secondary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                      >
                        <RefreshCw className="w-3 h-3 text-secondary" />
                        <span>Replace</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveUploadedPdf}
                        disabled={isScanning}
                        aria-label={`Remove ${activeUploadedFile.name}`}
                        className="glass-control px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-on-surface-variant hover:text-error inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error/70"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isScanning}
                      className="glass-control px-3 py-1.5 rounded-lg text-xs font-semibold text-on-surface hover:text-secondary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                    >
                      <Upload className="w-3.5 h-3.5 text-secondary" />
                      <span>Upload Resume (.pdf)</span>
                    </button>
                    <span className="text-[11px] text-on-surface-variant truncate">
                      {isDraggingFile
                        ? "Drop PDF here to populate editor"
                        : "Drag & drop .pdf or browse · Max 10 MB"}
                    </span>
                  </>
                )}
              </div>

              {uploadError && (
                <div
                  role="alert"
                  className="rounded-xl px-3.5 py-2.5 bg-error/10 border border-error/35 text-error text-xs flex items-start justify-between gap-2.5 animate-fade-blur"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span className="text-on-error-container leading-relaxed">{uploadError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadError(null)}
                    aria-label="Dismiss PDF upload error"
                    className="text-error hover:text-on-error-container p-0.5 rounded cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error/70"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.11] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                <textarea
                  ref={editorRef}
                  id="resume-plain-text"
                  value={resumeText}
                  onChange={(e) => onChangeResumeText(e.target.value)}
                  placeholder="Upload a .pdf resume above or paste your plain-text experience, projects, and skills here..."
                  className="glass-input w-full min-h-[400px] sm:min-h-[440px] rounded-xl p-4 sm:p-5 placeholder:text-outline font-mono text-[12.5px] leading-[1.68] custom-scrollbar resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-on-surface-variant">
                <span>
                  {deterministicReport.wordCount > 0
                    ? `Detected: ${
                        deterministicReport.detectedSections.length > 0
                          ? deterministicReport.detectedSections.join(" · ")
                          : "No standard headers yet"
                      } · ${deterministicReport.quantifiedBulletCount}/${deterministicReport.bulletCount} quantified bullets`
                    : "Use hyphen (-) or bullet lines so accomplishments are easy to compare."}
                </span>
                {!canScan && (
                  <span className="text-error font-medium">
                    Resume text, role, and company required
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: ATS Intelligence Output (Height-locked to eliminate scroll jumps) */}
        <div
          ref={outputColumnRef}
          className="lg:col-span-6 flex flex-col gap-5"
          style={{
            minHeight: lockedOutputHeight ? `${lockedOutputHeight}px` : undefined,
            overflowAnchor: "none",
          }}
        >
          {!isScanning && scanNotice && (
            <div className="glass-active rounded-xl px-4 py-3 text-xs text-secondary flex items-center justify-between gap-3 animate-fade-blur border">
              <div className="flex items-center gap-2 min-w-0">
                <Info className="w-4 h-4 shrink-0" />
                <span>{scanNotice}</span>
              </div>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  aria-label="Dismiss notice"
                  className="text-secondary hover:text-on-surface p-1 rounded-lg cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {!isScanning && scanError && analysisResult && (
            <div
              role="alert"
              className="rounded-xl p-4 bg-error/10 border border-error/35 backdrop-blur-md text-error text-xs flex items-start justify-between gap-3 animate-fade-blur"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold mb-0.5">
                    {isQuotaError ? "AI Service Temporarily Unavailable" : "ATS Re-Scan Failed"}
                  </div>
                  <p className="text-on-error-container leading-relaxed">
                    {scanError} Your latest verified ATS scan below remains preserved.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleScan}
                  disabled={!canScan || isExtractingPdf}
                  className="glass-control px-2.5 py-1.5 rounded-lg border-error/40 text-error text-[11px] font-semibold cursor-pointer"
                >
                  Retry
                </button>
                {onDismissError && (
                  <button
                    type="button"
                    onClick={onDismissError}
                    aria-label="Dismiss error"
                    className="glass-control text-error hover:text-on-error-container p-1.5 rounded-lg cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {isScanning ? (
            /* Restrained AI Processing State */
            <div className="glass-panel-primary ai-processing-panel rounded-2xl p-8 flex flex-col items-center justify-center text-center min-h-[540px]">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center mb-5 shadow-[0_0_24px_-4px_rgba(16,185,129,0.4)]">
                <Loader2 className="w-7 h-7 text-secondary animate-spin" />
              </div>
              <h3 className="font-headline-lg text-lg text-on-surface font-semibold mb-2">
                Analyzing Resume Match
              </h3>
              <p className="text-xs sm:text-sm text-on-surface-variant max-w-sm leading-relaxed mb-5">
                Benchmarking your experience against{" "}
                <span className="text-on-surface font-medium">{targetRole}</span> at{" "}
                <span className="text-on-surface font-medium">{targetCompany}</span>.
              </p>

              <div className="w-full max-w-xs h-1.5 rounded-full ai-shimmer-track mb-5">
                <div className="ai-shimmer-bar rounded-full" />
              </div>

              <div className="glass-card rounded-xl p-4 w-full max-w-sm text-left flex flex-col gap-2.5">
                {RESUME_SCAN_STEPS.map((stepLabel, idx) => {
                  const isDone = idx < scanStep;
                  const isCurrent = idx === scanStep;
                  return (
                    <div
                      key={stepLabel}
                      className={`flex items-center gap-2.5 text-xs transition-colors ${
                        isCurrent
                          ? "text-secondary font-medium"
                          : isDone
                          ? "text-on-surface-variant"
                          : "text-on-surface-variant/45"
                      }`}
                    >
                      {isDone ? (
                        <Check className="w-3.5 h-3.5 text-secondary shrink-0" />
                      ) : isCurrent ? (
                        <Loader2 className="w-3.5 h-3.5 text-secondary animate-spin shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-white/15 shrink-0" />
                      )}
                      <span className="truncate">{stepLabel}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : scanError && !analysisResult ? (
            /* Honest Real Backend Error State (only when no previous valid result exists) */
            <div
              role="alert"
              className="glass-panel-primary rounded-2xl p-7 sm:p-8 border-error/40 flex flex-col items-center justify-center text-center min-h-[540px] animate-fade-blur"
            >
              <div className="w-12 h-12 rounded-2xl bg-error/14 border border-error/35 flex items-center justify-center mb-4 text-error">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="font-headline-lg text-lg text-error font-semibold mb-2">
                {isQuotaError ? "AI Service Temporarily Unavailable" : "ATS Scan Failed"}
              </h3>
              <p className="text-sm text-on-error-container max-w-md leading-relaxed mb-2">
                {scanError}
              </p>
              <p className="text-xs text-on-surface-variant max-w-md leading-relaxed mb-6">
                Your resume document and target configuration remain preserved on the left.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleScan}
                  disabled={!canScan || isExtractingPdf}
                  className="glass-control px-5 py-2.5 rounded-xl border-error/40 bg-error/12 hover:bg-error/22 text-error text-xs font-semibold flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error/70"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry ATS Scan</span>
                </button>
                {onDismissError && (
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="glass-control px-4 py-2.5 rounded-xl text-xs font-medium text-on-surface-variant hover:text-on-surface flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Dismiss</span>
                  </button>
                )}
              </div>
            </div>
          ) : analysisResult ? (
            /* STRUCTURED 7-LEVEL ATS INTELLIGENCE RESULTS */
            <div className="flex flex-col gap-5 animate-fade-blur">
              {/* LEVEL 1 & LEVEL 2: Overall ATS Match + Score Breakdown */}
              <section
                aria-labelledby="ats-overall-heading"
                {...spotlight}
                className="glass-panel-ai glass-spotlight rounded-2xl p-6"
              >
                <div className="flex items-start justify-between gap-3 mb-5 relative z-10">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl bg-emerald-500/16 border border-emerald-400/30 flex items-center justify-center text-secondary">
                      <BarChart3 className="w-4 h-4" />
                    </span>
                    <div>
                      <h3
                        id="ats-overall-heading"
                        className="font-headline-lg text-base font-semibold text-on-surface"
                      >
                        ATS Match Intelligence
                      </h3>
                      <p className="text-xs text-on-surface-variant">
                        {targetRole} · {targetCompany}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-sm text-[11px] text-secondary">
                    {getMatchTierLabel(analysisResult.matchScore)}
                  </span>
                </div>

                {/* Level 1: Primary ATS Score */}
                <div className="glass-card rounded-xl p-5 mb-4 relative z-10">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <div className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                        Overall ATS Match Score
                      </div>
                      <div className="font-display-lg text-4xl sm:text-5xl font-bold text-secondary mt-1 tracking-tight tabular-nums">
                        <AnimatedMetricValue value={analysisResult.matchScore} suffix="%" />
                      </div>
                    </div>
                    <p className="text-xs text-on-surface-variant max-w-xs leading-relaxed">
                      Estimated ATS compatibility based on role keywords, technical depth, and requirement alignment.
                    </p>
                  </div>
                  <div className="w-full bg-white/[0.06] rounded-full h-2 overflow-hidden mt-4">
                    <div
                      className="bg-gradient-to-r from-emerald-500 to-emerald-300 h-full rounded-full transition-all duration-500"
                      style={{ width: `${analysisResult.matchScore}%` }}
                    />
                  </div>
                </div>

                {/* Level 2: Real API Score Breakdown (Expandable Context Cards) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 relative z-10">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedBreakdown((prev) => (prev === "match" ? null : "match"))
                    }
                    aria-expanded={expandedBreakdown === "match"}
                    className="glass-card-interactive rounded-xl p-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                        Keyword &amp; Role Alignment
                      </span>
                      {expandedBreakdown === "match" ? (
                        <ChevronUp className="w-3.5 h-3.5 text-secondary shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
                      )}
                    </div>
                    <div className="font-display-lg text-2xl font-bold text-on-surface mt-1.5 tabular-nums">
                      {analysisResult.matchScore}%
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1 tabular-nums">
                      {analysisResult.atsKeywords.length} critical role terms missing
                    </p>
                    {expandedBreakdown === "match" && (
                      <p className="text-xs text-on-surface-variant mt-2.5 pt-2.5 border-t border-white/[0.08] leading-relaxed animate-fade-blur">
                        Driven by how closely your experience reflects keywords expected for {targetRole} candidates at {targetCompany}.
                      </p>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedBreakdown((prev) => (prev === "strength" ? null : "strength"))
                    }
                    aria-expanded={expandedBreakdown === "strength"}
                    className="glass-card-interactive rounded-xl p-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                        Formatting &amp; Impact Depth
                      </span>
                      {expandedBreakdown === "strength" ? (
                        <ChevronUp className="w-3.5 h-3.5 text-secondary shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
                      )}
                    </div>
                    <div className="font-display-lg text-2xl font-bold text-on-surface mt-1.5 tabular-nums">
                      {analysisResult.strengthScore}%
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1 tabular-nums">
                      {analysisResult.suggestedBulletPoints.length} X-Y-Z rewrites prepared
                    </p>
                    {expandedBreakdown === "strength" && (
                      <p className="text-xs text-on-surface-variant mt-2.5 pt-2.5 border-t border-white/[0.08] leading-relaxed animate-fade-blur">
                        Reflects resume readability, structural clarity, and measurable outcome strength across your experience bullets.
                      </p>
                    )}
                  </button>
                </div>
              </section>

              {/* LEVEL 3: Missing Keywords (Interactive & Actionable) */}
              <section
                aria-labelledby="missing-keywords-heading"
                className="glass-panel-primary rounded-2xl p-6"
              >
                <div className="flex items-center justify-between gap-3 mb-2">
                  <h3
                    id="missing-keywords-heading"
                    className="font-headline-lg text-base font-semibold text-on-surface flex items-center gap-2"
                  >
                    <Target className="w-4 h-4 text-secondary" />
                    <span>Missing Role Keywords</span>
                  </h3>
                  <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                    {analysisResult.atsKeywords.length} flagged
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant mb-4 leading-relaxed">
                  Select a keyword for guidance, or copy terms that reflect your authentic experience:
                </p>

                <div className="flex flex-wrap gap-2">
                  {analysisResult.atsKeywords.map((kw) => {
                    const isSelected = selectedKeyword === kw;
                    const isAddedToDraft =
                      deterministicReport.keywordCoverage.matchedInText.includes(kw);
                    return (
                      <button
                        key={kw}
                        type="button"
                        onClick={() => setSelectedKeyword(isSelected ? null : kw)}
                        aria-pressed={isSelected}
                        className={`px-3 py-1.5 rounded-xl border font-mono-sm text-xs transition-all duration-150 cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                          isSelected
                            ? "glass-active text-secondary"
                            : isAddedToDraft
                            ? "bg-emerald-500/10 border-emerald-400/35 text-secondary"
                            : "glass-control text-on-surface hover:text-secondary"
                        }`}
                      >
                        {isAddedToDraft ? (
                          <Check className="w-3 h-3 shrink-0" />
                        ) : (
                          <span>+</span>
                        )}
                        <span>{kw}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedKeyword && (
                  <div className="mt-4 glass-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 animate-fade-blur">
                    <div className="min-w-0 flex-1">
                      <div className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary">
                        Keyword Action · {selectedKeyword}
                      </div>
                      <p className="text-xs text-on-surface mt-1 leading-relaxed">
                        Integrate <strong className="text-secondary">{selectedKeyword}</strong> into a relevant experience bullet or technical skills line for {targetRole}.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyKeyword(selectedKeyword)}
                        className="glass-control px-3 py-1.5 rounded-lg text-xs font-medium text-on-surface hover:text-secondary flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedKeyword === selectedKeyword ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-secondary" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={focusEditor}
                        className="glass-control px-3 py-1.5 rounded-lg text-xs font-semibold text-secondary hover:text-on-surface cursor-pointer"
                      >
                        Edit Resume
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* LEVEL 4: Recruiter Assessment & Evidence-Based Observations */}
              <section
                aria-labelledby="recruiter-assessment-heading"
                className="glass-panel-primary rounded-2xl p-6"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3
                    id="recruiter-assessment-heading"
                    className="font-headline-lg text-base font-semibold text-on-surface flex items-center gap-2"
                  >
                    <Layers className="w-4 h-4 text-indigo-400" />
                    <span>Recruiter Assessment &amp; Observations</span>
                  </h3>
                  <span className="font-mono-sm text-[11px] text-on-surface-variant">
                    ATS Audit
                  </span>
                </div>
                <div className="glass-card rounded-xl p-4 sm:p-5 text-xs sm:text-sm text-on-surface leading-relaxed">
                  {analysisResult.feedback}
                </div>
              </section>

              {/* LEVEL 5 & LEVEL 6: Measurable Impact & X-Y-Z Bullet Rewrites */}
              <section
                aria-labelledby="xyz-rewrites-heading"
                className="glass-panel-primary rounded-2xl p-6"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3
                    id="xyz-rewrites-heading"
                    className="font-headline-lg text-base font-semibold text-on-surface flex items-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-indigo-400" />
                    <span>Suggested X-Y-Z Impact Rewrites</span>
                  </h3>
                  <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                    {analysisResult.suggestedBulletPoints.length} suggestions
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant mb-4 leading-relaxed">
                  Compare against your current bullets and adapt metrics strictly with your own verified outcomes:
                </p>

                <div className="flex flex-col gap-3">
                  {analysisResult.suggestedBulletPoints.map((bullet, idx) => {
                    const isComparing = expandedCompareIdx === idx;
                    const currentSampleBullet = documentMetrics.bullets[idx];
                    return (
                      <div key={idx} className="glass-card rounded-xl p-4 flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="font-mono-sm text-[11px] text-secondary font-semibold mt-0.5 tabular-nums shrink-0">
                              0{idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary mb-1">
                                Suggested X-Y-Z Direction
                              </div>
                              <p className="text-xs sm:text-[13px] text-on-surface leading-relaxed">
                                {bullet}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => copyBullet(bullet, idx)}
                            className="glass-control text-on-surface-variant hover:text-secondary p-2 rounded-lg flex-shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
                            title="Copy suggested bullet"
                            aria-label={`Copy suggested accomplishment ${idx + 1}`}
                          >
                            {copiedBulletIdx === idx ? (
                              <Check className="w-3.5 h-3.5 text-secondary" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {currentSampleBullet && (
                          <div className="border-t border-white/[0.07] pt-2.5 flex flex-col gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCompareIdx(isComparing ? null : idx)
                              }
                              aria-expanded={isComparing}
                              className="self-start text-[11px] font-medium text-on-surface-variant hover:text-secondary flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:underline"
                            >
                              {isComparing ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isComparing
                                  ? "Hide current bullet comparison"
                                  : "Compare with current resume bullet"}
                              </span>
                            </button>

                            {isComparing && (
                              <div className="rounded-lg bg-white/[0.025] border border-white/[0.07] p-3 text-xs text-on-surface-variant leading-relaxed animate-fade-blur">
                                <span className="font-mono-sm text-[10px] uppercase tracking-wider text-outline block mb-1">
                                  Current Resume Bullet #{idx + 1}
                                </span>
                                {currentSampleBullet}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* LEVEL 7: Recommended Skill Improvements & Next Actions */}
              <section
                aria-labelledby="recommended-improvements-heading"
                className="glass-panel-primary rounded-2xl p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3
                    id="recommended-improvements-heading"
                    className="font-headline-lg text-base font-semibold text-on-surface flex items-center gap-2"
                  >
                    <TrendingUp className="w-4 h-4 text-secondary" />
                    <span>Priority Skill Improvements</span>
                  </h3>
                  {onNavigate && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate(ActiveTab.COPILOT)}
                        className="glass-control px-3 py-1.5 rounded-lg text-xs font-semibold text-secondary hover:text-on-surface flex items-center gap-1 cursor-pointer"
                      >
                        <span>Strategize in Copilot</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2.5">
                  {analysisResult.recommendedSkills.map((sk) => (
                    <div
                      key={sk.name}
                      className="glass-card rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <span className="text-xs sm:text-sm font-medium text-on-surface truncate">
                        {sk.name}
                      </span>
                      <span
                        className={`font-mono-sm text-[11px] uppercase tracking-wider font-semibold shrink-0 ${
                          sk.priority === "High"
                            ? "text-error"
                            : sk.priority === "Med"
                            ? "text-secondary"
                            : "text-on-surface-variant"
                        }`}
                      >
                        {sk.priority} Priority
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            /* Intentional Contextual Empty State (No Duplicate Scan CTA) */
            <div className="glass-panel-primary rounded-2xl p-8 flex flex-col items-center justify-center text-center min-h-[540px]">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center mb-4 text-secondary">
                <Radar className="w-6 h-6" />
              </div>
              <h3 className="font-headline-lg text-lg text-on-surface font-semibold mb-2 text-balance">
                Your ATS baseline is ready to generate
              </h3>
              <p className="text-xs sm:text-sm text-on-surface-variant max-w-md leading-relaxed">
                {canScan
                  ? `Use Run ATS Scan in the header above to benchmark your current resume against ${targetSummary}.`
                  : "Upload a PDF or enter your resume text along with a target role and company, then use Run ATS Scan above."}
              </p>
            </div>
          )}

          {/* Compact Secondary Scan History Section */}
          <section
            aria-labelledby="scan-history-heading"
            className="glass-panel rounded-2xl p-5"
          >
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-on-surface-variant" />
                <h3
                  id="scan-history-heading"
                  className="font-headline-lg text-sm font-semibold text-on-surface"
                >
                  Session Scan History
                </h3>
              </div>
              <span className="font-mono-sm text-[11px] text-on-surface-variant tabular-nums">
                {scanHistory.length} {scanHistory.length === 1 ? "scan" : "scans"}
              </span>
            </div>

            {orderedHistory.length === 0 ? (
              <div className="text-xs text-on-surface-variant py-2">
                No previous scans in this session. Completed ATS evaluations appear here with score deltas.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.07] border-t border-white/[0.07]">
                {orderedHistory.slice(0, 5).map((snap, idx) => {
                  const previousScan = orderedHistory[idx + 1];
                  const delta = previousScan
                    ? snap.matchScore - previousScan.matchScore
                    : null;
                  return (
                    <div
                      key={snap.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-on-surface truncate block">
                          {snap.targetRole} · {snap.targetCompany}
                        </span>
                        <span className="font-mono-sm text-[10px] text-on-surface-variant tabular-nums">
                          {snap.dateKey} · {snap.timestamp}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono-sm tabular-nums shrink-0">
                        <span className="text-secondary font-semibold">
                          {snap.matchScore}% match
                        </span>
                        {delta !== null && (
                          <span
                            className={`text-[11px] ${
                              delta > 0
                                ? "text-secondary"
                                : delta < 0
                                ? "text-error"
                                : "text-on-surface-variant"
                            }`}
                          >
                            {delta > 0 ? `+${delta}%` : `${delta}%`}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
