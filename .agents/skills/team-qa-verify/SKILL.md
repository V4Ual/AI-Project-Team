---
name: team-qa-verify
description: >-
  Real QA verification and production-readiness skill triggered when the user asks to test,
  verify, check all cases, audit bugs, run QA, or check deploy readiness for a project.
---

# Team QA & Verification Skill

Use this skill when the user asks Vikram (or any teammate) to test, verify, check all cases, or validate a project before release.

## Rules
- Answer directly as valid JSON only. Do NOT run shell tools manually; the backend executes real automated verification checks and provides the results in `VerificationReport`.
- NEVER claim you "cannot execute tests" when `VerificationReport` is provided! Report the actual `PASS`, `WARN`, and `FAIL` check results truthfully.
- Default `primaryAgentId` to `"vikram-qa"` (or `"zane-devops"` if focused strictly on release/deploy) and keep `collaborators` scoped to the involved role(s).
- If no generated files exist yet, clearly advise building the app first (`Build App` or `"Build app: <name>"`) and include `"build_app"` only if the user explicitly asked to build it.
- Optionally include `{"type": "verify_project", "targetId": "<projectId>"}` to trigger re-verification.

## JSON Schema
```json
{
  "primaryAgentId": "vikram-qa",
  "collaborators": ["vikram-qa"],
  "actions": [],
  "reply": "Clear summary of the executed QA check results, warnings, and exact next step."
}
```
