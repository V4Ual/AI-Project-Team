import { spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import { ProgressEvent } from "@/lib/ai-engine";
import { appendITLog, bumpITAgentCompleted } from "@/lib/it-store";
import { GeneratedAppFile, ITState, ProjectChecklistItem } from "@/types/team";

export interface VerificationCheckResult {
  name: string;
  status: "PASS" | "WARN" | "FAIL";
  detail: string;
}

export interface ProjectVerificationReport {
  projectId: string;
  projectName: string;
  passed: boolean;
  passedCount: number;
  warnCount: number;
  failCount: number;
  summary: string;
  ranAt: string;
  checks: VerificationCheckResult[];
}

function runCommandCheck(
  cmd: string,
  args: string[],
  cwd: string,
  timeoutMs = 10000
): Promise<{ ok: boolean; output: string; unavailable?: boolean }> {
  return new Promise((resolve) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    let child: ReturnType<typeof spawn>;

    try {
      child = spawn(cmd, args, {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      resolve({
        ok: false,
        output: err instanceof Error ? err.message : String(err),
        unavailable: code === "ENOENT" || code === "EACCES",
      });
      return;
    }

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // ignore
      }
      resolve({ ok: false, output: `Timed out after ${Math.round(timeoutMs / 1000)}s` });
    }, timeoutMs);

    child.stdout?.on("data", (d: Buffer) => {
      stdout += d.toString("utf-8");
    });
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString("utf-8");
    });
    child.on("error", (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: false,
        output: err.message,
        unavailable: err.code === "ENOENT" || err.code === "EACCES",
      });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: code === 0,
        output: (stderr || stdout).trim().slice(0, 260),
      });
    });
  });
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function collectFilesFromDisk(
  rootDir: string,
  relBase = ""
): Promise<GeneratedAppFile[]> {
  const results: GeneratedAppFile[] = [];
  let entries;
  try {
    entries = await fs.readdir(rootDir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "__pycache__") {
      continue;
    }
    const full = path.join(rootDir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      const nested = await collectFilesFromDisk(full, rel);
      results.push(...nested);
    } else if (entry.isFile()) {
      try {
        const content = await fs.readFile(full, "utf-8");
        results.push({
          path: rel.replace(/\\/g, "/"),
          language: path.extname(entry.name).slice(1) || "text",
          content,
        });
      } catch {
        // skip binary/unreadable file
      }
    }
  }
  return results;
}

function updateVerifyChecklist(
  existing: ProjectChecklistItem[] | undefined,
  passed: boolean,
  fileCount: number,
  stack: string
): ProjectChecklistItem[] {
  const manual = (existing ?? []).filter((c) => c.source === "manual");
  const autoItems: ProjectChecklistItem[] = [
    {
      id: "chk-plan",
      label: "Requirements scoped & planned",
      done: true,
      ownerId: "alex-pm",
      source: "auto",
    },
    {
      id: "chk-stack",
      label: `Tech stack configured (${stack || "auto"})`,
      done: fileCount > 0,
      ownerId: "kiran-fullstack",
      source: "auto",
    },
    {
      id: "chk-files",
      label: `Project files verified on disk (${fileCount})`,
      done: fileCount > 0,
      ownerId: "sam-frontend",
      source: "auto",
    },
    {
      id: "chk-qa",
      label: "Automated QA & syntax checks passed",
      done: passed && fileCount > 0,
      ownerId: "vikram-qa",
      source: "auto",
    },
    {
      id: "chk-ready",
      label: passed && fileCount > 0 ? "Verified ready for release/deploy" : "Fix QA issues before deploy",
      done: passed && fileCount > 0,
      ownerId: "zane-devops",
      source: "auto",
    },
  ];
  return [...autoItems, ...manual];
}

