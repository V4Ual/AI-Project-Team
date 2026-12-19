import { NextResponse } from "next/server";
import { clearAgySession } from "@/lib/ai-engine";
import { readITState, resetITState } from "@/lib/it-store";

export async function GET() {
  const state = await readITState();
  return NextResponse.json(state);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action === "reset") {
    await clearAgySession();
    const fresh = await resetITState();
    return NextResponse.json(fresh);
  }
  const state = await readITState();
  return NextResponse.json(state);
}
