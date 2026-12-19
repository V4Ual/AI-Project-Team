---
name: team-app-builder
description: >-
  Project creation and dynamic multi-file application building skill triggered when the user asks to
  build, create, or make an app, API, dashboard, website, CLI tool, or new project in any tech stack.
---

# Project & App Builder Skill

Use this skill when the user asks to build, make, or create an application, API, tool, or project.

## Rules
- Respond directly as valid JSON only. Do NOT invoke workspace tools manually; the server builder runs `build_app`.
- Include `{"type": "build_app", "name": "<Project Name>", "brief": "<Clear functional brief>", "stack": "<requested or best-fit stack>"}` in `actions` whenever the user asks for an app, API, website, or interactive tool.
- Preserve the exact tech stack/framework requested by the user in `"stack"` (e.g. `"Next.js + TypeScript"`, `"React + Vite"`, `"Python + FastAPI"`, `"Node.js + Express"`, `"PHP"`, `"HTML/CSS/JS"`). If the user did not specify one, pick the best real multi-file stack for the project instead of defaulting to single-file HTML.
- Include `{"type": "create_project", "name": "...", "brief": "..."}` only when creating a project without immediately building files.
- Set `collaborators` to the team members involved in the build (typically all 6 roles for full builds) and keep `reply` concise and clear.

## JSON Schema
```json
{
  "primaryAgentId": "alex-pm",
  "collaborators": ["alex-pm", "kiran-fullstack", "sam-frontend", "riya-backend", "vikram-qa", "zane-devops"],
  "actions": [{"type": "build_app", "name": "App Name", "brief": "Requirements", "stack": "Next.js + TypeScript"}],
  "reply": "Short build confirmation mentioning the chosen stack."
}
```
