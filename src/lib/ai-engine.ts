import { spawn } from "child_process";
import { promises as fs } from "fs";
import path from "path";

const CONFIG_PATH = path.join(process.cwd(), ".data", "ai-config.json");
const LEGACY_CONFIG_PATH = path.join(process.cwd(), ".data", "hr-ai-config.json");
const AGY_SESSION_PATH = path.join(process.cwd(), ".data", "agy-session.json");

export interface AgySessionInfo {
  conversationId?: string;
  updatedAt?: string;
}

export async function readAgySession(): Promise<AgySessionInfo> {
  try {
    const raw = await fs.readFile(AGY_SESSION_PATH, "utf-8");
    const parsed = JSON.parse(raw) as AgySessionInfo;
    if (parsed && typeof parsed.conversationId === "string" && parsed.conversationId.trim()) {
      return { conversationId: parsed.conversationId.trim(), updatedAt: parsed.updatedAt };
    }
  } catch {
    // no active session yet
  }
  return {};
}

export async function writeAgySession(conversationId: string): Promise<void> {
  try {
    await fs.mkdir(path.dirname(AGY_SESSION_PATH), { recursive: true });
    await fs.writeFile(
      AGY_SESSION_PATH,
      JSON.stringify({ conversationId, updatedAt: new Date().toISOString() }, null, 2),
      "utf-8"
    );
  } catch {
    // ignore fs errors
  }
}

export async function clearAgySession(): Promise<void> {
  try {
    await fs.unlink(AGY_SESSION_PATH);
  } catch {
    // ignore missing file
  }
}

export type AIProvider = "antigravity" | "gemini" | "openai" | "ollama" | "unconfigured";

export interface AIConfig {
  provider: AIProvider;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export interface ProgressEvent {
  stage?: string;
  chunk?: string;
}

export async function readAIConfig(): Promise<AIConfig> {
  for (const filePath of [CONFIG_PATH, LEGACY_CONFIG_PATH]) {
    try {
      const raw = await fs.readFile(filePath, "utf-8");
      const parsed = JSON.parse(raw) as AIConfig;
      if (
        parsed.provider === "ollama" ||
        parsed.provider === "antigravity" ||
        ((parsed.provider === "gemini" || parsed.provider === "openai") && parsed.apiKey)
      ) {
        return parsed;
      }
    } catch {
      // try next
    }
  }

  if (process.env.GEMINI_API_KEY) {
    return {
      provider: "gemini",
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: "openai",
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    };
  }
  if (process.env.OLLAMA_MODEL) {
    return {
      provider: "ollama",
      model: process.env.OLLAMA_MODEL,
      baseUrl: process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434",
    };
  }

  return { provider: "unconfigured" };
}

export async function writeAIConfig(config: AIConfig): Promise<void> {
  try {
    await fs.mkdir(path.dirname(CONFIG_PATH), { recursive: true });
    await fs.writeFile(CONFIG_PATH, JSON.stringify(config, null, 2), "utf-8");
  } catch {
    // ignore fs errors
  }
}

export function maskProviderStatus(cfg: AIConfig): {
  provider: AIProvider;
  configured: boolean;
  model?: string;
  baseUrl?: string;
} {
  const configured =
    cfg.provider === "ollama" ||
    cfg.provider === "antigravity" ||
    ((cfg.provider === "gemini" || cfg.provider === "openai") && Boolean(cfg.apiKey));
  return {
    provider: configured ? cfg.provider : "unconfigured",
    configured,
    model: cfg.model,
    baseUrl: cfg.baseUrl,
  };
}

export async function callDynamicLLM(opts: {
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  onProgress?: (ev: ProgressEvent) => void;
}): Promise<string> {
  const cfg = await readAIConfig();
  const status = maskProviderStatus(cfg);
  if (!status.configured) {
    throw new Error(
      "AI_NOT_CONFIGURED: Connect Antigravity CLI (agy), Google Gemini, OpenAI, or Ollama in AI Settings."
    );
  }

  const temperature = opts.temperature ?? 0.45;
  const maxTokens = opts.maxTokens ?? 2048;

  if (cfg.provider === "antigravity") {
    return callAntigravityCLI(
      opts.systemPrompt,
      opts.userPrompt,
      cfg.model,
      opts.onProgress,
      Boolean(opts.jsonMode),
      opts.timeoutMs ?? 120000
    );
  }

  if (cfg.provider === "gemini") {
    opts.onProgress?.({ stage: `Calling Google Gemini (${cfg.model || "gemini-2.5-flash"})...` });
    const model = cfg.model || "gemini-2.5-flash";
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey!)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: opts.userPrompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
            ...(opts.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) throw new Error("Gemini returned an empty response.");
    return text;
  }

