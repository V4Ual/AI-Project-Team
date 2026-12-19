import { promises as fs } from "fs";
import path from "path";
import {
  callDynamicLLM,
  extractJsonFromLLM,
  ProgressEvent,
} from "@/lib/ai-engine";
import { appendITLog, bumpITAgentCompleted } from "@/lib/it-store";
import {
  GeneratedAppBundle,
  GeneratedAppFile,
  ITState,
  ProjectChecklistItem,
} from "@/types/team";

interface DynamicProjectResponse {
  stack?: string;
  summary?: string;
  runCommand?: string;
  files?: Array<{
    path?: string;
    language?: string;
    content?: string;
  }>;
  previewHtml?: string;
}

const EXT_LANG_MAP: Record<string, string> = {
  ".html": "html",
  ".htm": "html",
  ".css": "css",
  ".scss": "scss",
  ".js": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".jsx": "jsx",
  ".ts": "typescript",
  ".tsx": "tsx",
  ".json": "json",
  ".py": "python",
  ".php": "php",
  ".go": "go",
  ".rs": "rust",
  ".java": "java",
  ".cs": "csharp",
  ".sql": "sql",
  ".md": "markdown",
  ".yml": "yaml",
  ".yaml": "yaml",
  ".toml": "toml",
  ".env": "bash",
  ".sh": "bash",
  ".txt": "text",
};

function inferLanguage(filePath: string, hint?: string): string {
  if (hint && hint.trim()) return hint.trim().toLowerCase();
  const ext = path.extname(filePath).toLowerCase();
  return EXT_LANG_MAP[ext] ?? "text";
}

