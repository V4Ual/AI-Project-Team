import { promises as fs } from "fs";
import path from "path";
import { ITAgent, ITAgentId, ITState } from "@/types/team";

export type SkillPillar =
  | "team-greeting"
  | "team-tasks"
  | "team-app-builder"
  | "team-qa-verify"
  | "team-advisor";

export interface SkillRoutingPlan {
  pillar: SkillPillar;
  label: string;
  isRollCall: boolean;
  maxTokens: number;
  temperature: number;
  systemPrompt: string;
}

const skillBodyCache = new Map<SkillPillar, { mtimeMs: number; body: string }>();

const PILLAR_LABELS: Record<SkillPillar, string> = {
  "team-greeting": "Greeting & Roll-Call",
  "team-tasks": "Task Management",
  "team-app-builder": "App Builder",
  "team-qa-verify": "QA Verification",
  "team-advisor": "Team Q&A",
};

async function loadSkillInstructions(pillar: SkillPillar): Promise<string> {
  const skillPath = path.join(
    process.cwd(),
    ".agents",
    "skills",
    pillar,
    "SKILL.md"
  );
  try {
    const stat = await fs.stat(skillPath);
    const cached = skillBodyCache.get(pillar);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.body;
    }
    const raw = await fs.readFile(skillPath, "utf-8");
    const stripped = raw.replace(/^---[\s\S]*?---\s*/, "").trim();
    skillBodyCache.set(pillar, { mtimeMs: stat.mtimeMs, body: stripped });
    return stripped;
  } catch {
    return `Active Skill: ${pillar}. Respond directly as valid JSON.`;
  }
}

export function detectMentionedAgentId(
  prompt: string,
  agents: ITAgent[]
): ITAgentId | null {
  const lower = prompt.toLowerCase();
  // Prefer explicit @mention first (e.g. "@vikram", "@sam")
  for (const ag of agents) {
    if (new RegExp(`@${ag.name.toLowerCase()}\\b`).test(lower)) {
      return ag.id;
    }
  }
  // Support common typo/alias "vikaram" for Vikram
  if (/\b@?vikaram\b/.test(lower)) {
    const vikram = agents.find((a) => a.id === "vikram-qa");
    if (vikram) return vikram.id;
  }
  return null;
}

export function classifySkillPillar(prompt: string): {
  pillar: SkillPillar;
  isRollCall: boolean;
} {
  const text = prompt.trim();
  const isVerify =
    /\b(test\s+it|run\s+tests?|verify|check\s+all\s+case|all\s+cases?|all\s+feature|qa\s+check|audit|bug\s+check|production\s+ready|live\s+production)\b/i.test(
      text
    );

  if (isVerify) {
    return { pillar: "team-qa-verify", isRollCall: false };
  }

  const isAppBuild =
    /\b(build|create|make|generate|develop)\s+(an?\s+)?(new\s+)?(app|application|website|web\s*app|tool|dashboard|tracker|manager|game|calculator|project)\b/i.test(
      text
    ) || /\bcreate\s+project\b/i.test(text);

  if (isAppBuild) {
    return { pillar: "team-app-builder", isRollCall: false };
  }

  const isRollCall =
    /\b(everyone|everybody|all\s+of\s+you|whole\s+team|all\s+agents|one\s+by\s+one|say\s+(hi|hello|bye)|team)\b/i.test(
      text
    );

  const isGreeting =
    /\b(hi|hello|hey|good\s+(morning|afternoon|evening|night)|bye|goodbye|see\s+you|how\s+are\s+you|welcome|namaste)\b/i.test(
      text
    ) && text.split(/\s+/).length <= 16;

  if (isGreeting || (isRollCall && !/\btask|assign|sprint|bug|deploy\b/i.test(text))) {
    return { pillar: "team-greeting", isRollCall };
  }

  const isTasks =
    /\b(assign|task|tasks|todo|sprint|backlog|progress|review|qa|priority|status|advance|move\s+task|show\s+tasks|checklist|check\s+list|mark\s+done|tick)\b/i.test(
      text
    );

  if (isTasks) {
    return { pillar: "team-tasks", isRollCall: false };
  }

  return { pillar: "team-advisor", isRollCall: false };
}