  if (cfg.provider === "openai") {
    opts.onProgress?.({ stage: `Calling OpenAI (${cfg.model || "gpt-4o-mini"})...` });
    const model = cfg.model || "gpt-4o-mini";
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        ...(opts.jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: opts.systemPrompt },
          { role: "user", content: opts.userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error("OpenAI returned an empty response.");
    return text;
  }

  if (cfg.provider === "ollama") {
    opts.onProgress?.({ stage: `Calling Ollama (${cfg.model || "llama3.2"})...` });
    const baseUrl = (cfg.baseUrl || "http://127.0.0.1:11434").replace(/\/$/, "");
    const model = cfg.model || "llama3.2";
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        ...(opts.jsonMode ? { format: "json" } : {}),
        messages: [
          { role: "system", content: opts.systemPrompt },
          { role: "user", content: opts.userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Ollama API error (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as { message?: { content?: string } };
    const text = data.message?.content?.trim();
    if (!text) throw new Error("Ollama returned an empty response.");
    return text;
  }

  throw new Error("Unsupported AI provider.");
}

async function resolveAgyBinary(): Promise<string> {
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const defaultWinPath = path.join(process.env.LOCALAPPDATA, "agy", "bin", "agy.exe");
    try {
      await fs.access(defaultWinPath);
      return defaultWinPath;
    } catch {
      // fall back to PATH lookup
    }
  }
  return "agy";
}

function parseAgyOutput(rawOutput: string): {
  text: string;
  conversationId?: string;
} {
  const trimmed = rawOutput.trim();
  try {
    const obj = JSON.parse(trimmed) as Record<string, unknown>;
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      const convId =
        typeof obj.conversation_id === "string"
          ? obj.conversation_id
          : typeof obj.conversationId === "string"
            ? obj.conversationId
            : typeof obj.session_id === "string"
              ? obj.session_id
              : typeof obj.sessionId === "string"
                ? obj.sessionId
                : undefined;

      // Only unwrap CLI envelope if it carries a known response text field
      const inner =
        typeof obj.response === "string"
          ? obj.response
          : typeof obj.result === "string"
            ? obj.result
            : typeof obj.text === "string"
              ? obj.text
              : typeof obj.output === "string"
                ? obj.output
                : typeof obj.message === "string"
                  ? obj.message
                  : typeof obj.content === "string"
                    ? obj.content
                    : undefined;

      if (inner !== undefined) {
        return { text: inner.trim(), conversationId: convId?.trim() || undefined };
      }
      return { text: trimmed, conversationId: convId?.trim() || undefined };
    }
  } catch {
    // plain text output
  }
  return { text: trimmed };
}

function runAgySpawn(
  bin: string,
  fullPrompt: string,
  opts: {
    outputFormat: "json" | "text";
    conversationId?: string;
    model?: string;
    timeoutMs?: number;
    onProgress?: (ev: ProgressEvent) => void;
  }
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const args = [
    "--output-format",
    opts.outputFormat,
    "--disable-slash-commands",
    `-p=${fullPrompt}`,
  ];
  if (opts.conversationId) {
    args.push("--conversation", opts.conversationId);
  }
  if (opts.model && opts.model.trim()) {
    args.push(`--model=${opts.model.trim()}`);
  }

  const timeoutMs = opts.timeoutMs ?? 120000;

  return new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn(bin, args, {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // ignore kill error
      }
      reject(
        new Error(
          `Antigravity CLI timed out after ${Math.round(timeoutMs / 1000)}s.`
        )
      );
    }, timeoutMs);

    if (child.pid) {
      const sessionNote = opts.conversationId
        ? ` [session ${opts.conversationId.slice(0, 8)}]`
        : " [new session]";
      opts.onProgress?.({
        stage: `agy running (PID ${child.pid})${sessionNote}...`,
      });
    }

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf-8");
      stdout += text;
      if (opts.outputFormat === "text") {
        opts.onProgress?.({ chunk: text });
      }
    });

    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf-8");
      stderr += text;
      const trimmed = text.trim();
      if (trimmed) {
        opts.onProgress?.({ stage: `agy: ${trimmed.slice(0, 140)}` });
      }
    });

    child.on("error", (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err.code === "ENOENT") {
        reject(
          new Error(
            "Antigravity CLI (agy) is not installed on this machine. Install in PowerShell with: irm https://antigravity.google/cli/install.ps1 | iex — then run `agy` once to sign in."
          )
        );
      } else {
        reject(new Error(`Failed to start Antigravity CLI: ${err.message}`));
      }
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        exitCode: code ?? 1,
      });
    });
  });
}

