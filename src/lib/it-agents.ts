import { callDynamicLLM, extractJsonFromLLM, ProgressEvent } from "@/lib/ai-engine";
import { buildApplicationForProject } from "@/lib/it-builder";
import {
  buildSkillRoutingPlan,
  classifySkillPillar,
  detectMentionedAgentId,
} from "@/lib/it-skills";
import { appendITLog, bumpITAgentCompleted } from "@/lib/it-store";
import { verifyProjectOnDisk } from "@/lib/it-verifier";
import { ITAgentId, ITProject, ITState, SprintTask, TaskColumn } from "@/types/team";

export interface TeamAgentReply {
  agentId: ITAgentId;
  agentName: string;
  reply: string;
}

export interface ITCommandResult {
  primaryAgentId: ITAgentId;
  primaryAgentName: string;
  collaborators: ITAgentId[];
  actionsTaken: string[];
  reply: string;
  builtApp?: boolean;
  teamResponses?: TeamAgentReply[];
}

const COLUMN_ORDER: TaskColumn[] = [
  "Backlog",
  "In Progress",
  "Code Review",
  "QA Testing",
  "Deployed",
];

export function createProjectWithPM(
  state: ITState,
  name: string,
  brief: string
): { project: ITProject; tasks: SprintTask[] } {
  const cleanName = name.trim() || "New Project";
  const cleanBrief = brief.trim() || cleanName;
  const projectId = `proj-${Date.now()}`;

  const project: ITProject = {
    id: projectId,
    name: cleanName,
    brief: cleanBrief,
    status: "Active",
    createdAt: new Date().toISOString().slice(0, 10),
    checklist: [
      { id: "chk-plan", label: "Requirements scoped & planned", done: true, ownerId: "alex-pm", source: "auto" },
      { id: "chk-stack", label: "Tech stack & architecture selected", done: false, ownerId: "kiran-fullstack", source: "auto" },
      { id: "chk-files", label: "Core project files generated", done: false, ownerId: "sam-frontend", source: "auto" },
      { id: "chk-qa", label: "Automated QA validation passed", done: false, ownerId: "vikram-qa", source: "auto" },
      { id: "chk-ready", label: "Preview / run instructions verified", done: false, ownerId: "zane-devops", source: "auto" },
    ],
  };

  const today = new Date().toISOString().slice(0, 10);
  const generatedTasks: SprintTask[] = [
    {
      id: `task-${Date.now()}-1`,
      projectId,
      title: `Architecture & Core Setup — ${cleanName}`,
      description: cleanBrief,
      assigneeId: "kiran-fullstack",
      assigneeName: "Kiran",
      priority: "Critical",
      status: "In Progress",
      createdAt: today,
    },
    {
      id: `task-${Date.now()}-2`,
      projectId,
      title: `Frontend UI — ${cleanName}`,
      description: "Build interactive UI components & styling.",
      assigneeId: "sam-frontend",
      assigneeName: "Sam",
      priority: "High",
      status: "Backlog",
      createdAt: today,
    },
    {
      id: `task-${Date.now()}-3`,
      projectId,
      title: `App State & Logic — ${cleanName}`,
      description: "Wire data persistence, filters & validation.",
      assigneeId: "riya-backend",
      assigneeName: "Riya",
      priority: "High",
      status: "Backlog",
      createdAt: today,
    },
    {
      id: `task-${Date.now()}-4`,
      projectId,
      title: `QA Check & Live Preview — ${cleanName}`,
      description: "Verify interactive flows and publish preview.",
      assigneeId: "vikram-qa",
      assigneeName: "Vikram",
      priority: "Medium",
      status: "Backlog",
      createdAt: today,
    },
  ];

  state.projects.unshift(project);
  state.activeProjectId = project.id;
  state.tasks = [...generatedTasks, ...state.tasks];

  bumpITAgentCompleted(state, "alex-pm", `Planned "${cleanName}"`);
  appendITLog(state, {
    agentId: "alex-pm",
    agentName: "Alex (PM)",
    action: "Project Created",
    detail: `Created "${cleanName}" and assigned 4 tasks.`,
  });

  return { project, tasks: generatedTasks };
}

export function advanceTaskInState(state: ITState, taskId: string): SprintTask | null {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return null;

  const idx = COLUMN_ORDER.indexOf(task.status);
  if (idx === -1 || idx >= COLUMN_ORDER.length - 1) return task;

  task.status = COLUMN_ORDER[idx + 1];
  bumpITAgentCompleted(state, task.assigneeId, `${task.status}: ${task.title}`);
  appendITLog(state, {
    agentId: task.assigneeId,
    agentName: task.assigneeName,
    action: "Task Updated",
    detail: `"${task.title}" -> ${task.status}`,
  });

  return task;
}