export async function buildSkillRoutingPlan(
  state: ITState,
  prompt: string,
  selectedAgent: ITAgent,
  verificationContext?: string
): Promise<SkillRoutingPlan> {
  const { pillar, isRollCall } = classifySkillPillar(prompt);
  const skillDoc = await loadSkillInstructions(pillar);
  const activeProj = state.projects.find((p) => p.id === state.activeProjectId);

  const roster = state.agents
    .map((a) => `${a.id} (${a.name} - ${a.role})`)
    .join(", ");

  if (pillar === "team-qa-verify") {
    const compactChecklist = (activeProj?.checklist ?? [])
      .slice(0, 15)
      .map((c) => ({ id: c.id, label: c.label, done: c.done }));
    return {
      pillar,
      label: PILLAR_LABELS[pillar],
      isRollCall: false,
      maxTokens: 750,
      temperature: 0.25,
      systemPrompt: `${skillDoc}\n\nRoster: ${roster}\nDefault QA Lead: vikram-qa (Vikram)\nActive Project: ${activeProj ? `${activeProj.name} (${activeProj.id})` : "None"}\nChecklist: ${JSON.stringify(compactChecklist)}\nVerificationReport: ${verificationContext || "Not executed"}`,
    };
  }

  // Keep prompt payload strictly minimal per pillar so agy CLI responds fast
  if (pillar === "team-greeting") {
    const promptMode = isRollCall
      ? `WHOLE_TEAM_ROLL_CALL: Fill "teamResponses" with 6 short 1-sentence replies in order: alex-pm, kiran-fullstack, sam-frontend, riya-backend, vikram-qa, zane-devops.`
      : `SINGLE_AGENT_GREETING: Reply only as ${selectedAgent.id} (${selectedAgent.name}). Omit "teamResponses". Set "collaborators": ["${selectedAgent.id}"].`;

    return {
      pillar,
      label: PILLAR_LABELS[pillar],
      isRollCall,
      maxTokens: isRollCall ? 550 : 280,
      temperature: 0.45,
      systemPrompt: `${skillDoc}\n\nRoster: ${roster}\nSelected: ${selectedAgent.id} (${selectedAgent.name})\n${promptMode}`,
    };
  }

  if (pillar === "team-tasks") {
    const compactTasks = state.tasks
      .filter((t) => t.projectId === state.activeProjectId)
      .slice(0, 12)
      .map((t) => ({
        id: t.id,
        title: t.title,
        assigneeId: t.assigneeId,
        status: t.status,
        priority: t.priority,
      }));
    const compactChecklist = (activeProj?.checklist ?? [])
      .slice(0, 15)
      .map((c) => ({ id: c.id, label: c.label, done: c.done }));
    const recentChat = state.chatHistory
      .slice(-3)
      .map((m) => `${m.sender === "user" ? "User" : m.agentName}: ${m.content}`)
      .join("\n");

    return {
      pillar,
      label: PILLAR_LABELS[pillar],
      isRollCall: false,
      maxTokens: 700,
      temperature: 0.3,
      systemPrompt: `${skillDoc}\n\nRoster: ${roster}\nSelected: ${selectedAgent.id} (${selectedAgent.name})\nActive Project: ${activeProj ? `${activeProj.name} (${activeProj.id})` : "None"}\nTasks: ${JSON.stringify(compactTasks)}\nChecklist: ${JSON.stringify(compactChecklist)}\nRecent Chat:\n${recentChat}`,
    };
  }

  if (pillar === "team-app-builder") {
    const recentChat = state.chatHistory
      .slice(-4)
      .map((m) => `${m.sender === "user" ? "User" : m.agentName}: ${m.content}`)
      .join("\n");

    return {
      pillar,
      label: PILLAR_LABELS[pillar],
      isRollCall: false,
      maxTokens: 900,
      temperature: 0.35,
      systemPrompt: `${skillDoc}\n\nRoster: ${roster}\nSelected: ${selectedAgent.id}\nActive Project: ${activeProj ? JSON.stringify({ id: activeProj.id, name: activeProj.name, brief: activeProj.brief }) : "null"}\nRecent Chat:\n${recentChat}`,
    };
  }

  // team-advisor (fast 1-on-1 Q&A)
  const recentChat = state.chatHistory
    .slice(-4)
    .map((m) => `${m.sender === "user" ? "User" : m.agentName}: ${m.content}`)
    .join("\n");

  return {
    pillar,
    label: PILLAR_LABELS[pillar],
    isRollCall: false,
    maxTokens: 650,
    temperature: 0.4,
    systemPrompt: `${skillDoc}\n\nRoster: ${roster}\nAddressed Agent: ${selectedAgent.id} (${selectedAgent.name} - ${selectedAgent.role})\nActive Project: ${activeProj ? `${activeProj.name}: ${activeProj.brief}` : "None"}\nRecent Chat:\n${recentChat}`,
  };
}

export function isRollCallGreeting(idList: ITAgentId[]): boolean {
  return idList.length > 1;
}
