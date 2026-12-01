# ✦ Aura AI

> **AI-powered career intelligence workspace for building your next career move.**

### ↗ [Live Application](https://aura-ai-career.ai.studio/)

AI-powered career intelligence workspace for **resume analysis, ATS optimization, skill-gap insights, career guidance, and evidence-based career roadmaps.**

![Aura AI Logo](docs/logo.png)

![Aura AI](docs/screenshots/hero.png)

---

## ⚡ Core Capabilities

### ◈ Career Intelligence

A centralized workspace for understanding career readiness, target-role alignment, skill gaps, roadmap progress, and career activity.

### ◈ Resume & ATS Intelligence

Analyze a resume against a selected career target with deterministic resume metrics, skill extraction, ATS-oriented analysis, and role alignment insights.

### ◈ Evidence-Backed Career Roadmaps

Generate career roadmaps based on the user's target role, current level, resume evidence, and identified skill gaps rather than generic or randomly generated tasks.

### ◈ AI Career Copilot

Gemini-powered career guidance for career direction, resume improvement, skill development, interview preparation, role preparation, and career strategy.

### ◈ Skill Intelligence

Connect current skills, target-role requirements, resume evidence, and skill gaps into an actionable career profile.

### ◈ Career Activity & 3D Insights

Interactive career activity visualization, career trajectory views, contribution-style tracking, and 3D insights designed to make progress easier to understand.

---

## ◌ Product Preview

Aura AI brings its core career workflows into one workspace:

**Explore** — career readiness, recommendations, skills, and roadmap overview.

**Resume** — resume analysis and ATS intelligence.

**Copilot** — dynamic Gemini-powered career guidance.

**Insights** — career activity, roadmap progress, and interactive visualizations.

---

## ⌘ Architecture

```text
                         ┌─────────────────────────┐
                         │        Aura AI UI       │
                         │                         │
                         │ React + TypeScript      │
                         │ Tailwind CSS            │
                         │ Three.js / WebGL        │
                         └────────────┬────────────┘
                                      │
                                      │ HTTP / JSON
                                      ▼
                         ┌─────────────────────────┐
                         │     Express Backend     │
                         │                         │
                         │ API validation          │
                         │ AI request handling     │
                         │ Error handling          │
                         │ Model routing           │
                         └────────────┬────────────┘
                                      │
                                      ▼
                         ┌─────────────────────────┐
                         │     Gemini Manager      │
                         │                         │
                         │ Model selection         │
                         │ Automatic fallback      │
                         │ Cooldown tracking       │
                         │ Request budgets         │
                         │ Thinking-level tuning   │
                         └────────────┬────────────┘
                                      │
                                      ▼
                         ┌─────────────────────────┐
                         │      Google Gemini      │
                         └─────────────────────────┘
```

---

## 🧩 Technology Stack

### Frontend

- React 19
- React DOM 19
- TypeScript 5.8
- Vite 6
- Fetch API
- AbortController

### UI & Styling

- Tailwind CSS v4
- Custom Obsidian-inspired glassmorphism
- Lucide React
- Material Symbols
- Plus Jakarta Sans
- Geist
- Inter
- JetBrains Mono

### 3D & Visualization

- Three.js 0.185
- OrbitControls
- InstancedMesh
- Raycaster
- RoomEnvironment
- PMREMGenerator
- Custom WebGL / GLSL shaders
- Custom SVG radar visualization
- `requestAnimationFrame`
- `ResizeObserver`

### Document Processing

- PDF.js (`pdfjs-dist`)
- Deterministic resume metrics
- Custom resume and skill parsing

### Backend & AI

- Node.js 22
- Express 4
- dotenv
- Google Gen AI SDK (`@google/genai`)
- Gemini model management
- Automatic model fallback
- Model cooldown tracking
- Request budgeting
- Thinking-level tuning

---

## ◉ Gemini Model Strategy

Aura AI uses a managed Gemini model strategy rather than depending on a single model.

```text
gemini-3.8-flash
gemini-3.6-flash
gemini-3.1-flash-lite
gemini-2.5-flash
```

Runtime controls include:

- Automatic fallback
- Manual model selection
- Model cooldowns
- Request budgets
- Thinking-level configuration
- Runtime model health
- AI request error handling

---

## ⇄ API Surface

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Server health |
| `GET` | `/api/models/status` | Gemini runtime status |
| `POST` | `/api/chat` | AI Career Copilot |
| `POST` | `/api/analyze-resume` | Resume intelligence |
| `POST` | `/api/roadmap` | Evidence-backed roadmap |

The roadmap endpoint rejects insufficient evidence rather than generating unsupported generic recommendations.

---

## 🛡 Reliability & Security

- Input validation
- API error handling
- Request cancellation
- Gemini model fallback
- Model cooldown tracking
- Request budgeting
- Insufficient-evidence handling
- Server-side Gemini API credentials
- Production health checks
- No secrets included in the frontend bundle

---

## ◇ Data & Persistence

Aura AI currently uses lightweight application state and does not require an external application database.

- React in-memory session state
- Browser `localStorage`
- Server-side in-memory model runtime state

Recent career target profiles use:

```text
aura_recent_career_targets_v1
```

---

## ✓ Production Verification

```text
TypeScript compilation       ✓
Lint                         ✓
Production build             ✓
Production server startup    ✓
GET /                        ✓
GET /favicon.ico             ✓
GET /api/health              ✓
GET /api/models/status       ✓
Malformed API validation     ✓
Insufficient roadmap input   ✓
AI routing/error handling    ✓
Fresh application state      ✓
```

**Status: Release Ready**

---

## ⚙ Local Development

### Requirements

- Node.js 22+
- npm
- Gemini API key

### Installation

```bash
git clone https://github.com/Sarthaks-dev/Aura-AI.git
cd Aura-AI
npm install
```

Create a local environment file:

```bash
cp .env.example .env
```

Add the required Gemini configuration to `.env`.

Keep the Gemini API key server-side and never commit it to the repository.

### Development

```bash
npm run dev
```

### Type Checking

```bash
npx tsc --noEmit
```

### Production Build

```bash
npm run build
```

### Production Start

```bash
npm start
```

---

## ⌗ Project Structure

```text
Aura-AI/
│
├── docs/
│   ├── logo.png
│   └── screenshots/
│       └── hero.png
│
├── public/
│
├── src/
│   ├── components/
│   ├── utils/
│   ├── App.tsx
│   ├── data.ts
│   └── types.ts
│
├── server/
│   └── geminiModelManager.ts
│
├── server.ts
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

---

## ◆ Design Principles

- **Evidence over assumptions** — recommendations are grounded in available career evidence.
- **Intelligence over dashboards** — visualizations exist to support decisions.
- **Deterministic where possible** — measurable resume signals are processed deterministically where practical.
- **Controlled AI failure modes** — Gemini availability is handled through model management and fallback.
- **No fabricated activity** — career activity represents genuine user interaction.
- **No random roadmaps** — roadmap recommendations are tied to the user's role, level, evidence, and gaps.
- **Visual identity with purpose** — 3D experiences enhance the product without replacing usability.

---

## 🚀 Current Status

**Release Ready**

```text
Phase A — Career Roadmap Intelligence       ✓
Phase B — Career Activity Data Integrity    ✓
Phase C — 3D Graph Refinement               ✓
Phase D — Final Production Audit            ✓
```