interface DynamicITAction {
  type:
    | "create_project"
    | "assign_task"
    | "build_app"
    | "advance_task"
    | "add_checklist_item"
    | "toggle_checklist_item"
    | "verify_project";
  name?: string;
  brief?: string;
  stack?: string;
  title?: string;
  description?: string;
  label?: string;
  done?: boolean;
  assigneeId?: ITAgentId;
  priority?: "Critical" | "High" | "Medium";
  targetId?: string;
}

interface DynamicITLLMResponse {
  primaryAgentId?: ITAgentId;
  collaborators?: ITAgentId[];
  actions?: DynamicITAction[];
  reply: string;
  teamResponses?: Array<{ agentId: ITAgentId; reply: string }>;
}

export async function runDynamicITAgentCommand(
  state: ITState,
  prompt: string,
  targetAgentId?: ITAgentId,
  onProgress?: (ev: ProgressEvent) => void
): Promise<ITCommandResult> {
  const mentionedId = detectMentionedAgentId(prompt, state.agents);
  const { pillar: prePillar } = classifySkillPillar(prompt);
  const chosenId =
    mentionedId ??
    (prePillar === "team-qa-verify" ? "vikram-qa" : targetAgentId ?? "alex-pm");
  const selectedAgent = state.agents.find((a) => a.id === chosenId) ?? state.agents[0];
  const activeProj = state.projects.find((p) => p.id === state.activeProjectId);

  let preVerificationSummary: string | undefined;
  let preVerified = false;
  let preVerifyActionLabel: string | undefined;
  if (prePillar === "team-qa-verify" && activeProj) {
    onProgress?.({ stage: `Running real automated QA checks on "${activeProj.name}"...` });
    const report = await verifyProjectOnDisk(state, activeProj.id, onProgress);
    if (report) {
      preVerified = true;
      preVerifyActionLabel = report.summary;
      preVerificationSummary = JSON.stringify({
        passed: report.passed,
        summary: report.summary,
        checks: report.checks,
      });
    }
  }

  const skillPlan = await buildSkillRoutingPlan(
    state,
    prompt,
    selectedAgent,
    preVerificationSummary
  );
  onProgress?.({
    stage: `Skill [${skillPlan.pillar}] • ${skillPlan.label}`,
  });

  const raw = await callDynamicLLM({
    systemPrompt: skillPlan.systemPrompt,
    userPrompt: prompt,
    jsonMode: true,
    temperature: skillPlan.temperature,
    maxTokens: skillPlan.maxTokens,
    onProgress,
  });

  const parsed = extractJsonFromLLM<DynamicITLLMResponse>(raw);
  const validIds = new Set(state.agents.map((a) => a.id));
  const primaryAgentId =
    parsed.primaryAgentId && validIds.has(parsed.primaryAgentId)
      ? parsed.primaryAgentId
      : chosenId;
  const primaryAgent = state.agents.find((a) => a.id === primaryAgentId) ?? selectedAgent;
  const rawCollaborators = (parsed.collaborators ?? [primaryAgentId]).filter((id) =>
    validIds.has(id)
  );
  const actions = parsed.actions ?? [];
  const parsedTeam = (parsed.teamResponses ?? [])
    .filter((item) => item && validIds.has(item.agentId) && typeof item.reply === "string" && item.reply.trim())
    .map((item) => {
      const ag = state.agents.find((a) => a.id === item.agentId)!;
      return {
        agentId: ag.id,
        agentName: `${ag.name} (${ag.shortTitle})`,
        reply: item.reply.trim(),
      };
    });

  const hasMultiAgentAction = actions.some(
    (a) => a.type === "build_app" || a.type === "create_project"
  );
  const assignTargets = actions
    .filter((a) => a.type === "assign_task" && a.assigneeId && validIds.has(a.assigneeId))
    .map((a) => a.assigneeId as ITAgentId);
  // Keep 1-on-1 questions/single assignments strictly scoped to the addressed agent(s)
  const collaborators: ITAgentId[] =
    parsedTeam.length > 1
      ? parsedTeam.map((t) => t.agentId)
      : hasMultiAgentAction
        ? rawCollaborators.length > 0
          ? rawCollaborators
          : [primaryAgentId]
        : assignTargets.length > 0
          ? Array.from(new Set(assignTargets))
          : [primaryAgentId];

  const actionsTaken: string[] = [];
  if (preVerifyActionLabel) {
    actionsTaken.push(preVerifyActionLabel);
  }
  let builtApp = false;
  let finalReply = parsed.reply;

  for (const act of parsed.actions ?? []) {
    if (act.type === "create_project" && act.name) {
      const created = createProjectWithPM(state, act.name, act.brief || act.name);
      actionsTaken.push(`Created Project: ${created.project.name}`);
    } else if (act.type === "assign_task" && act.title) {
      const assignee =
        state.agents.find((a) => a.id === act.assigneeId) ?? state.agents[1];
      const newTask: SprintTask = {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        projectId: state.activeProjectId,
        title: act.title,
        description: act.description || act.title,
        assigneeId: assignee.id,
        assigneeName: assignee.name,
        priority: act.priority || "High",
        status: "In Progress",
        createdAt: new Date().toISOString().slice(0, 10),
      };
      state.tasks.unshift(newTask);
      bumpITAgentCompleted(state, assignee.id, `Assigned: ${newTask.title}`);
      appendITLog(state, {
        agentId: "alex-pm",
        agentName: "Alex (PM)",
        action: `Assigned to ${assignee.name}`,
        detail: newTask.title,
      });
      actionsTaken.push(`Assigned "${newTask.title}" -> ${assignee.name}`);
    } else if (act.type === "build_app") {
      const stackNote = act.stack?.trim() ? ` (${act.stack.trim()})` : "";
      onProgress?.({ stage: `Generating dynamic project files${stackNote}...` });
      let targetProjId = act.targetId || state.activeProjectId;
      if (
        act.name &&
        (!act.targetId || act.name.toLowerCase() !== activeProj?.name.toLowerCase())
      ) {
        const created = createProjectWithPM(state, act.name, act.brief || act.name);
        targetProjId = created.project.id;
      }
      const bundle = await buildApplicationForProject(
        state,
        targetProjId,
        onProgress,
        act.stack
      );
      if (bundle) {
        builtApp = true;
        const label = bundle.stack || bundle.appType;
        actionsTaken.push(
          `Built ${label}: ${bundle.appTitle} (${bundle.files.length} files)`
        );
        const locationLine = bundle.hasPreview
          ? `Live Preview Ready: /api/it/preview/${targetProjId}`
          : `Project Files Ready: .data/generated-apps/${targetProjId}/`;
        finalReply = `${finalReply}\n\n${locationLine}${bundle.runCommand ? `\nRun: ${bundle.runCommand}` : ""}`;
      }
    } else if (act.type === "advance_task" && act.targetId) {
      const t = advanceTaskInState(state, act.targetId);
      if (t) actionsTaken.push(`Moved "${t.title}" -> ${t.status}`);
    } else if (act.type === "add_checklist_item" && act.label?.trim()) {
      const proj = state.projects.find((p) => p.id === state.activeProjectId);
      if (proj) {
        const list = proj.checklist ?? [];
        list.push({
          id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          label: act.label.trim(),
          done: Boolean(act.done),
          ownerId: act.assigneeId && validIds.has(act.assigneeId) ? act.assigneeId : primaryAgentId,
          source: "manual",
        });
        proj.checklist = list;
        actionsTaken.push(`Added checklist item: ${act.label.trim()}`);
      }
    } else if (act.type === "toggle_checklist_item" && act.targetId) {
      const proj = state.projects.find((p) => p.id === state.activeProjectId);
      const item = proj?.checklist?.find((c) => c.id === act.targetId);
      if (item) {
        item.done = typeof act.done === "boolean" ? act.done : !item.done;
        actionsTaken.push(`${item.done ? "Checked" : "Unchecked"}: ${item.label}`);
      }
    } else if (act.type === "verify_project" && !preVerified) {
      const targetProjId = act.targetId || state.activeProjectId;
      const report = await verifyProjectOnDisk(state, targetProjId, onProgress);
      if (report) {
        actionsTaken.push(report.summary);
        finalReply = `${finalReply}\n\n${report.summary}`;
      }
    }
  }

  bumpITAgentCompleted(state, primaryAgent.id, `Handled task request`);
  appendITLog(state, {
    agentId: primaryAgent.id,
    agentName: primaryAgent.name,
    action: actionsTaken.length > 0 ? actionsTaken[0] : "Chat Response",
    detail: prompt.slice(0, 80),
  });

  return {
    primaryAgentId,
    primaryAgentName: `${primaryAgent.name} (${primaryAgent.shortTitle})`,
    collaborators: collaborators.length > 0 ? collaborators : [primaryAgentId],
    actionsTaken,
    reply: finalReply,
    builtApp,
    teamResponses: parsedTeam.length > 0 ? parsedTeam : undefined,
  };
}