async function callAntigravityCLI(
  systemPrompt: string,
  userPrompt: string,
  model?: string,
  onProgress?: (ev: ProgressEvent) => void,
  fastJsonDirect = false,
  timeoutMs = 120000
): Promise<string> {
  const bin = await resolveAgyBinary();

  const fastPrefix = fastJsonDirect
    ? "FAST_DIRECT_JSON: Reply directly in a single turn with valid JSON only. Do NOT run shell/file tools or inspect files.\n\n"
    : "";
  const maxPromptChars = 22000;
  let fullPrompt = `${fastPrefix}${systemPrompt}\n\nUser Request:\n${userPrompt}`;
  if (fullPrompt.length > maxPromptChars) {
    fullPrompt = `${fastPrefix}${systemPrompt.slice(0, maxPromptChars - fastPrefix.length - userPrompt.length - 80)}\n\nUser Request:\n${userPrompt}`;
    onProgress?.({ stage: "Prompt trimmed to fit CLI length limit..." });
  }

  const savedSession = await readAgySession();
  let activeConversationId = savedSession.conversationId;
  let activeModel = model?.trim() || undefined;
  let outputFormat: "json" | "text" = "json";

  onProgress?.({
    stage: activeConversationId
      ? `Resuming agy session (${activeConversationId.slice(0, 8)})...`
      : "Starting Antigravity CLI (agy) session...",
  });

  let run = await runAgySpawn(bin, fullPrompt, {
    outputFormat,
    conversationId: activeConversationId,
    model: activeModel,
    timeoutMs,
    onProgress,
  });

  // 1) If resuming a stored conversation failed (404 / expired / unsupported flag), start a fresh session cleanly
  if (run.exitCode !== 0 && activeConversationId) {
    const combined = `${run.stderr}\n${run.stdout}`;
    if (/NOT_FOUND|404|not found|conversation|session/i.test(combined) || run.exitCode === 2) {
      onProgress?.({
        stage: "Stored agy session not found — starting fresh session...",
      });
      await clearAgySession();
      activeConversationId = undefined;
      run = await runAgySpawn(bin, fullPrompt, {
        outputFormat,
        model: activeModel,
        timeoutMs,
        onProgress,
      });
    }
  }

  // 2) If --output-format json or --conversation flag caused exit code 2, fall back to text mode
  if (run.exitCode === 2 && outputFormat === "json") {
    onProgress?.({ stage: "Switching agy CLI to plain text mode..." });
    outputFormat = "text";
    run = await runAgySpawn(bin, fullPrompt, {
      outputFormat,
      model: activeModel,
      timeoutMs,
      onProgress,
    });
  }

  // 3) If a custom --model returned 404 NOT_FOUND, clear it for this call and retry with CLI default model
  if (run.exitCode !== 0 && activeModel) {
    const combined = `${run.stderr}\n${run.stdout}`;
    if (/NOT_FOUND|404|not found|model/i.test(combined)) {
      onProgress?.({
        stage: `Model "${activeModel}" returned 404 — retrying with agy default model...`,
      });
      activeModel = undefined;
      run = await runAgySpawn(bin, fullPrompt, {
        outputFormat,
        conversationId: activeConversationId,
        timeoutMs,
        onProgress,
      });
    }
  }

  if (run.exitCode !== 0) {
    const combined = (run.stderr || run.stdout || "").trim();
    if (/NOT_FOUND|code 404|Requested entity was not found/i.test(combined)) {
      await clearAgySession();
      throw new Error(
        `Antigravity CLI returned 404 NOT_FOUND (stale CLI model or session). Open terminal, run \`agy\` and type \`/model\` to pick an active model (e.g. Gemini 4 Hydrogen), or update agy via \`irm https://antigravity.google/cli/install.ps1 | iex\`. Raw: ${combined.slice(0, 200)}`
      );
    }
    throw new Error(
      `Antigravity CLI exited with code ${run.exitCode}: ${(combined || "Ensure you signed in by running `agy` once.").slice(0, 260)}`
    );
  }

  if (!run.stdout) {
    throw new Error("Antigravity CLI returned an empty response.");
  }

  const parsed = outputFormat === "json" ? parseAgyOutput(run.stdout) : { text: run.stdout };
  if (parsed.conversationId) {
    await writeAgySession(parsed.conversationId);
  }
  onProgress?.({ stage: "agy finished — applying result..." });
  return parsed.text;
}

export function extractJsonFromLLM<T>(raw: string, strict = false): T {
  const trimmed = raw.trim();

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // continue
  }

  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(trimmed)) !== null) {
    try {
      return JSON.parse(match[1].trim()) as T;
    } catch {
      // try next block
    }
  }

  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] !== "{") continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let j = i; j < trimmed.length; j++) {
      const ch = trimmed[j];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\" && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) {
            const candidate = trimmed.slice(i, j + 1);
            try {
              const parsed = JSON.parse(candidate) as T;
              if (parsed && typeof parsed === "object") {
                return parsed;
              }
            } catch {
              // ignore non-JSON brace block
            }
            break;
          }
        }
      }
    }
  }

  if (strict) {
    throw new Error("AI response was not valid JSON. Please retry the request.");
  }

  return { reply: trimmed } as T;
}