function normalizeRelativePath(rawPath: string): string | null {
  const cleaned = rawPath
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

function extractRawHtml(raw: string): string {
  const stripped = raw
    .replace(/```html\s*/gi, "")
    .replace(/```/g, "")
    .trim();
  const doctypeIdx = stripped.toLowerCase().indexOf("<!doctype html");
  const htmlStartIdx =
    doctypeIdx !== -1 ? doctypeIdx : stripped.toLowerCase().indexOf("<html");
  const htmlEndIdx = stripped.toLowerCase().lastIndexOf("</html>");
  if (htmlStartIdx !== -1 && htmlEndIdx !== -1 && htmlEndIdx > htmlStartIdx) {
    return stripped.slice(htmlStartIdx, htmlEndIdx + "</html>".length).trim();
  }
  return "";
}

function buildDefaultReadme(
  projectName: string,
  brief: string,
  stack: string,
  runCommand: string | undefined,
  files: GeneratedAppFile[],
  summary?: string
): string {
  const fileList = files.map((f) => `- \`${f.path}\``).join("\n");
  const runSection = runCommand
    ? `\n## How to Run\n\n\`\`\`bash\n${runCommand}\n\`\`\`\n`
    : "";
  return `# ${projectName}\n\n**Stack:** ${stack}\n\n${summary || brief}\n${runSection}\n## Files\n\n${fileList}\n`;
}

function runAutomatedQA(
  files: GeneratedAppFile[],
  stack: string,
  previewHtml: string
): { qaPassed: boolean; qaReport: string } {
  const totalBytes = files.reduce((acc, f) => acc + f.content.length, 0);
  const warnings: string[] = [];
  const errors: string[] = [];

  if (files.length === 0 || totalBytes <= 50) {
    errors.push("No complete project files were generated.");
  }

  const emptyFiles = files.filter((f) => f.content.trim().length === 0);
  if (emptyFiles.length > 0) {
    errors.push(`Empty file(s): ${emptyFiles.map((f) => f.path).join(", ")}`);
  }

  for (const f of files) {
    if (f.path.toLowerCase().endsWith(".json")) {
      try {
        JSON.parse(f.content);
      } catch {
        errors.push(`Invalid JSON in ${f.path}`);
      }
    }
    if (/\b\/\/\s*TODO\b|#\s*TODO\b/i.test(f.content)) {
      warnings.push(`TODO comment in ${f.path}`);
    }
  }

  if (previewHtml) {
    const lower = previewHtml.toLowerCase();
    if (!lower.includes("<html") || !lower.includes("</html>")) {
      warnings.push("Preview HTML is missing closing </html> tag.");
    }
  }

  const qaPassed = errors.length === 0;
  if (!qaPassed) {
    return {
      qaPassed: false,
      qaReport: `Vikram QA Failed: ${errors.join(" • ")}`,
    };
  }

  const warnSuffix =
    warnings.length > 0 ? ` • Warnings: ${warnings.slice(0, 2).join(", ")}` : "";
  return {
    qaPassed: true,
    qaReport: `Vikram QA Passed: ${files.length} file${files.length === 1 ? "" : "s"} (${stack}, ${totalBytes.toLocaleString()} bytes)${warnSuffix}.`,
  };
}

function upsertAutoChecklist(
  existing: ProjectChecklistItem[] | undefined,
  checks: Array<{ id: string; label: string; done: boolean; ownerId: ProjectChecklistItem["ownerId"] }>
): ProjectChecklistItem[] {
  const manual = (existing ?? []).filter((c) => c.source === "manual");
  const autoItems: ProjectChecklistItem[] = checks.map((c) => ({
    ...c,
    source: "auto",
  }));
  return [...autoItems, ...manual];
}

export async function buildApplicationForProject(
  state: ITState,
  projectId: string,
  onProgress?: (ev: ProgressEvent) => void,
  preferredStack?: string
): Promise<GeneratedAppBundle | null> {
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) return null;

  const stackHint = preferredStack?.trim()
    ? `Requested Tech Stack: ${preferredStack.trim()}`
    : "Tech Stack: Dynamically choose the BEST real tech stack matching the user's requirements (for example Next.js + TypeScript, React + Vite, Node.js + Express, Python + FastAPI/Flask, PHP, or modular HTML/CSS/JS). Do NOT default everything to a single index.html unless the user explicitly asks for a single-file HTML page or a simple static browser widget.";

  const systemPrompt = `You are a Senior Software Engineering Team (Alex PM, Kiran Full-Stack, Sam Frontend, Riya Backend).
Generate a COMPLETE, real, multi-file project tailored dynamically to the requested tech stack and requirements.

Return ONLY valid JSON matching this schema (no markdown fences around the JSON, no extra commentary):
{
  "stack": "Exact stack used (e.g. 'Next.js + TypeScript', 'Python + FastAPI', 'Node.js + Express', 'React + Vite', 'HTML/CSS/JS')",
  "summary": "Short 1-2 sentence summary of the generated project",
  "runCommand": "Exact command to install/run locally (e.g. 'npm install && npm run dev' or 'pip install -r requirements.txt && python app.py')",
  "files": [
    { "path": "relative/path/to/file.ext", "language": "tsx|ts|js|py|json|css|html|md|...", "content": "Complete working file contents" }
  ],
  "previewHtml": "OPTIONAL: Include a complete self-contained <!DOCTYPE html>...</html> interactive preview ONLY when the app can meaningfully be previewed in a browser iframe. Leave as empty string \"\" for backend-only/CLI projects."
}

Rules:
- Generate real, idiomatic, runnable source files for the chosen stack (e.g. package.json / requirements.txt, entry points, components, routes, styles, README.md).
- Include every core feature requested — never use "// TODO" placeholders or stub functions.
- All file paths must be clean relative paths (no leading slash, no "..").`;

  const userPrompt = `Build this project dynamically:
Project Name: ${project.name}
${stackHint}
Requirements / Brief: ${project.brief}`;

  onProgress?.({ stage: "Designing stack & generating project files..." });

  const rawOutput = await callDynamicLLM({
    systemPrompt,
    userPrompt,
    jsonMode: true,
    temperature: 0.35,
    maxTokens: 8192,
    timeoutMs: 180000,
    onProgress,
  });

  let parsed: DynamicProjectResponse = {};
  let jsonParseFailed = false;
  try {
    parsed = extractJsonFromLLM<DynamicProjectResponse>(rawOutput, true);
  } catch {
    jsonParseFailed = true;
  }

  const fileMap = new Map<string, GeneratedAppFile>();
  if (Array.isArray(parsed.files)) {
    for (const item of parsed.files) {
      if (
        !item ||
        typeof item.path !== "string" ||
        typeof item.content !== "string"
      ) {
        continue;
      }
      const safePath = normalizeRelativePath(item.path);
      if (!safePath) continue;
      fileMap.set(safePath, {
        path: safePath,
        language: inferLanguage(safePath, item.language),
        content: item.content,
      });
    }
  }

  let stack =
    typeof parsed.stack === "string" && parsed.stack.trim()
      ? parsed.stack.trim()
      : preferredStack?.trim() || "";
  const summary =
    typeof parsed.summary === "string" && parsed.summary.trim()
      ? parsed.summary.trim()
      : undefined;
  const runCommand =
    typeof parsed.runCommand === "string" && parsed.runCommand.trim()
      ? parsed.runCommand.trim()
      : undefined;
  let previewHtml =
    typeof parsed.previewHtml === "string"
      ? extractRawHtml(parsed.previewHtml)
      : "";

  // Graceful fallback if the AI returned raw standalone HTML instead of JSON files[]
  if (fileMap.size === 0) {
    const fallbackHtml = extractRawHtml(rawOutput);
    if (fallbackHtml) {
      fileMap.set("index.html", {
        path: "index.html",
        language: "html",
        content: fallbackHtml,
      });
      previewHtml = fallbackHtml;
      if (!stack) stack = "HTML5 / CSS / JS";
    } else if (jsonParseFailed) {
      throw new Error(
        "AI returned invalid JSON and no complete HTML fallback. Please retry the build."
      );
    }
  }

  if (!previewHtml) {
    const indexHtml =
      fileMap.get("index.html") ?? fileMap.get("public/index.html");
    if (indexHtml && indexHtml.content.toLowerCase().includes("<html")) {
      previewHtml = indexHtml.content;
    }
  }

  const files = Array.from(fileMap.values());
  if (!stack) {
    stack = files.some((f) => f.path.endsWith(".py"))
      ? "Python"
      : files.some((f) => f.path.endsWith(".tsx"))
        ? "React / TypeScript"
        : files.some((f) => f.path.endsWith(".php"))
          ? "PHP"
          : files.some((f) => f.path === "package.json")
            ? "Node.js / JavaScript"
            : "Custom Project";
  }

  if (files.length > 0 && !fileMap.has("README.md")) {
    files.push({
      path: "README.md",
      language: "markdown",
      content: buildDefaultReadme(
        project.name,
        project.brief,
        stack,
        runCommand,
        files,
        summary
      ),
    });
  }

  const hasPreview = Boolean(
    previewHtml && previewHtml.toLowerCase().includes("<html")
  );
  const { qaPassed, qaReport } = runAutomatedQA(files, stack, previewHtml);
  const totalBytes = files.reduce((acc, f) => acc + f.content.length, 0);

  const bundle: GeneratedAppBundle = {
    appTitle: project.name,
    appType: stack,
    stack,
    summary,
    runCommand,
    hasPreview,
    builtAt: new Date().toISOString(),
    qaPassed,
    qaReport,
    previewHtml,
    files,
  };

  project.generatedApp = bundle;
  project.checklist = upsertAutoChecklist(project.checklist, [
    { id: "chk-plan", label: "Requirements scoped & planned", done: true, ownerId: "alex-pm" },
    { id: "chk-stack", label: `Tech stack selected (${stack})`, done: true, ownerId: "kiran-fullstack" },
    { id: "chk-files", label: `Core project files generated (${files.length})`, done: files.length > 0, ownerId: "sam-frontend" },
    { id: "chk-qa", label: "Automated QA validation passed", done: qaPassed, ownerId: "vikram-qa" },
    {
      id: "chk-ready",
      label: hasPreview ? "Live preview & download ready" : "Files written to disk & ready to run",
      done: qaPassed,
      ownerId: "zane-devops",
    },
  ]);

  // Only mark project Live & tasks Deployed when QA actually passed
  if (qaPassed) {
    project.status = "Live";
    state.tasks = state.tasks.map((t) =>
      t.projectId === project.id ? { ...t, status: "Deployed" } : t
    );
  } else {
    project.status = "Active";
    state.tasks = state.tasks.map((t) =>
      t.projectId === project.id && t.status !== "Deployed"
        ? { ...t, status: "QA Testing" }
        : t
    );
  }

  if (files.length > 0) {
    const outDir = path.join(
      process.cwd(),
      ".data",
      "generated-apps",
      project.id
    );
    try {
      await fs.rm(outDir, { recursive: true, force: true });
      await fs.mkdir(outDir, { recursive: true });
      for (const file of files) {
        const dest = path.resolve(outDir, file.path);
        const rootResolved = path.resolve(outDir) + path.sep;
        if (!dest.startsWith(rootResolved)) continue;
        await fs.mkdir(path.dirname(dest), { recursive: true });
        await fs.writeFile(dest, file.content, "utf-8");
      }
    } catch {
      // keep in state if disk write fails
    }
  }

  bumpITAgentCompleted(state, "sam-frontend", `Built UI for ${project.name}`);
  bumpITAgentCompleted(state, "riya-backend", `Built logic for ${project.name}`);
  bumpITAgentCompleted(
    state,
    "vikram-qa",
    qaPassed ? `QA Passed: ${project.name}` : `QA Issues: ${project.name}`
  );
  if (qaPassed) {
    bumpITAgentCompleted(state, "zane-devops", `Published ${project.name}`);
  }

  appendITLog(state, {
    agentId: "kiran-fullstack",
    agentName: "Team",
    action: qaPassed ? "Project Built & Verified" : "Project Built (QA Warning)",
    detail: `Built "${project.name}" [${stack}] (${files.length} files, ${totalBytes.toLocaleString()} bytes).`,
  });

  return bundle;
}
