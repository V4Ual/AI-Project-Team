import { NextResponse } from "next/server";
import {
  AIProvider,
  clearAgySession,
  maskProviderStatus,
  readAIConfig,
  readAgySession,
  writeAIConfig,
} from "@/lib/ai-engine";

export async function GET() {
  const [cfg, session] = await Promise.all([readAIConfig(), readAgySession()]);
  return NextResponse.json({
    ...maskProviderStatus(cfg),
    agySessionId: session.conversationId ?? null,
  });
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    provider?: AIProvider;
    apiKey?: string;
    model?: string;
    baseUrl?: string;
    resetSession?: boolean;
  };

  if (body.resetSession && !body.provider) {
    await clearAgySession();
    const cfg = await readAIConfig();
    return NextResponse.json({
      ...maskProviderStatus(cfg),
      agySessionId: null,
    });
  }

  const provider = body.provider ?? "unconfigured";
  const nextConfig = {
    provider,
    apiKey:
      provider === "gemini" || provider === "openai"
        ? body.apiKey?.trim()
        : undefined,
    model:
      provider === "gemini"
        ? body.model?.trim() || "gemini-2.5-flash"
        : provider === "openai"
          ? body.model?.trim() || "gpt-4o-mini"
          : provider === "ollama"
            ? body.model?.trim() || "llama3.2"
            : provider === "antigravity"
              ? body.model?.trim() || undefined
              : undefined,
    baseUrl:
      provider === "ollama"
        ? body.baseUrl?.trim() || "http://127.0.0.1:11434"
        : undefined,
  };

  await writeAIConfig(nextConfig);
  if (body.resetSession || provider !== "antigravity") {
    await clearAgySession();
  }
  const session = await readAgySession();
  return NextResponse.json({
    ...maskProviderStatus(nextConfig),
    agySessionId: session.conversationId ?? null,
  });
}
