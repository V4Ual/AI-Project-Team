import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

export const runtime = "nodejs";

const FEMALE_AGENTS = new Set(["kiran-fullstack", "riya-backend"]);

function runPythonTts(
  cmd: string,
  scriptPath: string,
  text: string,
  outBase: string,
  agentId: string,
  gender: "male" | "female"
): Promise<{ outPath: string; backend: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      cmd,
      [
        scriptPath,
        "--text",
        text,
        "--out-base",
        outBase,
        "--agent",
        agentId,
        "--gender",
        gender,
      ],
      { windowsHide: true }
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Python TTS timed out"));
    }, 30000);

    child.stdout.on("data", (d: Buffer) => {
      stdout += d.toString("utf-8");
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString("utf-8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const lastLine = stdout.trim().split(/\r?\n/).pop()?.trim() ?? "";
      if (code === 0 && lastLine) {
        if (lastLine.startsWith("ENGINE:") && lastLine.includes("|")) {
          const idx = lastLine.indexOf("|");
          resolve({
            backend: lastLine.slice("ENGINE:".length, idx),
            outPath: lastLine.slice(idx + 1).trim(),
          });
        } else {
          resolve({ backend: "python", outPath: lastLine });
        }
      } else {
        reject(new Error(stderr.trim() || `Python TTS exited with code ${code}`));
      }
    });
  });
}

export async function POST(req: NextRequest) {
  let producedPath = "";
  try {
    const body = (await req.json()) as { text?: string; agentId?: string };
    const text = (body.text ?? "").trim();
    if (!text) {
      return NextResponse.json({ ok: false, fallback: "browser", error: "Empty text" });
    }

    const agentId = (body.agentId ?? "alex-pm").trim() || "alex-pm";
    const gender: "male" | "female" = FEMALE_AGENTS.has(agentId)
      ? "female"
      : "male";
    const scriptPath = path.join(process.cwd(), "scripts", "tts.py");
    const outBase = path.join(
      os.tmpdir(),
      `agent-tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    );

    const candidates = process.platform === "win32"
      ? ["python", "python3", "py"]
      : ["python3", "python"];

    let lastErr = "Python executable not found";
    let backend = "python";
    for (const cmd of candidates) {
      try {
        const res = await runPythonTts(
          cmd,
          scriptPath,
          text,
          outBase,
          agentId,
          gender
        );
        producedPath = res.outPath;
        backend = res.backend;
        break;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }

    if (!producedPath) {
      return NextResponse.json({
        ok: false,
        fallback: "browser",
        error: lastErr,
      });
    }

    const audioBytes = await fs.readFile(producedPath);
    const isMp3 = producedPath.toLowerCase().endsWith(".mp3");
    return new NextResponse(new Uint8Array(audioBytes), {
      status: 200,
      headers: {
        "Content-Type": isMp3 ? "audio/mpeg" : "audio/wav",
        "Cache-Control": "no-store",
        "X-TTS-Engine": "python",
        "X-TTS-Backend": backend,
      },
    });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      fallback: "browser",
      error: err instanceof Error ? err.message : "TTS error",
    });
  } finally {
    if (producedPath) {
      await fs.unlink(producedPath).catch(() => {});
    }
  }
}
