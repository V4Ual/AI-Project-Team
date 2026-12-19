import { NextResponse } from "next/server";
import { readITState } from "@/lib/it-store";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await context.params;
  const state = await readITState();
  const project = state.projects.find((p) => p.id === projectId);
  const bundle = project?.generatedApp;

  if (!bundle) {
    return new NextResponse(
      "<!DOCTYPE html><html><body style='background:#060a14;color:#e2e8f0;font-family:sans-serif;padding:40px'><h2>App not built yet</h2><p>Click 'Build Working App' in the Project Studio to generate this project.</p></body></html>",
      {
        status: 404,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }
    );
  }

  if (bundle.previewHtml) {
    return new NextResponse(bundle.previewHtml, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  const fileItems = bundle.files
    .map(
      (f) =>
        `<li style="padding:6px 0;border-bottom:1px solid #1e293b;font-family:monospace;color:#7dd3fc">${escapeHtml(f.path)} <span style="color:#64748b">(${escapeHtml(f.language)}, ${f.content.length} bytes)</span></li>`
    )
    .join("");
  const runBlock = bundle.runCommand
    ? `<pre style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:12px;color:#6ee7b7;overflow:auto">${escapeHtml(bundle.runCommand)}</pre>`
    : "";

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${escapeHtml(bundle.appTitle)}</title></head>
<body style="background:#060a14;color:#e2e8f0;font-family:Inter,system-ui,sans-serif;padding:36px;max-width:760px;margin:0 auto">
  <h1 style="margin:0 0 8px">${escapeHtml(bundle.appTitle)}</h1>
  <p style="color:#38bdf8;margin:0 0 18px">Stack: ${escapeHtml(bundle.stack || bundle.appType)}</p>
  <p style="color:#cbd5e1;line-height:1.6">${escapeHtml(bundle.summary || project?.brief || "Multi-file project generated.")}</p>
  <p style="color:#94a3b8;font-size:13px">Output folder: <code>.data/generated-apps/${escapeHtml(projectId)}/</code></p>
  ${runBlock ? `<h3>Run Locally</h3>${runBlock}` : ""}
  <h3>Generated Files (${bundle.files.length})</h3>
  <ul style="list-style:none;padding:0">${fileItems}</ul>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
