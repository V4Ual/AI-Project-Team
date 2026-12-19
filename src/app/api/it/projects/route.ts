import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { advanceTaskInState, createProjectWithPM } from "@/lib/it-agents";
import { appendITLog, bumpITAgentCompleted, readITState, writeITState } from "@/lib/it-store";
import { ITAgentId, SprintTask, TaskColumn } from "@/types/team";

const VALID_COLUMNS = new Set<TaskColumn>([
  "Backlog",
  "In Progress",
  "Code Review",
  "QA Testing",
  "Deployed",
]);

export async function POST(request: Request) {
  let body: {
    action:
      | "createProject"
      | "selectProject"
      | "deleteProject"
      | "addTask"
      | "advanceTask"
      | "updateTask"
      | "deleteTask"
      | "addChecklistItem"
      | "toggleChecklistItem"
      | "deleteChecklistItem";
    project?: { name: string; brief: string };
    projectId?: string;
    task?: {
      title: string;
      description?: string;
      assigneeId: ITAgentId;
      priority?: "High" | "Medium" | "Critical";
    };
    taskId?: string;
    updates?: {
      title?: string;
      description?: string;
      assigneeId?: ITAgentId;
      priority?: "High" | "Medium" | "Critical";
      status?: TaskColumn;
    };
    label?: string;
    checklistId?: string;
    done?: boolean;
    ownerId?: ITAgentId;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const state = await readITState();

  if (body.action === "createProject" && body.project?.name) {
    createProjectWithPM(state, body.project.name, body.project.brief);
    await writeITState(state);
    return NextResponse.json({
      state,
      collaborators: ["alex-pm", "kiran-fullstack", "sam-frontend", "riya-backend"],
    });
  }

  if (body.action === "selectProject" && body.projectId) {
    if (state.projects.some((p) => p.id === body.projectId)) {
      state.activeProjectId = body.projectId;
      await writeITState(state);
    }
    return NextResponse.json({ state, collaborators: ["alex-pm"] });
  }

  if (body.action === "deleteProject" && body.projectId) {
    if (state.projects.length <= 1) {
      return NextResponse.json(
        { error: "Cannot delete the last project." },
        { status: 400 }
      );
    }
    const target = state.projects.find((p) => p.id === body.projectId);
    if (!target) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    state.projects = state.projects.filter((p) => p.id !== body.projectId);
    state.tasks = state.tasks.filter((t) => t.projectId !== body.projectId);
    if (state.activeProjectId === body.projectId) {
      state.activeProjectId = state.projects[0].id;
    }
    const outDir = path.join(process.cwd(), ".data", "generated-apps", path.basename(body.projectId));
    await fs.rm(outDir, { recursive: true, force: true }).catch(() => {});
    appendITLog(state, {
      agentId: "alex-pm",
      agentName: "Alex (PM)",
      action: "Project Deleted",
      detail: target.name,
    });
    await writeITState(state);
    return NextResponse.json({ state });
  }

  if (body.action === "addTask" && body.task?.title) {
    const assignee =
      state.agents.find((a) => a.id === body.task?.assigneeId) ?? state.agents[1];
    const newTask: SprintTask = {
      id: `task-${Date.now()}`,
      projectId: state.activeProjectId,
      title: body.task.title.trim(),
      description: body.task.description?.trim() || body.task.title.trim(),
      assigneeId: assignee.id,
      assigneeName: assignee.name,
      priority: body.task.priority || "High",
      status: "In Progress",
      createdAt: new Date().toISOString().slice(0, 10),
    };
    state.tasks.unshift(newTask);
    bumpITAgentCompleted(state, "alex-pm", `Assigned "${newTask.title}" to ${assignee.name}`);
    appendITLog(state, {
      agentId: "alex-pm",
      agentName: "Alex (PM)",
      action: `Task -> ${assignee.name}`,
      detail: newTask.title,
    });
    await writeITState(state);
    return NextResponse.json({ state, collaborators: ["alex-pm", assignee.id] });
  }

  if (body.action === "advanceTask" && body.taskId) {
    const updated = advanceTaskInState(state, body.taskId);
    await writeITState(state);
    return NextResponse.json({
      state,
      collaborators: updated ? [updated.assigneeId, "alex-pm"] : ["alex-pm"],
    });
  }

  if (body.action === "updateTask" && body.taskId && body.updates) {
    const task = state.tasks.find((t) => t.id === body.taskId);
    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }
    if (body.updates.title?.trim()) task.title = body.updates.title.trim();
    if (body.updates.description !== undefined) {
      task.description = body.updates.description.trim();
    }
    if (body.updates.priority) task.priority = body.updates.priority;
    if (body.updates.status && VALID_COLUMNS.has(body.updates.status)) {
      task.status = body.updates.status;
    }
    if (body.updates.assigneeId) {
      const ag = state.agents.find((a) => a.id === body.updates?.assigneeId);
      if (ag) {
        task.assigneeId = ag.id;
        task.assigneeName = ag.name;
      }
    }
    await writeITState(state);
    return NextResponse.json({ state, collaborators: [task.assigneeId] });
  }

  if (body.action === "deleteTask" && body.taskId) {
    state.tasks = state.tasks.filter((t) => t.id !== body.taskId);
    await writeITState(state);
    return NextResponse.json({ state });
  }

  if (body.action === "addChecklistItem" && body.label?.trim()) {
    const projId = body.projectId || state.activeProjectId;
    const proj = state.projects.find((p) => p.id === projId);
    if (!proj) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    const list = proj.checklist ?? [];
    list.push({
      id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: body.label.trim(),
      done: false,
      ownerId: body.ownerId,
      source: "manual",
    });
    proj.checklist = list;
    await writeITState(state);
    return NextResponse.json({ state });
  }

  if (body.action === "toggleChecklistItem" && body.checklistId) {
    const projId = body.projectId || state.activeProjectId;
    const proj = state.projects.find((p) => p.id === projId);
    const item = proj?.checklist?.find((c) => c.id === body.checklistId);
    if (!item) {
      return NextResponse.json({ error: "Checklist item not found" }, { status: 404 });
    }
    item.done = typeof body.done === "boolean" ? body.done : !item.done;
    await writeITState(state);
    return NextResponse.json({ state });
  }

  if (body.action === "deleteChecklistItem" && body.checklistId) {
    const projId = body.projectId || state.activeProjectId;
    const proj = state.projects.find((p) => p.id === projId);
    if (proj?.checklist) {
      proj.checklist = proj.checklist.filter((c) => c.id !== body.checklistId);
      await writeITState(state);
    }
    return NextResponse.json({ state });
  }

  return NextResponse.json({ error: "Invalid project action" }, { status: 400 });
}
