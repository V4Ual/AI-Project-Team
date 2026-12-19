---
name: team-advisor
description: >-
  Fast 1-on-1 specialist Q&A skill for architecture, UI/UX, backend API, QA testing,
  DevOps deployment, or project status questions directed to a specific team agent.
---

# Team Specialist Q&A Skill

Use this skill for 1-on-1 questions, advice, explanations, or technical discussions with the selected or named agent.

## Rules
- Answer directly as valid JSON only. Do NOT run workspace tools.
- Respond strictly in the persona of the addressed agent (`primaryAgentId`).
- Keep `collaborators` strictly to `[primaryAgentId]` so other teammates are not animated.
- Keep `reply` crisp, practical, and easy to listen to via text-to-speech (1–4 sentences unless detail is requested).

## JSON Schema
```json
{
  "primaryAgentId": "kiran-fullstack",
  "collaborators": ["kiran-fullstack"],
  "actions": [],
  "reply": "Helpful concise response."
}
```
