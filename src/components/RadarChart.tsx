import { useState } from "react";
import { X } from "lucide-react";
import { SkillGap } from "../types";

interface RadarChartProps {
  skills: SkillGap[];
}

export default function RadarChart({ skills }: RadarChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const activeIndex = hoveredIndex !== null ? hoveredIndex : selectedIndex;

  const size = 320;
  const center = size / 2;
  const radius = center - 40;
  const totalAxes = skills.length;

  if (totalAxes < 3) {
    return (
      <div
        className="glass-card rounded-2xl p-5 flex items-center justify-center text-center min-h-[200px]"
        id="radar-chart-container"
      >
        <p className="text-xs text-on-surface-variant max-w-xs leading-relaxed">
          No verified skill evidence yet. Run an ATS scan or generate a roadmap to map at least 3 skill axes.
        </p>
      </div>
    );
  }

  const getCoordinates = (value: number, angleIndex: number) => {
    const r = (value / 100) * radius;
    const angle = (angleIndex * (2 * Math.PI)) / totalAxes - Math.PI / 2;
    return {
      x: center + r * Math.cos(angle),
      y: center + r * Math.sin(angle),
    };
  };

  const gridLevels = [20, 40, 60, 80, 100];

  const marketPoints = skills
    .map((skill, index) => {
      const coords = getCoordinates(skill.marketDemand, index);
      return `${coords.x},${coords.y}`;
    })
    .join(" ");

  const userPoints = skills
    .map((skill, index) => {
      const coords = getCoordinates(skill.userScore, index);
      return `${coords.x},${coords.y}`;
    })
    .join(" ");

  return (
    <div
      className="glass-card rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center relative"
      id="radar-chart-container"
    >
      {/* Clean Chart Legend */}
      <div className="w-full flex items-center justify-center gap-5 text-[11px] font-mono-sm text-on-surface-variant mb-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/35 border border-emerald-400" />
          <span>Your profile</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-indigo-400/20 border border-indigo-400" />
          <span>Market demand</span>
        </span>
      </div>

      <svg
        width={size}
        height={size}
        className="overflow-visible max-w-full drop-shadow-[0_0_16px_rgba(16,185,129,0.14)]"
        role="img"
        aria-label="Skill proficiency versus market demand radar chart"
      >
        {/* Radial Grid Rings */}
        {gridLevels.map((level) => {
          const points = skills
            .map((_, index) => {
              const coords = getCoordinates(level, index);
              return `${coords.x},${coords.y}`;
            })
            .join(" ");
          return (
            <polygon
              key={`grid-${level}`}
              points={points}
              fill="none"
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth="1"
            />
          );
        })}

        {/* Axes lines + labels */}
        {skills.map((skill, index) => {
          const coords = getCoordinates(100, index);
          const labelCoords = getCoordinates(118, index);
          const isHighlighted = activeIndex === index;

          return (
            <g key={`axis-${index}`}>
              <line
                x1={center}
                y1={center}
                x2={coords.x}
                y2={coords.y}
                stroke={isHighlighted ? "rgba(52, 211, 153, 0.55)" : "rgba(255, 255, 255, 0.12)"}
                strokeDasharray="2,2"
                className="transition-colors duration-200"
              />
              <text
                x={labelCoords.x}
                y={labelCoords.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className={`font-mono text-[9px] uppercase tracking-wider font-semibold cursor-pointer transition-colors ${
                  isHighlighted ? "fill-secondary" : "fill-on-surface-variant"
                }`}
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
                onClick={() => setSelectedIndex(selectedIndex === index ? null : index)}
              >
                {skill.name.length > 14 ? `${skill.name.slice(0, 12)}…` : skill.name}
              </text>
            </g>
          );
        })}

        {/* Market Demand Area (Indigo dashed) */}
        <polygon
          points={marketPoints}
          fill="rgba(99, 102, 241, 0.08)"
          stroke="#818cf8"
          strokeWidth="1.5"
          className="transition-all duration-300"
          strokeDasharray="4,2"
        />

        {/* User Score Area (Emerald fill) */}
        <polygon
          points={userPoints}
          fill="rgba(16, 185, 129, 0.20)"
          stroke="#10b981"
          strokeWidth="2.25"
          className="transition-all duration-300"
        />

        {/* Interactive Nodes */}
        {skills.map((skill, index) => {
          const marketCoords = getCoordinates(skill.marketDemand, index);
          const userCoords = getCoordinates(skill.userScore, index);
          const isHighlighted = activeIndex === index;
          const isDimmed = activeIndex !== null && !isHighlighted;

          return (
            <g
              key={`dots-${index}`}
              tabIndex={0}
              role="button"
              aria-label={`${skill.name}: Expertise ${skill.userScore}%, Market ${skill.marketDemand}%`}
              aria-pressed={selectedIndex === index}
              className="cursor-pointer focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-secondary"
              onMouseEnter={() => setHoveredIndex(index)}
              onMouseLeave={() => setHoveredIndex(null)}
              onFocus={() => setHoveredIndex(index)}
              onBlur={() => setHoveredIndex(null)}
              onClick={() => setSelectedIndex(selectedIndex === index ? null : index)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedIndex(selectedIndex === index ? null : index);
                }
              }}
            >
              <circle
                cx={marketCoords.x}
                cy={marketCoords.y}
                r={isHighlighted ? 5.5 : 3.5}
                fill="#0b0e12"
                stroke="#818cf8"
                strokeWidth="2"
                opacity={isDimmed ? 0.35 : 1}
                className="transition-all duration-150"
              />
              <circle
                cx={userCoords.x}
                cy={userCoords.y}
                r={isHighlighted ? 7 : 4.5}
                fill="#0b0e12"
                stroke="#10b981"
                strokeWidth="2.5"
                opacity={isDimmed ? 0.35 : 1}
                className="transition-all duration-150"
              />
            </g>
          );
        })}
      </svg>

      {/* Contextual Glass Inspector Box */}
      <div className="mt-4 glass-panel rounded-xl px-4 py-2.5 w-full max-w-[300px] min-h-[58px] flex flex-col justify-center">
        {activeIndex !== null && skills[activeIndex] ? (
          (() => {
            const activeSkill = skills[activeIndex];
            const delta = activeSkill.userScore - activeSkill.marketDemand;
            return (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono-sm text-xs text-secondary font-semibold truncate">
                    {activeSkill.name}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono-sm mt-1 tabular-nums">
                    <span className="text-on-surface-variant">
                      Est. <strong className="text-secondary">{activeSkill.userScore}%</strong>
                    </span>
                    <span className="text-on-surface-variant">
                      Market <strong className="text-indigo-300">{activeSkill.marketDemand}%</strong>
                    </span>
                    <span
                      className={
                        delta < 0
                          ? "text-error font-medium"
                          : "text-secondary font-medium"
                      }
                    >
                      {delta > 0 ? `+${delta}%` : `${delta}%`}
                    </span>
                  </div>
                </div>
                {selectedIndex !== null && hoveredIndex === null && (
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(null)}
                    aria-label="Clear selected skill"
                    className="glass-control w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer flex-shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })()
        ) : (
          <div className="text-on-surface-variant text-[11px] text-center">
            Hover, click, or tab to any radar node to inspect gaps
          </div>
        )}
      </div>
    </div>
  );
}
