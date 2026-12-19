import { NextResponse } from "next/server";
import { createProjectWithPM } from "@/lib/it-agents";
import { buildApplicationForProject } from "@/lib/it-builder";
import { readITState, writeITState } from "@/lib/it-store";

export async function POST(request: Request) {
  let body: {
    projectId?: string;
    name?: string;
    brief?: string;
    stack?: string;
    stream?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const wantsStream =
    Boolean(body.stream) ||
    (request.headers.get("accept") ?? "").includes("text/event-stream");

  const runBuild = async (
    onProgress?: (ev: { stage?: string; chunk?: string }) => void
  ) => {
    const state = await readITState();
    let targetProjectId = body.projectId || state.activeProjectId;

    if (body.name && body.name.trim()) {
      const created = createProjectWithPM(
        state,
        body.name.trim(),
        body.brief?.trim() || body.name.trim()
      );
      targetProjectId = created.project.id;
    }

    onProgress?.({
      stage: `Preparing build${body.stack?.trim() ? ` [${body.stack.trim()}]` : ""}...`,
    });

    const bundle = await buildApplicationForProject(
      state,
      targetProjectId,
      onProgress,
      body.stack
    );
    if (!bundle) {
      return { notFound: true as const };
    }

    await writeITState(state);

    return {
      notFound: false as const,
      state,
      projectId: targetProjectId,
      stack: bundle.stack ?? bundle.appType,
      fileCount: bundle.files.length,
      hasPreview: Boolean(bundle.previewHtml),
      qaPassed: bundle.qaPassed,
      qaReport: bundle.qaReport,
      previewUrl: `/api/it/preview/${targetProjectId}`,
      collaborators: [
        "alex-pm",
        "kiran-fullstack",
        "sam-frontend",
        "riya-backend",
        "vikram-qa",
        "zane-devops",
      ],
    };
  };

  if (wantsStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
            );
          } catch {
            // stream closed
          }
        };
        try {
          const result = await runBuild((ev) => {
            if (ev.stage) send({ type: "status", message: ev.stage });
            if (ev.chunk) send({ type: "chunk", text: ev.chunk });
          });
          if (result.notFound) {
            send({ type: "error", error: "Project not found" });
          } else {
            send({ type: "done", ...result });
          }
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Failed to build app.";
          send({
            type: "error",
            error: message,
            needsConfig: message.includes("AI_NOT_CONFIGURED"),
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  try {
    const result = await runBuild();
    if (result.notFound) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to build app.";
    const needsConfig = message.includes("AI_NOT_CONFIGURED");
    return NextResponse.json(
      { error: message, needsConfig },
      { status: needsConfig ? 428 : 502 }
    );
  }
}
