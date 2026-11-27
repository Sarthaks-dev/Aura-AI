import { SkillGap, RoadmapStep, ResumeAnalysisResult } from "./types";

export const DEFAULT_RESUME_TEXT = `SARTHAK MISHRA
Full-Stack Web Developer

EXPERIENCE:
Software Engineer at TechCorp (2023 - Present)
- Built user interfaces using React and state management libraries.
- Worked on improving website performance and load times.
- Collaborated with product designers to implement new layouts.
- Assisted backend team in setting up simple database queries and Node APIs.

Frontend Developer at StartupInc (2021 - 2023)
- Maintained client-facing web portals using React and CSS modules.
- Solved styling issues and supported cross-browser compatibility.
- Integrated REST APIs and handled simple forms.

EDUCATION:
BS in Computer Science (Graduated 2021)`;

export const DEFAULT_RESUME_ANALYSIS: ResumeAnalysisResult = {
  matchScore: 86,
  strengthScore: 80,
  atsKeywords: [
    "GraphQL",
    "WebGL",
    "System Design",
    "AWS Lambda",
    "Tailwind CSS v4",
    "Distributed Caching"
  ],
  suggestedBulletPoints: [
    "Redesigned the primary checkout flow using React and optimized state rendering, improving paint-times by 42% and increasing successful conversion rate by 6.4%.",
    "Architected dynamic data pipelines with GraphQL subgraphs and CDN caching, reducing server response latency from 450ms to 95ms under peak loads.",
    "Bypassed core visual limitations by implementing customizable WebGL shaders, driving 85% higher engagement on product configuration maps."
  ],
  recommendedSkills: [
    { name: "GraphQL", priority: "High" },
    { name: "System Design", priority: "Med" },
    { name: "AWS", priority: "Low" }
  ],
  feedback: "The layout is extremely clean and clear. However, the experience descriptions are highly task-oriented rather than achievement-oriented. Rewriting bullets using the Google X-Y-Z formula (Accomplished [X] as measured by [Y], by doing [Z]) will dramatically improve ATS scanning scores."
};

export const DEFAULT_SKILL_GAPS: SkillGap[] = [
  { name: "React / Next.js", userScore: 90, marketDemand: 95, priority: "Low" },
  { name: "WebGL / Three.js", userScore: 35, marketDemand: 85, priority: "High" },
  { name: "Python / AI Orchestration", userScore: 50, marketDemand: 80, priority: "Med" },
  { name: "GraphQL & Subgraphs", userScore: 40, marketDemand: 75, priority: "High" },
  { name: "System Design", userScore: 55, marketDemand: 90, priority: "Med" },
  { name: "AWS Services", userScore: 60, marketDemand: 70, priority: "Low" }
];

export const DEFAULT_ROADMAP: RoadmapStep[] = [
  {
    id: "step-1",
    title: "Phase 1: Advanced Frontend & Design Systems",
    role: "Senior Front-End Eng. Candidate",
    status: "active",
    duration: "1-2 Months",
    description: "Deep dive into state synchronization models, composite component design patterns, and performance benchmarking workflows.",
    milestones: [
      "Implement a fully fluid, custom custom theme compiler with zero runtime overhead",
      "Benchmark React render loops and reduce overall bundle size by 30%",
      "Review high-impact UI patterns like fluid typography and container queries"
    ]
  },
  {
    id: "step-2",
    title: "Phase 2: Graphics & Performance Engineering",
    role: "WebGL & Spatial Integrations Lead",
    status: "locked",
    duration: "2-3 Months",
    description: "Acquire intermediate WebGL shader syntax, study matrix transformations, and build low-latency 3D particle controllers.",
    milestones: [
      "Implement a custom, responsive simplex noise WebGL background shader",
      "Develop an interactive Three.js constellation linking system with raycasting",
      "Optimize GPU memory allocations and maintain 60FPS on high-density displays"
    ]
  },
  {
    id: "step-3",
    title: "Phase 3: High-Scale Systems & Architecture",
    role: "Staff Platform & Tech Lead",
    status: "locked",
    duration: "3-4 Months",
    description: "Transition into high-scale API design, distributed systems topologies, secure OAuth implementations, and cloud resource management.",
    milestones: [
      "Mock-design stripe-level idempotent checkout APIs with redis synchronization",
      "Build a complete multi-region GraphQL gateway with independent microservices",
      "Analyze memory leak vulnerabilities in concurrent server processes"
    ]
  }
];
