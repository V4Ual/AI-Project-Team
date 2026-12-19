import { spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { appendITLog, bumpITAgentCompleted, readITState, writeITState } from "@/lib/it-store";
import { verifyProjectOnDisk } from "@/lib/it-verifier";

type AllowedAction = "install" | "build" | "lint" | "test" | "open-folder";

const ALLOWED_ACTIONS = new Set<AllowedAction>([
  "install",
  "build",
  "lint",
  "test",
  "open-folder",
]);

function runProcess(
  cmd: string,
  args: string[],
  cwd: string,
  timeoutMs: number
): Promise<{ ok: boolean; exitCode: number; output: string }> {
  return new Promise((resolve) => {
    let settled = false;
    let output = "";
    let child: ReturnType<typeof spawn>;

    try {
      child = spawn(cmd, args, {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (err) {
      resolve({
        ok: false,
        exitCode: 1,
        output: err instanceof Error ? err.message : String(err),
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
      resolve({
        ok: false,
        exitCode: 124,
        output: `${output}\n\n[Timed out after ${Math.round(timeoutMs / 1000)}s]`.trim(),
      });
    }, timeoutMs);

    const append = (buf: Buffer) => {
      output += buf.toString("utf-8");
      if (output.length > 24000) {
        output = output.slice(-24000);
      }
    };

    child.stdout?.on("data", append);
    child.stderr?.on("data", append);

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: false,
        exitCode: 1,
        output: `Failed to start "${cmd}": ${err.message}`,
      });
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: code === 0,
        exitCode: code ?? 1,
        output: output.trim(),
      });
    });
  });
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  let body: { projectId?: string; action?: AllowedAction };
  try {
    body = (await request.json()) as { projectId?: string; action?: AllowedAction };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const action = body.action;
  if (!action || !ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json(
      { error: "Invalid action. Allowed: install, build, lint, test, open-folder." },
      { status: 400 }
    );
  }

  const state = await readITState();
  const projectId = body.projectId || state.activeProjectId;
  const project = state.projects.find((p) => p.id === projectId);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const safeId = path.basename(project.id);
  const projectDir = path.join(process.cwd(), ".data", "generated-apps", safeId);
  if (!(await exists(projectDir))) {
    return NextResponse.json(
      { error: "Generated project folder does not exist yet. Build the app first." },
      { status: 404 }
    );
  }

  if (action === "open-folder") {
    try {
      const opener =
        process.platform === "win32"
          ? "explorer.exe"
          : process.platform === "darwin"
            ? "open"
            : "xdg-open";
      const child = spawn(opener, [projectDir], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      return NextResponse.json({
        ok: true,
        action,
        output: `Opened folder: ${projectDir}`,
        state,
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to open folder." },
        { status: 500 }
      );
    }
  }

  const hasPackageJson = await exists(path.join(projectDir, "package.json"));
  const hasRequirements = await exists(path.join(projectDir, "requirements.txt"));
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const pyCmd = process.platform === "win32" ? "python" : "python3";

  let result: { ok: boolean; exitCode: number; output: string };
  let agentId: "kiran-fullstack" | "vikram-qa" | "zane-devops" = "zane-devops";

  if (action === "install") {
    agentId = "zane-devops";
    if (hasPackageJson) {
      result = await runProcess(npmCmd, ["install", "--no-audit", "--no-fund"], projectDir, 180000);
    } else if (hasRequirements) {
      result = await runProcess(pyCmd, ["-m", "pip", "install", "-r", "requirements.txt"], projectDir, 180000);
    } else {
      return NextResponse.json(
        { error: "No package.json or requirements.txt found in this project." },
        { status: 400 }
      );
    }
  } else if (action === "build") {
    agentId = "zane-devops";
    if (!hasPackageJson) {
      return NextResponse.json(
        { error: "No package.json found. Use Verify QA for non-Node projects." },
        { status: 400 }
      );
    }
    result = await runProcess(npmCmd, ["run", "build"], projectDir, 180000);
  } else if (action === "lint") {
    agentId = "vikram-qa";
    if (!hasPackageJson) {
      return NextResponse.json(
        { error: "No package.json found for linting." },
        { status: 400 }
      );
    }
    result = await runProcess(npmCmd, ["run", "lint"], projectDir, 120000);
  } else {
    // action === "test"
    agentId = "vikram-qa";
    if (hasPackageJson) {
      try {
        const pkg = JSON.parse(await fs.readFile(path.join(projectDir, "package.json"), "utf-8")) as {
          scripts?: Record<string, string>;
        };
        if (pkg.scripts?.test && !pkg.scripts.test.includes("no test specified")) {
          result = await runProcess(npmCmd, ["test"], projectDir, 120000);
        } else {
          const report = await verifyProjectOnDisk(state, project.id);
          await writeITState(state);
          return NextResponse.json({
            ok: Boolean(report?.passed),
            exitCode: report?.passed ? 0 : 1,
            action,
            output: report
              ? `${report.summary}\n${report.checks.map((c) => `[${c.status}] ${c.name}: ${c.detail}`).join("\n")}`
              : "No report generated.",
            report,
            state,
          });
        }
      } catch {
        const report = await verifyProjectOnDisk(state, project.id);
        await writeITState(state);
        return NextResponse.json({
          ok: Boolean(report?.passed),
          exitCode: report?.passed ? 0 : 1,
          action,
          output: report?.summary ?? "Verification completed.",
          report,
          state,
        });
      }
    } else {
      const report = await verifyProjectOnDisk(state, project.id);
      await writeITState(state);
      return NextResponse.json({
        ok: Boolean(report?.passed),
        exitCode: report?.passed ? 0 : 1,
        action,
        output: report
          ? `${report.summary}\n${report.checks.map((c) => `[${c.status}] ${c.name}: ${c.detail}`).join("\n")}`
          : "No report generated.",
        report,
        state,
      });
    }
  }

  bumpITAgentCompleted(
    state,
    agentId,
    `${action}: ${result.ok ? "OK" : "FAILED"} (${project.name})`
  );
  appendITLog(state, {
    agentId,
    agentName: agentId === "vikram-qa" ? "Vikram (QA)" : "Zane (Deploy)",
    action: `Run ${action} (${result.ok ? "PASS" : "FAIL"})`,
    detail: result.output.slice(0, 120) || `exit code ${result.exitCode}`,
  });

  if (action === "build" && project.generatedApp) {
    project.generatedApp.qaPassed = result.ok;
    project.generatedApp.qaReport = result.ok
      ? `Production build PASSED (${project.generatedApp.stack || project.generatedApp.appType}).`
      : `Production build FAILED (exit ${result.exitCode}). Click Auto-Fix QA to repair.`;
    if (result.ok) {
      project.status = "Live";
    }
  }

  await writeITState(state);

  return NextResponse.json({
    ok: result.ok,
    exitCode: result.exitCode,
    action,
    output: result.output || (result.ok ? "Completed successfully." : "Command failed."),
    state,
  });
}
