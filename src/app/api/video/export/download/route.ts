import { NextRequest, NextResponse } from "next/server";
import { createReadStream, statSync } from "fs";
import { Readable } from "stream";
import type { ReadableStream as WebReadableStream } from "stream/web";
import { getJob, consumeJobCleanup } from "@/lib/export-jobs";
import { appendVideoHistory } from "@/lib/video-history";

export const runtime = "nodejs";
export const maxDuration = 60;

// GET /api/video/export/download?jobId=...
// Streamea el MP4 final del job. Tras servir el archivo, dispara el cleanup
// (borra tmpDir) y elimina el job del map.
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
  if (state.status !== "done") {
    return NextResponse.json({ error: `job no terminado: status=${state.status}` }, { status: 409 });
  }

  const { outputPath, filename } = state;
  const st = statSync(outputPath);

  const nodeStream = createReadStream(outputPath);

  // Guardar en historial de video cuando termina la descarga
  const historyData = {
    title: state.title ?? filename.replace(/^total-edit-\d+\.mp4$/, "Video exportado"),
    filename,
    durationSec: state.durationSec ?? 0,
    format: state.format ?? "9:16",
    objective: state.objective ?? "virality",
  };
  void appendVideoHistory(historyData).catch(() => { /* historial opcional */ });

  // Cleanup al final del stream
  nodeStream.on("close", () => {
    void consumeJobCleanup(jobId);
  });
  nodeStream.on("error", () => {
    void consumeJobCleanup(jobId);
  });

  // Convertir Node ReadableStream a Web ReadableStream para NextResponse
  const webStream = Readable.toWeb(nodeStream) as unknown as WebReadableStream<Uint8Array>;

  return new NextResponse(webStream as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "video/mp4",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(st.size),
    },
  });
}
