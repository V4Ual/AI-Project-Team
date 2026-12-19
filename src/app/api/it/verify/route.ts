import { NextResponse } from "next/server";
import { verifyProjectOnDisk } from "@/lib/it-verifier";
import { readITState, writeITState } from "@/lib/it-store";

export async function POST(request: Request) {
  let body: { projectId?: string };
  try {
    body = (await request.json()) as { projectId?: string };
  } catch {
    body = {};
  }

  const state = await readITState();
  const projectId = body.projectId || state.activeProjectId;

  try {
    const report = await verifyProjectOnDisk(state, projectId);
    if (!report) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    await writeITState(state);
    return NextResponse.json({
      state,
      report,
      collaborators: report.passed ? ["vikram-qa", "zane-devops"] : ["vikram-qa"],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Verification failed." },
      { status: 500 }
    );
  }
}