export async function verifyProjectOnDisk(
  state: ITState,
  projectId: string,
  onProgress?: (ev: ProgressEvent) => void
): Promise<ProjectVerificationReport | null> {
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) return null;

  const projectDir = path.join(process.cwd(), ".data", "generated-apps", project.id);
  const diskExists = await pathExists(projectDir);
  let files = diskExists ? await collectFilesFromDisk(projectDir) : [];
  if (files.length === 0 && project.generatedApp?.files?.length) {
    files = project.generatedApp.files;
  }

  const checks: VerificationCheckResult[] = [];
  onProgress?.({ stage: `Vikram QA: Inspecting "${project.name}" files...` });

  // 1. Files & structure check
  if (files.length === 0) {
    checks.push({
      name: "Project Files",
      status: "FAIL",
      detail: `No source files found yet for "${project.name}". Build the project first before running QA.`,
    });
  } else {
    const totalBytes = files.reduce((acc, f) => acc + f.content.length, 0);
    const emptyFiles = files.filter((f) => f.content.trim().length === 0);
    if (emptyFiles.length > 0) {
      checks.push({
        name: "Project Files",
        status: "FAIL",
        detail: `Empty file(s): ${emptyFiles.map((f) => f.path).join(", ")}`,
      });
    } else {
      checks.push({
        name: "Project Files",
        status: "PASS",
        detail: `${files.length} file(s) present (${totalBytes.toLocaleString()} bytes).`,
      });
    }
  }

  // 2. Stub / TODO scan
  if (files.length > 0) {
    const todoHits = files
      .filter((f) => /\b(\/\/\s*TODO|#\s*TODO|FIXME|not implemented)\b/i.test(f.content))
      .map((f) => f.path);
    checks.push(
      todoHits.length === 0
        ? { name: "Placeholder / TODO Scan", status: "PASS", detail: "No TODO/FIXME stubs detected." }
        : {
            name: "Placeholder / TODO Scan",
            status: "WARN",
            detail: `Found TODO/FIXME in: ${todoHits.slice(0, 5).join(", ")}`,
          }
    );
  }

  // 3. JSON validity + package.json scripts check
  let pkgJson: Record<string, unknown> | null = null;
  for (const f of files.filter((f) => f.path.toLowerCase().endsWith(".json"))) {
    try {
      const parsed = JSON.parse(f.content) as Record<string, unknown>;
      if (f.path === "package.json") pkgJson = parsed;
      checks.push({ name: `JSON: ${f.path}`, status: "PASS", detail: "Valid JSON." });
    } catch (err) {
      checks.push({
        name: `JSON: ${f.path}`,
        status: "FAIL",
        detail: `Invalid JSON: ${err instanceof Error ? err.message : "parse error"}`,
      });
    }
  }

  if (pkgJson) {
    const scripts = (pkgJson.scripts ?? {}) as Record<string, unknown>;
    const hasBuild = typeof scripts.build === "string";
    const hasDev = typeof scripts.dev === "string" || typeof scripts.start === "string";
    checks.push({
      name: "Package Scripts",
      status: hasBuild || hasDev ? "PASS" : "WARN",
      detail: `build: ${hasBuild ? "yes" : "missing"}, dev/start: ${hasDev ? "yes" : "missing"}.`,
    });
  }

  // 4. Secret leak & serverless persistence checks
  if (files.length > 0) {
    const secretHits = files
      .filter((f) => /\b(sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{30,})\b/.test(f.content))
      .map((f) => f.path);
    checks.push(
      secretHits.length === 0
        ? { name: "Hardcoded Secret Scan", status: "PASS", detail: "No API keys found in source." }
        : {
            name: "Hardcoded Secret Scan",
            status: "FAIL",
            detail: `Possible hardcoded secret in: ${secretHits.join(", ")}`,
          }
    );

    const localFsHits = files
      .filter((f) => /\bwriteFile(Sync)?\b/.test(f.content) && /\.(ts|tsx|js|mjs)$/.test(f.path))
      .map((f) => f.path);
    if (localFsHits.length > 0) {
      checks.push({
        name: "Production Persistence Check",
        status: "WARN",
        detail: `Uses local file writes (${localFsHits.slice(0, 3).join(", ")}). Switch to a database before serverless deployment (e.g. Vercel).`,
      });
    }
  }

  // 5. HTML / Preview structure check
  const htmlFiles = files.filter((f) => f.path.toLowerCase().endsWith(".html"));
  for (const hf of htmlFiles) {
    const lower = hf.content.toLowerCase();
    const ok = lower.includes("<html") && lower.includes("</html>");
    checks.push({
      name: `HTML: ${hf.path}`,
      status: ok ? "PASS" : "FAIL",
      detail: ok ? "Complete HTML document structure." : "Missing <html> or </html> closing tag.",
    });
  }

  // 6. Real Node syntax check for JS files on disk
  if (diskExists) {
    const jsFiles = files.filter((f) => /\.(js|mjs|cjs)$/.test(f.path)).slice(0, 8);
    if (jsFiles.length > 0) {
      onProgress?.({ stage: `Vikram QA: Running node --check on ${jsFiles.length} JS file(s)...` });
      for (const jf of jsFiles) {
        const res = await runCommandCheck("node", ["--check", path.join(projectDir, jf.path)], projectDir, 6000);
        if (res.unavailable) {
          checks.push({
            name: `JS Syntax: ${jf.path}`,
            status: "WARN",
            detail: "Node runtime unavailable in current environment to run syntax check.",
          });
          break;
        }
        checks.push({
          name: `JS Syntax: ${jf.path}`,
          status: res.ok ? "PASS" : "FAIL",
          detail: res.ok ? "Syntax OK." : res.output || "Syntax error.",
        });
      }
    }

    // 7. Real Python syntax check
    const pyFiles = files.filter((f) => f.path.endsWith(".py")).slice(0, 8);
    if (pyFiles.length > 0) {
      onProgress?.({ stage: `Vikram QA: Checking ${pyFiles.length} Python file(s)...` });
      for (const pf of pyFiles) {
        const res = await runCommandCheck(
          "python",
          ["-m", "py_compile", path.join(projectDir, pf.path)],
          projectDir,
          6000
        );
        if (res.unavailable) {
          checks.push({
            name: `Python Syntax: ${pf.path}`,
            status: "WARN",
            detail: "Python unavailable in current environment to run py_compile.",
          });
          break;
        }
        checks.push({
          name: `Python Syntax: ${pf.path}`,
          status: res.ok ? "PASS" : "FAIL",
          detail: res.ok ? "Syntax OK." : res.output || "Syntax error.",
        });
      }
    }

    // 8. Real npm run build check when node_modules is already installed
    if (pkgJson) {
      const scripts = (pkgJson.scripts ?? {}) as Record<string, unknown>;
      const hasModules = await pathExists(path.join(projectDir, "node_modules"));
      if (hasModules && typeof scripts.build === "string") {
        onProgress?.({ stage: "Vikram QA: Running npm run build..." });
        const buildCmd = process.platform === "win32" ? "npm.cmd" : "npm";
        const buildRes = await runCommandCheck(buildCmd, ["run", "build"], projectDir, 60000);
        checks.push({
          name: "Production Build (npm run build)",
          status: buildRes.ok ? "PASS" : "FAIL",
          detail: buildRes.ok ? "Clean production build succeeded." : buildRes.output || "Build failed.",
        });
      } else if (typeof scripts.build === "string") {
        checks.push({
          name: "Production Build (npm run build)",
          status: "WARN",
          detail: `node_modules not installed yet in .data/generated-apps/${project.id}/ — run npm install && npm run build to verify full compilation.`,
        });
      }
    }
  }

  // 9. Basic TS/TSX brace balance sanity check
  const tsFiles = files.filter((f) => /\.(ts|tsx|jsx)$/.test(f.path)).slice(0, 10);
  for (const tf of tsFiles) {
    const opens = (tf.content.match(/\{/g) ?? []).length;
    const closes = (tf.content.match(/\}/g) ?? []).length;
    if (Math.abs(opens - closes) > 2) {
      checks.push({
        name: `Brace Check: ${tf.path}`,
        status: "WARN",
        detail: `Unbalanced braces ({=${opens}, }=${closes}).`,
      });
    }
  }

  const passedCount = checks.filter((c) => c.status === "PASS").length;
  const warnCount = checks.filter((c) => c.status === "WARN").length;
  const failCount = checks.filter((c) => c.status === "FAIL").length;
  const passed = failCount === 0 && files.length > 0;
  const stackLabel = project.generatedApp?.stack || project.generatedApp?.appType || "Project";
  const summary = `Vikram QA ${passed ? "PASSED" : "FAILED"}: ${passedCount} passed, ${warnCount} warning(s), ${failCount} failed.`;
  const ranAt = new Date().toISOString();

  if (project.generatedApp) {
    project.generatedApp.qaPassed = passed;
    project.generatedApp.qaReport = summary;
  }

  project.checklist = updateVerifyChecklist(project.checklist, passed, files.length, stackLabel);

  if (passed && files.length > 0) {
    project.status = "Live";
    state.tasks = state.tasks.map((t) =>
      t.projectId === project.id && (t.assigneeId === "vikram-qa" || t.status === "QA Testing")
        ? { ...t, status: "Deployed" }
        : t
    );
  } else if (failCount > 0) {
    project.status = "Active";
    state.tasks = state.tasks.map((t) =>
      t.projectId === project.id && t.assigneeId === "vikram-qa"
        ? { ...t, status: "QA Testing" }
        : t
    );
  }

  bumpITAgentCompleted(state, "vikram-qa", summary);
  appendITLog(state, {
    agentId: "vikram-qa",
    agentName: "Vikram (QA)",
    action: passed ? "QA Verification Passed" : "QA Verification Failed",
    detail: `${project.name}: ${passedCount} pass / ${warnCount} warn / ${failCount} fail`,
  });

  return {
    projectId: project.id,
    projectName: project.name,
    passed,
    passedCount,
    warnCount,
    failCount,
    summary,
    ranAt,
    checks,
  };
}
