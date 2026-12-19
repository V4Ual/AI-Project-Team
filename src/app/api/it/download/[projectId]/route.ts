import { NextResponse } from "next/server";
import { readITState } from "@/lib/it-store";
import { buildZipBuffer } from "@/lib/zip";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const state = await readITState();
  const project = state.projects.find((p) => p.id === projectId);
  const files = project?.generatedApp?.files ?? [];

  if (!project || files.length === 0) {
    return NextResponse.json(
      { error: "No generated project files found to download." },
      { status: 404 }
    );
  }

  const zipBuf = buildZipBuffer(files);
  const safeName =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "project";

  return new NextResponse(new Uint8Array(zipBuf), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeName}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
