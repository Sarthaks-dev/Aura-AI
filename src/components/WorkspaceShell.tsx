import { ReactNode, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Compass,
  FileText,
  Menu,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import { ActiveTab } from "../types";

interface WorkspaceShellProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab, options?: { insightsSection?: "radar" | "roadmap" }) => void;
  onBackToLanding: () => void;
  targetRole: string;
  targetCompany: string;
  children: ReactNode;
}

const NAV_ITEMS: {
  tab: ActiveTab;
  label: string;
  subtitle: string;
  icon: typeof Compass;
}[] = [
  {
    tab: ActiveTab.EXPLORE,
    label: "Explore",
    subtitle: "Career overview",
    icon: Compass,
  },
  {
    tab: ActiveTab.RESUME,
    label: "Resume",
    subtitle: "ATS optimization",
    icon: FileText,
  },
  {
    tab: ActiveTab.COPILOT,
    label: "Copilot",
    subtitle: "AI strategist",
    icon: Sparkles,
  },
  {
    tab: ActiveTab.INSIGHTS,
    label: "Insights",
    subtitle: "Skills & roadmaps",
    icon: TrendingUp,
  },
];

export default function WorkspaceShell({
  activeTab,
  onSelectTab,
  onBackToLanding,
  targetRole,
  targetCompany,
  children,
}: WorkspaceShellProps) {
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!isMobileNavOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMobileNavOpen]);

  const handleNavClick = (tab: ActiveTab) => {
    setIsMobileNavOpen(false);
    onSelectTab(tab);
  };

  const quickAction =
    activeTab === ActiveTab.RESUME
      ? { label: "Ask Copilot", tab: ActiveTab.COPILOT, icon: Sparkles }
      : { label: "ATS Scanner", tab: ActiveTab.RESUME, icon: FileText };

  const QuickActionIcon = quickAction.icon;
  const activeMeta = NAV_ITEMS.find((n) => n.tab === activeTab);
  const targetSummary = [targetRole.trim(), targetCompany.trim()].filter(Boolean).join(" · ");

  return (
    <div className="min-h-screen flex workspace-canvas-bg text-on-surface antialiased selection:bg-secondary selection:text-on-secondary">
      {/* Desktop & Tablet Floating Compact Glass Rail */}
      <aside
        aria-label="Workspace Navigation Rail"
        className="hidden md:flex sticky top-4 h-[calc(100vh-2rem)] my-4 ml-4 w-[70px] flex-shrink-0 rounded-2xl glass-rail flex-col items-center justify-between py-3.5 px-2.5 z-30"
      >
        {/* Top Brand Mark */}
        <div className="flex flex-col items-center w-full">
          <div className="relative group flex justify-center">
            <button
              type="button"
              onClick={onBackToLanding}
              aria-label="Aura AI — Return to Landing Overview"
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-emerald-700 border border-emerald-200/40 flex items-center justify-center text-on-primary font-headline-lg font-bold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_20px_-4px_rgba(16,185,129,0.5)] hover:-translate-y-[1.5px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_12px_24px_-4px_rgba(16,185,129,0.62)] active:scale-[0.95] transition-all duration-200 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1015]"
            >
              A
            </button>
            <div
              role="tooltip"
              className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 -translate-y-1/2 z-50 glass-tooltip rounded-xl px-3 py-1.5 whitespace-nowrap opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150 ease-out"
            >
              <span className="font-label-md text-xs font-semibold text-on-surface">
                Aura AI
              </span>
              <span className="text-[11px] text-on-surface-variant ml-1.5">
                · Landing Overview
              </span>
            </div>
          </div>

          <div className="w-8 h-px bg-white/[0.1] mt-3.5 mb-4" aria-hidden="true" />

          {/* Icon-First Primary Navigation */}
          <nav aria-label="Primary Workspace" className="flex flex-col items-center gap-2.5 w-full">
            {NAV_ITEMS.map(({ tab, label, subtitle, icon: Icon }) => {
              const isActive = activeTab === tab;
              return (
                <div key={tab} className="relative group flex items-center justify-center w-full">
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute -left-[10px] top-1/2 -translate-y-1/2 w-[3.5px] h-6 rounded-full bg-secondary shadow-[0_0_12px_rgba(52,211,153,0.75)]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleNavClick(tab)}
                    aria-label={`${label} — ${subtitle}`}
                    aria-current={isActive ? "page" : undefined}
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-all duration-200 ease-out cursor-pointer active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1015] ${
                      isActive
                        ? "glass-active text-secondary"
                        : "bg-white/[0.02] border-transparent text-on-surface-variant hover:text-on-surface hover:bg-white/[0.09] hover:border-white/[0.16] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_6px_16px_-6px_rgba(16,185,129,0.2)]"
                    }`}
                  >
                    <Icon
                      className={`w-[19px] h-[19px] transition-transform duration-200 ${
                        isActive
                          ? "drop-shadow-[0_0_8px_rgba(52,211,153,0.5)]"
                          : "group-hover:scale-105"
                      }`}
                      strokeWidth={isActive ? 2.1 : 1.85}
                    />
                  </button>

                  {/* Animated Glass Tooltip */}
                  <div
                    role="tooltip"
                    className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 -translate-y-1/2 z-50 glass-tooltip rounded-xl px-3 py-1.5 whitespace-nowrap opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150 ease-out"
                  >
                    <span className="font-label-md text-xs font-semibold text-on-surface">
                      {label}
                    </span>
                    <span className="text-[11px] text-on-surface-variant ml-1.5">
                      · {subtitle}
                    </span>
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Functional Utility Controls */}
        <div className="flex flex-col items-center gap-2.5 w-full">
          <div className="w-8 h-px bg-white/[0.1] mb-1" aria-hidden="true" />

          {/* Active Career Target Shortcut */}
          <div className="relative group flex items-center justify-center w-full">
            <button
              type="button"
              onClick={() => handleNavClick(ActiveTab.RESUME)}
              aria-label={`Configure Active Target: ${targetSummary || "Not specified"}`}
              className="w-11 h-11 rounded-xl border border-transparent bg-white/[0.02] text-on-surface-variant hover:text-secondary hover:bg-white/[0.09] hover:border-white/[0.16] hover:-translate-y-[1px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_6px_16px_-6px_rgba(16,185,129,0.18)] active:scale-[0.94] transition-all duration-200 ease-out flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1015]"
            >
              <Target className="w-[18px] h-[18px] group-hover:scale-105 transition-transform" strokeWidth={1.85} />
            </button>
            <div
              role="tooltip"
              className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 -translate-y-1/2 z-50 glass-tooltip rounded-xl px-3 py-1.5 whitespace-nowrap opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150 ease-out"
            >
              <span className="font-label-md text-xs font-semibold text-on-surface">
                Target
              </span>
              <span className="text-[11px] text-on-surface-variant ml-1.5">
                · {targetSummary || "Not set"}
              </span>
            </div>
          </div>

          {/* Return to Landing Overview */}
          <div className="relative group flex items-center justify-center w-full">
            <button
              type="button"
              onClick={onBackToLanding}
              aria-label="Return to Landing Overview"
              className="w-11 h-11 rounded-xl border border-transparent bg-white/[0.02] text-on-surface-variant hover:text-on-surface hover:bg-white/[0.09] hover:border-white/[0.16] hover:-translate-y-[1px] active:scale-[0.94] transition-all duration-200 ease-out flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d1015]"
            >
              <ArrowLeft className="w-[18px] h-[18px] group-hover:-translate-x-0.5 transition-transform" strokeWidth={1.85} />
            </button>
            <div
              role="tooltip"
              className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 -translate-y-1/2 z-50 glass-tooltip rounded-xl px-3 py-1.5 whitespace-nowrap opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 group-focus-within:opacity-100 group-focus-within:translate-x-0 transition-all duration-150 ease-out"
            >
              <span className="font-label-md text-xs font-semibold text-on-surface">
                Landing Overview
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer (< md) */}
      {isMobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setIsMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile Navigation"
            className="relative w-72 max-w-[85vw] h-full glass-rail rounded-r-2xl border-l-0 p-4 flex flex-col z-10"
          >
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.09]">
              <button
                type="button"
                onClick={() => {
                  setIsMobileNavOpen(false);
                  onBackToLanding();
                }}
                className="flex items-center gap-3 text-left rounded-xl p-1.5 -m-1.5 hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
              >
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-700 border border-emerald-200/35 flex items-center justify-center text-on-primary font-bold text-sm shadow-glow flex-shrink-0">
                  A
                </div>
                <div>
                  <div className="font-headline-lg text-sm font-bold text-on-surface">
                    Aura AI
                  </div>
                  <div className="font-mono-sm text-[11px] text-on-surface-variant">
                    Career Workspace
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setIsMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="glass-control min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav
              aria-label="Mobile Workspace Navigation"
              className="flex-1 py-5 flex flex-col gap-2 overflow-y-auto custom-scrollbar"
            >
              {NAV_ITEMS.map(({ tab, label, subtitle, icon: Icon }) => {
                const isActive = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => handleNavClick(tab)}
                    aria-current={isActive ? "page" : undefined}
                    className={`w-full min-h-[46px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-left border transition-all duration-200 cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70 ${
                      isActive
                        ? "glass-active text-on-surface"
                        : "bg-white/[0.02] border-transparent text-on-surface-variant hover:text-on-surface hover:bg-white/[0.06] hover:border-white/[0.1]"
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 border ${
                        isActive
                          ? "bg-emerald-500/20 border-emerald-400/40 text-secondary"
                          : "bg-white/[0.05] border-white/[0.09] text-on-surface-variant"
                      }`}
                    >
                      <Icon className="w-4 h-4" strokeWidth={1.9} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-label-md text-sm font-semibold whitespace-nowrap">
                        {label}
                      </span>
                      <span className="block text-[11px] text-on-surface-variant truncate">
                        {subtitle}
                      </span>
                    </span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-5 rounded-full bg-secondary flex-shrink-0 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="pt-4 border-t border-white/[0.09] flex flex-col gap-3">
              <button
                type="button"
                onClick={() => handleNavClick(ActiveTab.RESUME)}
                className="glass-card-interactive w-full text-left rounded-xl px-3.5 py-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
              >
                <div className="font-mono-sm text-[10px] uppercase tracking-wider text-secondary mb-1">
                  Active Target
                </div>
                <div className="text-xs font-semibold text-on-surface truncate">
                  {targetRole.trim() || "Not specified"}
                </div>
                <div className="text-[11px] text-on-surface-variant truncate mt-0.5">
                  {targetCompany.trim() || "No company selected"}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMobileNavOpen(false);
                  onBackToLanding();
                }}
                className="glass-control w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Landing Overview</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Connected Compact Workspace Top Bar */}
        <header className="sticky top-0 z-20 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4">
          <div className="max-w-[1400px] mx-auto glass-nav border rounded-2xl h-14 px-3.5 sm:px-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setIsMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="md:hidden glass-control min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
              >
                <Menu className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
                <button
                  type="button"
                  onClick={onBackToLanding}
                  className="hidden sm:inline text-on-surface-variant hover:text-secondary transition-colors font-medium cursor-pointer focus-visible:outline-none focus-visible:underline"
                >
                  Aura AI
                </button>
                <span className="text-outline hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <h1 className="font-headline-lg font-semibold text-on-surface truncate">
                  {activeTab}
                </h1>
                {activeMeta && (
                  <span className="hidden md:inline text-xs text-on-surface-variant truncate">
                    · {activeMeta.subtitle}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-shrink-0">
              <button
                type="button"
                onClick={() => onSelectTab(ActiveTab.RESUME)}
                title="Configure target role and company"
                className="hidden lg:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl glass-control text-xs text-on-surface-variant hover:text-on-surface cursor-pointer max-w-[290px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
              >
                <span className="w-5 h-5 rounded-md bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-secondary shrink-0">
                  <Target className="w-3 h-3" />
                </span>
                <span className="truncate font-medium text-on-surface">
                  {targetSummary || "Set target role"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab(quickAction.tab)}
                className="glass-active border px-3.5 py-1.5 rounded-xl text-xs font-semibold text-on-surface hover:brightness-110 hover:-translate-y-[1px] active:scale-[0.98] transition-all duration-150 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/70"
              >
                <QuickActionIcon className="w-3.5 h-3.5 text-secondary" />
                <span>{quickAction.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-secondary" />
              </button>
            </div>
          </div>
        </header>

        {/* Active Workspace Viewport with Subtle Section Enter Transition */}
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
          <div key={activeTab} className="workspace-section-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
