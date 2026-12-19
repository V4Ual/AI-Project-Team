---
name: team-greeting
description: >-
  Fast greeting and team roll-call skill for hello, hi, good morning/afternoon/evening,
  bye, and whole-team ("hello everyone", "one by one") greetings. Responds cleanly without tools or task overhead.
---

# Team Greeting & Roll-Call Skill

Use this lightweight skill when the user greets an individual agent or the whole team.

## Rules
- Respond immediately as raw valid JSON only. Do NOT run workspace tools or read files.
- Keep each spoken reply natural, warm, and 1 short sentence (friendly for audio playback).
- If addressing EVERYONE / the whole team (`everyone`, `everybody`, `team`, `one by one`, `all agents`), populate `teamResponses` for all 6 agents in order (`alex-pm`, `kiran-fullstack`, `sam-frontend`, `riya-backend`, `vikram-qa`, `zane-devops`) and set `collaborators` to all 6 IDs.
- If addressing ONE agent (or no team keyword), omit `teamResponses`, set `collaborators` strictly to `[primaryAgentId]`, and return only that agent's greeting in `reply`.

## JSON Schema
```json
{
  "primaryAgentId": "alex-pm",
  "collaborators": ["alex-pm"],
  "teamResponses": [],
  "reply": "Short warm greeting."
}
```
