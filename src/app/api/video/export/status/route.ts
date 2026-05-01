import { NextRequest, NextResponse } from "next/server";
import { getJob } from "@/lib/export-jobs";

export const runtime = "nodejs";

// GET /api/video/export/status?jobId=...
// Devuelve el estado actual del job. El cliente lo pollea cada ~800ms.
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const jobId = searchParams.get("jobId");
  if (!jobId) {
    return NextResponse.json({ error: "jobId requerido" }, { status: 400 });
  }
  const state = getJob(jobId);
  if (!state) {
    return NextResponse.json({ error: "job no encontrado o expirado" }, { status: 404 });
  }
  // No exponemos outputPath al cliente (solo el flag done + filename)
  if (state.status === "done") {
    return NextResponse.json({ status: "done", filename: state.filename });
  }
  return NextResponse.json(state);
}
