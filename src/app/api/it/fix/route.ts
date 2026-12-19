import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { callDynamicLLM, extractJsonFromLLM } from "@/lib/ai-engine";
import { appendITLog, bumpITAgentCompleted, readITState, writeITState } from "@/lib/it-store";
import { verifyProjectOnDisk } from "@/lib/it-verifier";

interface FixPatchResponse {
  summary?: string;
  files?: Array<{ path?: string; content?: string }>;
}

function normalizeSafePath(raw: string): string | null {
  const cleaned = raw
    .replace(/\\/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/^\/+/, "")
    .trim();
  if (!cleaned || cleaned.includes("\0") || /^[a-zA-Z]:/.test(cleaned)) {
    return null;
  }
  const normalized = path.posix.normalize(cleaned);
  if (
    normalized === "." ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.includes("/../")
  ) {
    return null;
  }
  return normalized;
}

export async function POST(request: Request) {
  let body: { projectId?: string; errorLog?: string };
  try {
    body = (await request.json()) as { projectId?: string; errorLog?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const state = await readITState();
  const projectId = body.projectId || state.activeProjectId;
  const project = state.projects.find((p) => p.id === projectId);
  if (!project || !project.generatedApp) {
    return NextResponse.json(
      { error: "Build the project first before running Auto-Fix." },
      { status: 404 }
    );
  }

  const issueText =
    body.errorLog?.trim() ||
    project.generatedApp.qaReport ||
    "Fix any syntax, JSON, missing tag, TODO placeholder, or build issues.";

  const compactFiles = project.generatedApp.files
    .slice(0, 12)
    .map((f) => ({
      path: f.path,
      content: f.content.slice(0, 3500),
    }));

  const systemPrompt = `You are Kiran (Full-Stack Lead) and Vikram (QA Engineer) fixing bugs in a generated project.
Return ONLY valid JSON matching:
{
  "summary": "Short description of what was fixed",
  "files": [
    { "path": "relative/path.ext", "content": "COMPLETE fixed file content" }
  ]
}
Include ONLY the files that need changes (each with complete working content, no TODO stubs or ellipses).`;

  const userPrompt = `Project: ${project.name} (${project.generatedApp.stack || project.generatedApp.appType})
Issues to fix:
${issueText.slice(0, 2500)}

Current Project Files:
${JSON.stringify(compactFiles)}`;

  try {
    const raw = await callDynamicLLM({
      systemPrompt,
      userPrompt,
      jsonMode: true,
      temperature: 0.25,
      maxTokens: 6000,
      timeoutMs: 150000,
    });

    const parsed = extractJsonFromLLM<FixPatchResponse>(raw, true);
    const updates = Array.isArray(parsed.files) ? parsed.files : [];
    if (updates.length === 0) {
      return NextResponse.json(
        { error: "AI did not return any file patches to apply." },
        { status: 422 }
      );
    }

    const outDir = path.join(
      process.cwd(),
      ".data",
      "generated-apps",
      path.basename(project.id)
    );
    await fs.mkdir(outDir, { recursive: true });

    const patchedPaths: string[] = [];
    for (const u of updates) {
      if (typeof u.path !== "string" || typeof u.content !== "string") continue;
      const safePath = normalizeSafePath(u.path);
      if (!safePath) continue;

      const dest = path.resolve(outDir, safePath);
      const rootResolved = path.resolve(outDir) + path.sep;
      if (!dest.startsWith(rootResolved)) continue;

      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, u.content, "utf-8");

      const existing = project.generatedApp.files.find((f) => f.path === safePath);
      if (existing) {
        existing.content = u.content;
      } else {
        project.generatedApp.files.push({
          path: safePath,
          language: path.extname(safePath).slice(1) || "text",
          content: u.content,
        });
      }
      if (safePath === "index.html" && u.content.toLowerCase().includes("<html")) {
        project.generatedApp.previewHtml = u.content;
        project.generatedApp.hasPreview = true;
      }
      patchedPaths.push(safePath);
    }

    bumpITAgentCompleted(state, "kiran-fullstack", `Auto-fixed ${patchedPaths.length} file(s)`);
    appendITLog(state, {
      agentId: "kiran-fullstack",
      agentName: "Kiran + Vikram",
      action: "Auto-Fix Applied",
      detail: `${parsed.summary || "Patched files"} (${patchedPaths.join(", ")})`,
    });

    const report = await verifyProjectOnDisk(state, project.id);
    await writeITState(state);

    return NextResponse.json({
      ok: true,
      summary: parsed.summary || `Updated ${patchedPaths.join(", ")}`,
      patchedPaths,
      report,
      state,
      collaborators: ["kiran-fullstack", "vikram-qa"],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Auto-fix failed.";
    return NextResponse.json(
      { error: message, needsConfig: message.includes("AI_NOT_CONFIGURED") },
      { status: message.includes("AI_NOT_CONFIGURED") ? 428 : 502 }
    );
  }
}
