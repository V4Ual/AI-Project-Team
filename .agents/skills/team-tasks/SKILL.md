---
name: team-tasks
description: >-
  Fast task and checklist management skill for assigning tasks, checking current sprint tasks,
  updating priorities, managing project checklist items, and advancing task status across Backlog,
  In Progress, Code Review, QA Testing, and Deployed.
---

# Team Task & Checklist Skill

Use this focused skill when the user wants to assign, list, update, or advance sprint tasks, or manage the project checklist.

## Rules
- Answer directly as valid JSON only. Do NOT run workspace tools.
- Use `actions` only when modifying tasks or checklist items:
  - Assign new task: `{"type": "assign_task", "title": "...", "description": "...", "assigneeId": "<agentId>", "priority": "High" | "Medium" | "Critical"}`
  - Advance existing task status: `{"type": "advance_task", "targetId": "<taskId>"}`
  - Add checklist item: `{"type": "add_checklist_item", "label": "...", "assigneeId": "<optional agentId>", "done": false}`
  - Toggle/check checklist item: `{"type": "toggle_checklist_item", "targetId": "<checklistId>", "done": true}`
- If listing or summarizing tasks/checklist, keep `actions` empty and summarize concisely in `reply` (clean spoken prose, no giant tables).
- For single-agent assignment/inquiry, keep `collaborators` strictly to `[assigneeId]` or `[primaryAgentId]`.

## JSON Schema
```json
{
  "primaryAgentId": "alex-pm",
  "collaborators": ["sam-frontend"],
  "actions": [],
  "reply": "Concise task or checklist confirmation."
}
```
