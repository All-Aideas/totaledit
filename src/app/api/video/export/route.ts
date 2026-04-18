import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import os from "os";
import type { TranscriptionResult, VideoAnalysis, VideoForm } from "@/lib/video-types";

// Runtime node obligatorio: Remotion usa Puppeteer/Chromium, no funciona en edge
export const runtime = "nodejs";
export const maxDuration = 300; // 5 min

export async function POST(req: NextRequest) {
  let tmpVideoPath = "";
  let tmpOutputPath = "";
  try {
    const fd = await req.formData();
    const file = fd.get("file");
    const payloadRaw = fd.get("payload");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "Archivo de video requerido" }, { status: 400 });
    }
    if (typeof payloadRaw !== "string") {
      return NextResponse.json({ error: "Payload de render requerido" }, { status: 400 });
    }

    const payload = JSON.parse(payloadRaw) as {
      transcription: TranscriptionResult;
      analysis: VideoAnalysis;
      form: VideoForm;
    };

    // Guardar el video en tmp
    const buf = Buffer.from(await file.arrayBuffer());
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "te-video-"));
    tmpVideoPath = path.join(tmpDir, "input.mp4");
    tmpOutputPath = path.join(tmpDir, "output.mp4");
    await fs.writeFile(tmpVideoPath, buf);

    // Import dinámico — evita bundling de bundler/renderer en el cliente
    const { bundle } = await import("@remotion/bundler");
    const { renderMedia, selectComposition } = await import("@remotion/renderer");

    const entryPoint = path.join(process.cwd(), "src", "remotion", "index.ts");
    const bundleLocation = await bundle({
      entryPoint,
      webpackOverride: (c) => c,
    });

    const inputProps = {
      videoUrl: `file://${tmpVideoPath.replace(/\\/g, "/")}`,
      transcription: payload.transcription,
      analysis: payload.analysis,
      form: payload.form,
    };

    const composition = await selectComposition({
      serveUrl: bundleLocation,
      id: "Video",
      inputProps,
    });

    await renderMedia({
      composition,
      serveUrl: bundleLocation,
      codec: "h264",
      outputLocation: tmpOutputPath,
      inputProps,
    });

    const output = await fs.readFile(tmpOutputPath);
    const outputArr = new Uint8Array(output);

    // Limpieza en background (no bloquea la respuesta)
    fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});

    return new NextResponse(outputArr, {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename="total-edit-${Date.now()}.mp4"`,
        "Content-Length": String(outputArr.byteLength),
      },
    });
  } catch (err) {
    // Cleanup best-effort
    if (tmpVideoPath) {
      const dir = path.dirname(tmpVideoPath);
      fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: "Render falló", detail: msg }, { status: 500 });
  }
}
