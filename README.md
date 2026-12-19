# Project AI Team — 3D Multi-Agent Development Studio

An interactive **3D AI Software Development Studio** built with **Next.js 15**, **React 19**, **TypeScript**, **Tailwind CSS**, and **Three.js** with custom **Blender (`.glb`)** characters. Six specialized AI agents sit side-by-side with a live chat screen to plan projects, manage tasks and checklists, generate multi-file code in any stack, run real QA checks, and speak back with distinct voices.

---

## Meet the Team

| Agent | Role | Specialty |
| --- | --- | --- |
| **Alex** | Project Manager | Planning, task assignment & checklists |
| **Kiran** | Lead Full-Stack Dev | System architecture, code generation & auto-fix |
| **Sam** | Frontend Developer | UI components, CSS & layouts |
| **Riya** | Backend Developer | APIs, data models & persistence |
| **Vikram** | QA Engineer | Automated verification, syntax checks & audits |
| **Zane** | Release & Deploy Lead | Dependency install, builds, linting & packaging |

---

## Key Features

- **Side-by-Side 3D Office + Live Chat** (`100dvh` single-screen workspace with Full Screen toggle and dynamic Good Morning/Afternoon/Evening/Night header).
- **Custom Blender (`.glb`) Characters** rendered in Three.js with single centered widescreen monitors, seated keyboard typing animations, and live 3D soundwave transmission beams when speaking.
- **Persistent AI Sessions (`agy`)** — Reuses the same Antigravity CLI conversation (`--conversation`) across turns, with automatic 404/stale-session recovery and a **New Session** button in AI Settings.
- **Modular Workspace Skills (`.agents/skills/`)** — Fast pillar routing (`team-greeting`, `team-tasks`, `team-app-builder`, `team-qa-verify`, `team-advisor`) so simple prompts skip heavy context.
- **Dynamic Multi-File & Multi-Stack Builder** — Generates real projects in Next.js + TypeScript, React + Vite, Node.js + Express, Python + FastAPI, PHP, or HTML/CSS/JS, writes all files to `.data/generated-apps/<projectId>/`, offers live iframe preview when applicable, and exports the full project as a `.zip`.
- **Real QA Verification & Local Runner** — Runs JSON validation, `TODO`/secret scans, HTML checks, `node --check`, `python -m py_compile`, `npm install`, `npm run build`, `npm run lint`, `npm test`, in-app file editing, and AI **Auto-Fix QA**.
- **Smart Checklists, Task Tracking & Logs** — Project switcher (`+ New` / Delete), per-project auto + manual checklist, inline task create/edit/reassign/priority/status/delete controls, and a full timestamped `Logs` timeline.
- **Distinct Per-Character Voices** — Python TTS pipeline (`scripts/tts.py`) supporting **Kokoro-82M** (offline neural), **Edge-TTS** (online neural), `pyttsx3`, Windows SAPI, and browser `speechSynthesis` fallback, including one-by-one roll-call playback for `"hello everyone"`.

---

## Prerequisites

- **Node.js 20+** and `npm`
- **Python 3.10+** (optional, for neural voice playback & Python syntax QA checks)
- **At least one AI provider:**
  - **Google Antigravity CLI (`agy`)** — recommended (no API key needed)
  - Google Gemini API key
  - OpenAI API key
  - Local **Ollama**

---

## Installation & Setup

### 1. Clone & install dependencies

```bash
git clone <your-repo-url>
cd "agents team"
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local`:

```powershell
Copy-Item .env.example .env.local
```

Edit `.env.local` **only if** you use Gemini, OpenAI, or Ollama:

```env
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash

# OR
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-4o-mini

# OR
OLLAMA_MODEL=llama3.2
OLLAMA_BASE_URL=http://127.0.0.1:11434
```

### 3. (Optional) Connect Antigravity CLI (`agy`)

