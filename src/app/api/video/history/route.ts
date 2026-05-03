import { NextRequest, NextResponse } from "next/server";
import { readVideoHistory, appendVideoHistory, deleteVideoHistory, type VideoHistoryEntry } from "@/lib/video-history";

export type { VideoHistoryEntry };

// GET /api/video/history       → lista todas las entradas (más recientes primero)
export async function GET(_req: NextRequest) {
  const entries = readVideoHistory();
  return NextResponse.json(entries.slice().reverse());
}

// POST /api/video/history      → guarda una nueva entrada
export async function POST(req: NextRequest) {
  const body = await req.json() as Omit<VideoHistoryEntry, "id" | "timestamp">;
  const entry = await appendVideoHistory(body);
  return NextResponse.json(entry, { status: 201 });
}

// DELETE /api/video/history?id=xxx → borra una entrada
export async function DELETE(req: NextRequest) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });
  await deleteVideoHistory(id);
  return NextResponse.json({ ok: true });
}
