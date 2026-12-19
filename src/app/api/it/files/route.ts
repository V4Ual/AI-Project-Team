import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { appendITLog, readITState, writeITState } from "@/lib/it-store";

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

export async function PUT(request: Request) {
  let body: { projectId?: string; filePath?: string; content?: string };
  try {
    body = (await request.json()) as {
      projectId?: string;
      filePath?: string;
      content?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const safePath = body.filePath ? normalizeSafePath(body.filePath) : null;
  if (!safePath || typeof body.content !== "string") {
    return NextResponse.json(
      { error: "Valid filePath and content string are required." },
      { status: 400 }
    );
  }

  const state = await readITState();
  const projectId = body.projectId || state.activeProjectId;
  const project = state.projects.find((p) => p.id === projectId);
  if (!project || !project.generatedApp) {
    return NextResponse.json(
      { error: "Project or generated bundle not found." },
      { status: 404 }
    );
  }

  const existing = project.generatedApp.files.find((f) => f.path === safePath);
  if (existing) {
    existing.content = body.content;
  } else {
    project.generatedApp.files.push({
      path: safePath,
      language: path.extname(safePath).slice(1) || "text",
      content: body.content,
    });
  }

  if (safePath === "index.html" && body.content.toLowerCase().includes("<html")) {
    project.generatedApp.previewHtml = body.content;
    project.generatedApp.hasPreview = true;
  }

  const outDir = path.join(
    process.cwd(),
    ".data",
    "generated-apps",
    path.basename(project.id)
  );
  const dest = path.resolve(outDir, safePath);
  const rootResolved = path.resolve(outDir) + path.sep;
  if (!dest.startsWith(rootResolved)) {
    return NextResponse.json({ error: "Invalid file path." }, { status: 400 });
  }

  try {
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, body.content, "utf-8");
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save file to disk." },
      { status: 500 }
    );
  }

  appendITLog(state, {
    agentId: "kiran-fullstack",
    agentName: "Workspace Editor",
    action: "File Saved",
    detail: `${project.name}: ${safePath} (${body.content.length} bytes)`,
  });

  await writeITState(state);
  return NextResponse.json({ ok: true, state });
}