Install `agy` in PowerShell and sign in once:

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
agy
```

Then click **Connect Live AI** in the app header, select **Google Antigravity CLI (agy -p)**, and click **Save**.

### 4. (Optional) Upgrade to realistic neural character voices

Run **either** command (or both):

```powershell
# Fast, free Microsoft Neural voices (online, tiny download — recommended)
python scripts/setup_voices.py --edge

# 100% offline downloaded Kokoro-82M neural voices (~330 MB saved to models/kokoro/)
python scripts/setup_voices.py --kokoro
```

`scripts/tts.py` automatically selects the best available engine in order:
`kokoro-onnx` → `edge-tts` → `pyttsx3` → `win32-sapi` → `gtts` → `windows-sapi` → browser `speechSynthesis`.

### 5. Run the app

```powershell
npm run dev
```

Open **http://localhost:3000** in your browser.

---

## Production Build & Type Check

```powershell
npx next typegen
npx tsc --noEmit
npm run build
npm start
```

---

## Example Chat Commands

- **Whole-team greeting (one-by-one audio + 3D waves):** `hello everyone`
- **1-on-1 specialist chat:** `@sam suggest a modern dark color palette`
- **Build a real multi-file project:** `Build a Next.js + TypeScript Todo App`
- **Run real QA verification:** `@vikram check all cases and test it`
- **Manage tasks & checklist:** `Assign Riya to design REST API` / `Add checklist item: Auth tested` / `Show tasks`

---

## Project Structure

```text
.agents/skills/          # Modular workspace skills (greeting, tasks, app-builder, qa-verify, advisor)
public/models/           # Exported Blender .glb character models (alex, kiran, sam, riya, vikram, zane)
scripts/
  tts.py                 # Multi-backend Python TTS with per-character voice profiles
  setup_voices.py        # One-command installer for Edge-TTS / Kokoro-82M voices
src/
  app/api/
    ai/settings/         # AI provider config & agy session reset
    it/                  # State & reset API
    it/command/          # SSE streaming chat & skill-routed AI orchestrator
    it/build/            # SSE streaming multi-file dynamic project builder
    it/verify/           # Real automated QA & syntax verification runner
    it/run/              # Safe allowlisted install / build / lint / test / open-folder runner
    it/files/            # Safe in-app file editor save endpoint
    it/fix/              # AI Auto-Fix QA patch endpoint
    it/download/[id]/    # Pure Node CRC32 ZIP project export
    it/preview/[id]/     # Live HTML preview or non-HTML project summary
    it/tts/              # Python TTS audio API
  components/
    HROfficeScene.tsx    # Three.js 3D studio, GLB animations, audio wave VFX
    ProjectTeamWorkspace.tsx  # Side-by-side workspace, chat, tasks, checklist, code editor & logs
  lib/
    ai-engine.ts         # agy CLI (same-session + 404 recovery), Gemini, OpenAI, Ollama
    it-skills.ts         # Skill pillar classifier & mtime-cached SKILL.md loader
    it-agents.ts         # Dynamic agent command handler & checklist/verify actions
    it-builder.ts        # Dynamic multi-file/multi-stack generator + QA checks
    it-verifier.ts       # Automated disk verification runner
    it-store.ts          # Serialized atomic JSON store (.data/project-team-store.json)
    zip.ts               # Zero-dependency ZIP archive builder
```

---

## Security Notes

- Designed for **local development (`localhost`)**. Do not expose this app publicly without adding authentication, because it executes local CLI tools (`agy`, `npm`, `python`) and reads/writes project files under `.data/generated-apps/`.
- Preview iframes run with `sandbox="allow-scripts allow-forms allow-modals"` (without `allow-same-origin`).
- All file writes, edits, and local runner actions are strictly confined to `.data/generated-apps/<projectId>/`.
- API keys are stored locally in `.data/ai-config.json` (git-ignored) and masked in `GET /api/ai/settings`.

---

## License

MIT
