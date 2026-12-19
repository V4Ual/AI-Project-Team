import { runDynamicITAgentCommand } from "@/lib/it-agents";
import { readITState, writeITState } from "@/lib/it-store";
import { ITAgentId, ITChatMessage } from "@/types/team";

export async function POST(request: Request) {
  let body: { prompt?: string; agentId?: ITAgentId };
  try {
    body = (await request.json()) as { prompt?: string; agentId?: ITAgentId };
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const prompt = body.prompt?.trim();
  if (!prompt) {
    return new Response(JSON.stringify({ error: "Prompt is required." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (prompt.length > 8000) {
    return new Response(
      JSON.stringify({ error: "Prompt exceeds maximum length of 8,000 characters." }),
      {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // stream already closed
        }
      };

      const processLines: string[] = [];
      const addStatus = (line: string) => {
        processLines.push(line);
        sendEvent({ type: "status", message: line });
      };

      try {
        const state = await readITState();
        const targetId = body.agentId ?? "alex-pm";
        const targetAgent =
          state.agents.find((a) => a.id === targetId) ?? state.agents[0];

        addStatus(`Dispatching to ${targetAgent.name} (${targetAgent.role})...`);

        const result = await runDynamicITAgentCommand(
          state,
          prompt,
          targetId,
          (ev) => {
            if (ev.stage) addStatus(ev.stage);
            if (ev.chunk) sendEvent({ type: "chunk", text: ev.chunk });
          }
        );

        const nowMs = Date.now();
        const userMessage: ITChatMessage = {
          id: `msg-${nowMs}-u`,
          timestamp: new Date().toISOString(),
          sender: "user",
          agentId: targetAgent.id,
          agentName: "You",
          content: prompt,
        };

        const agentMessages: ITChatMessage[] =
          result.teamResponses && result.teamResponses.length > 0
            ? result.teamResponses.map((tr, idx) => ({
                id: `msg-${nowMs}-a-${idx}`,
                timestamp: new Date(nowMs + idx + 1).toISOString(),
                sender: "agent",
                agentId: tr.agentId,
                agentName: tr.agentName,
                content: tr.reply,
                actionsTaken: idx === 0 ? result.actionsTaken : undefined,
                collaborators: result.collaborators,
                processLog: idx === 0 ? processLines.slice(-8) : undefined,
              }))
            : [
                {
                  id: `msg-${nowMs}-a`,
                  timestamp: new Date().toISOString(),
                  sender: "agent",
                  agentId: result.primaryAgentId,
                  agentName: result.primaryAgentName,
                  content: result.reply,
                  actionsTaken: result.actionsTaken,
                  collaborators: result.collaborators,
                  processLog: processLines.slice(-8),
                },
              ];

        state.chatHistory = [...state.chatHistory, userMessage, ...agentMessages].slice(-50);
        await writeITState(state);

        sendEvent({
          type: "done",
          state,
          result,
          builtApp: Boolean(result.builtApp),
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to process task.";
        const needsConfig = message.includes("AI_NOT_CONFIGURED");
        sendEvent({
          type: "error",
          error: message,
          needsConfig,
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
