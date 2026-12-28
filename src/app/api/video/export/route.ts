import { NextRequest, NextResponse } from "next/server";
import { createReadStream, promises as fs, statSync } from "fs";
import http from "http";
import { AddressInfo } from "net";
import path from "path";
import os from "os";
import type { TranscriptionResult, VideoAnalysis, VideoForm, ExtraAssetMeta, AssetKind } from "@/lib/video-types";
import { estaApagado, nivelesDe } from "@/lib/acabado";
import { traerMedia } from "@/lib/media-local";
import { createJob, setJobState, setJobCleanup, type ExportJobStep } from "@/lib/export-jobs";

// Mini HTTP server efímero que sirve los archivos de tmpDir.
// Remotion exige URLs http(s); no acepta file://.
function startTmpServer(tmpDir: string): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
        const safeName = path.basename(reqPath);
        const filePath = path.join(tmpDir, safeName);
        if (!filePath.startsWith(tmpDir)) {
          res.statusCode = 403;
          res.end("Forbidden");
          return;
        }
        const st = statSync(filePath);
        const ext = path.extname(safeName).toLowerCase();
        const contentType =
          ext === ".mp4" || ext === ".mov" ? "video/mp4" :
          ext === ".webm" ? "video/webm" :
          ext === ".png" ? "image/png" :
          ext === ".gif" ? "image/gif" :
          ext === ".webp" ? "image/webp" :
          ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" :
          ext === ".mp3" ? "audio/mpeg" :
          ext === ".wav" ? "audio/wav" :
          "application/octet-stream";
        res.setHeader("Content-Type", contentType);
        res.setHeader("Content-Length", String(st.size));
        res.setHeader("Accept-Ranges", "bytes");
        const range = req.headers.range;
        if (range) {
          const m = /bytes=(\d+)-(\d*)/.exec(range);
          if (m) {
            const start = parseInt(m[1], 10);
            const end = m[2] ? parseInt(m[2], 10) : st.size - 1;
            res.statusCode = 206;
            res.setHeader("Content-Range", `bytes ${start}-${end}/${st.size}`);
            res.setHeader("Content-Length", String(end - start + 1));
            createReadStream(filePath, { start, end }).pipe(res);
            return;
          }
        }
        createReadStream(filePath).pipe(res);
      } catch {
        res.statusCode = 404;
        res.end("Not found");
      }
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve({
        baseUrl,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

// Runtime node obligatorio: Remotion usa Puppeteer/Chromium, no funciona en edge
export const runtime = "nodejs";
export const maxDuration = 300; // 5 min

const CHROMIUM_OPTIONS = {
  disableWebSecurity: true,
  ignoreCertificateErrors: true,
  // Se probó gl:"angle" (compositing por GPU vía ANGLE, para usar la
  // integrada en vez de software rendering) y midió MÁS LENTO en esta
  // máquina: 35.8s vs 29.0s de base en un benchmark de 15s (3 corridas).
  // La integrada comparte 2GB de VRAM con el resto del sistema y contiende
  // en vez de ayudar. No reactivar sin volver a medir en la máquina real —
  // el script queda en scratchpad de la sesión que lo probó.
} as const;

// Las escenas 3D usan WebGL, y Chrome sin GPU declarada no lo da: con ANGLE sí
// (en Windows, DirectX). Sólo se prende si el video tiene 3D, por lo que se midió
// arriba. REMOTION_GL permite probar otro motor sin tocar código (ej. swangle).
const GL_3D = (process.env.REMOTION_GL ?? "angle") as "angle" | "swangle" | "egl";

// Remotion limita su default a min(8, núcleos/2) asumiendo un server
// multi-tenant. Esta app corre siempre local (ver CLAUDE.md) y renderiza un
// video a la vez, así que en teoría hay margen para pedirle más núcleos —
// pero medido en esta máquina (16 hilos) no dio una mejora real: concurrency
// 12 dio la misma media que el default de 8 (25.6–31.4s vs 27.7–29.0s, ruido
// normal entre corridas) y concurrency 16 (todos los núcleos, sin margen
// para el resto del sistema) midió claramente peor por sobre-suscripción
// (40.2s). Se deja el default de Remotion. Si un video más pesado que texto
// plano (con imágenes, video B-roll, efectos) responde distinto, se puede
// probar sin tocar código con REMOTION_CONCURRENCY en .env.local — medilo
// antes de asumir que ayuda, como acá.
const RENDER_CONCURRENCY = process.env.REMOTION_CONCURRENCY
  ? parseInt(process.env.REMOTION_CONCURRENCY, 10)
  : null;

function hintForStep(step: ExportJobStep | "parse_form_data"): string {
  switch (step) {
    case "init": return "Inicialización falló. Reintentá.";
    case "tmp_write_input": return "No se pudo guardar el video en tmp. Revisá espacio en disco.";
    case "tmp_write_assets": return "No se pudo guardar los assets extra en tmp.";
    case "start_tmp_server": return "No se pudo levantar el servidor http efímero para servir los archivos a Remotion.";
    case "descargar_media": return "No se pudieron guardar los videos y fotos de internet. Revisá la conexión y el espacio en disco.";
    case "remotion_bundle": return "Bundle de Remotion falló. Revisá imports en src/remotion/* (sin alias @/).";
    case "remotion_select_composition": return "selectComposition falló. Revisá los inputProps de la composición.";
    case "remotion_render": return "Render falló. Mirá la consola del server para el stack de Remotion.";
    case "remotion_render_retry": return "Falló dos veces leyendo cuadros del video original (se quedó sin memoria para la caché de cuadros). Cerrá otras apps pesadas y reintentá; si sigue, probá con menos cortes (silencios en 'Suave') o recortá el video en partes.";
    case "tmp_read_output": return "No se pudo leer el MP4 generado de tmp.";
    case "parse_form_data": return "Body inválido. Reintentá la subida del video.";
    default: return "Reintentá. Si persiste, mirá la terminal de dev.";
  }
}

// POST: devuelve inmediatamente { jobId } y arranca el render en background.
// El cliente debe pollear /api/video/export/status?jobId=X y descargar
// con /api/video/export/download?jobId=X cuando state.status === "done".
export async function POST(req: NextRequest) {
  let tmpDir = "";
  try {
    const fd = await req.formData();
    const file = fd.get("file");
    const payloadRaw = fd.get("payload");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "Archivo de video requerido", step: "parse_form_data", hint: hintForStep("parse_form_data") }, { status: 400 });
    }
    if (typeof payloadRaw !== "string") {
      return NextResponse.json({ error: "Payload de render requerido", step: "parse_form_data", hint: hintForStep("parse_form_data") }, { status: 400 });
    }

    const payload = JSON.parse(payloadRaw) as {
      transcription: TranscriptionResult;
      analysis: VideoAnalysis;
      form: VideoForm;
      extraAssetsMeta?: ExtraAssetMeta[];
    };

    // Sincronía obligatoria: parse formData + write tmp deben pasar ANTES de
    // devolver al cliente (los Blobs viven en el scope del request).
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "te-video-"));
    const tmpVideoPath = path.join(tmpDir, "input.mp4");
    const tmpOutputPath = path.join(tmpDir, "output.mp4");

    const buf = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(tmpVideoPath, buf);

    // Música de fondo opcional. Si vino, la guardamos en tmpDir para que el
    // tmpServer la sirva con un URL http (Remotion no acepta file://).
    let musicFilename: string | null = null;
    const musicBlob = fd.get("music");
    if (musicBlob instanceof Blob) {
      const rawName = (musicBlob as File).name ?? "music.mp3";
      const ext = rawName.includes(".") ? rawName.slice(rawName.lastIndexOf(".")) : ".mp3";
      musicFilename = `music${ext}`;
      const musicBuf = Buffer.from(await musicBlob.arrayBuffer());
      await fs.writeFile(path.join(tmpDir, musicFilename), musicBuf);
    }

    const extraAssets: Record<string, { url: string; kind: AssetKind }> = {};
    const assetFilenames: Record<string, string> = {};
    const meta = payload.extraAssetsMeta ?? [];
    for (const m of meta) {
      const blob = fd.get(`extra_${m.id}`);
      if (!(blob instanceof Blob)) continue;
      const ext = m.filename.includes(".") ? m.filename.slice(m.filename.lastIndexOf(".")) : "";
      const fallbackExt = m.kind === "video" ? ".mp4" : m.kind === "gif" ? ".gif" : ".png";
      const assetFilename = `${m.id}${ext || fallbackExt}`;
      const assetPath = path.join(tmpDir, assetFilename);
      const assetBuf = Buffer.from(await blob.arrayBuffer());
      await fs.writeFile(assetPath, assetBuf);
      assetFilenames[m.id] = assetFilename;
      extraAssets[m.id] = { url: "", kind: m.kind };
    }

    const jobId = createJob();
    const tmpDirCaptured = tmpDir;
    const filename = `total-edit-${Date.now()}.mp4`;

    // Cleanup: se ejecuta tras /download, o por GC de jobs viejos.
    setJobCleanup(jobId, async () => {
      await fs.rm(tmpDirCaptured, { recursive: true, force: true }).catch(() => {});
    });

    // Render en background — NO awaiteamos.
    void runExportJob({
      jobId,
      tmpDir: tmpDirCaptured,
      tmpVideoPath,
      tmpOutputPath,
      filename,
      payload,
      extraAssets,
      assetFilenames,
      musicFilename,
    });

    return NextResponse.json({ jobId, filename }, { status: 202 });
  } catch (err) {
    if (tmpDir) {
      fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[/api/video/export] parse_form_data FAILED:`, msg);
    return NextResponse.json(
      { error: msg, step: "parse_form_data", hint: hintForStep("parse_form_data") },
      { status: 500 }
    );
  }
}

// ─── Render job (corre en background, actualiza el job state) ────────────────
async function runExportJob(args: {
  jobId: string;
  tmpDir: string;
  tmpVideoPath: string;
  tmpOutputPath: string;
  filename: string;
  payload: { transcription: TranscriptionResult; analysis: VideoAnalysis; form: VideoForm; extraAssetsMeta?: ExtraAssetMeta[] };
  extraAssets: Record<string, { url: string; kind: AssetKind }>;
  assetFilenames: Record<string, string>;
  musicFilename: string | null;
}) {
  const { jobId, tmpDir, tmpVideoPath, tmpOutputPath, filename, payload, extraAssets, assetFilenames, musicFilename } = args;
  let step: ExportJobStep = "init";
  let tmpServer: { baseUrl: string; close: () => Promise<void> } | null = null;

  try {
    step = "start_tmp_server";
    setJobState(jobId, { status: "running", step, progress: 0.02, message: "Levantando servidor http efímero..." });
    tmpServer = await startTmpServer(tmpDir);
    for (const id of Object.keys(extraAssets)) {
      extraAssets[id].url = `${tmpServer.baseUrl}/${assetFilenames[id]}`;
    }

    step = "descargar_media";
    const media = await traerMedia(payload.analysis.topVisuals ?? [], tmpDir, tmpServer.baseUrl, (h, t) =>
      setJobState(jobId, { status: "running", step, progress: 0.02 + 0.03 * (h / Math.max(1, t)), message: `Bajando videos y fotos... ${h} de ${t}` }));
    if (media.fallas.length > 0) console.warn(`[export job ${jobId}] step=descargar_media quedaron en texto:`, media.fallas);
    const analysis = { ...payload.analysis, topVisuals: payload.analysis.topVisuals && media.visuals };
    const con3D = media.visuals.some((v) => v.kind === "escena3d");
    // Cada Chrome guarda sus propias capas de los efectos 3D en la placa de video. Con 8 a la
    // vez no entran en una integrada de 2 GB: con efectos van 4 (REMOTION_CONCURRENCY manda).
    const concurrencia = RENDER_CONCURRENCY ?? (con3D && !estaApagado(nivelesDe(payload.form.acabado)) ? Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))) : null);
    const chromiumOptions = con3D ? { ...CHROMIUM_OPTIONS, gl: GL_3D } : CHROMIUM_OPTIONS;
    const notaMedia = media.fallas.length > 0 ? ` (${media.fallas.length} visual/es no bajaron y van en texto)` : "";

    void tmpVideoPath; // ya no construimos URL desde el path; va por baseUrl

    const { bundle } = await import("@remotion/bundler");
    const { renderMedia, selectComposition } = await import("@remotion/renderer");

    step = "remotion_bundle";
    setJobState(jobId, { status: "running", step, progress: 0.05, message: "Bundleando composición..." });
    const entryPoint = path.join(process.cwd(), "src", "remotion", "index.ts");
    const bundleLocation = await bundle({
      entryPoint,
      webpackOverride: (c) => c,
    });

    const inputProps = {
      videoUrl: `${tmpServer.baseUrl}/input.mp4`,
      transcription: payload.transcription,
      analysis,
      form: payload.form,
      extraAssets,
      musicUrl: musicFilename ? `${tmpServer.baseUrl}/${musicFilename}` : undefined,
    };

    step = "remotion_select_composition";
    setJobState(jobId, { status: "running", step, progress: 0.10, message: "Seleccionando composición..." });
    const composition = await selectComposition({
      serveUrl: bundleLocation,
      id: "Video",
      inputProps,
      chromiumOptions,
      // Default 28s alcanza para metadatos pero falla con videos pesados.
      // 5 min cubre casos extremos sin quedarse colgado para siempre.
      timeoutInMilliseconds: 5 * 60 * 1000,
    });

    step = "remotion_render";
    setJobState(jobId, { status: "running", step, progress: 0.12, message: "Renderizando frames..." });
    const renderizar = (concurrency: number | null, etiqueta: string) =>
      renderMedia({
        composition,
        serveUrl: bundleLocation,
        codec: "h264",
        outputLocation: tmpOutputPath,
        inputProps,
        chromiumOptions,
        concurrency,
        // Sube el timeout de delayRender (default 28s). Cubre fetch del input.mp4
        // por el proxy interno de Remotion en videos pesados o cuando ffmpeg
        // tarda más en decodificar.
        timeoutInMilliseconds: 5 * 60 * 1000,
        // Remotion expone progress 0-1 en el callback. Lo mapeamos al rango 0.12–0.95
        // para dejar margen para los pasos de bundle/select previos y de read final.
        onProgress: ({ progress }) => {
          const pct = 0.12 + progress * 0.83;
          setJobState(jobId, {
            status: "running",
            step,
            progress: pct,
            message: `${etiqueta}... ${Math.round(progress * 100)}% de frames${notaMedia}`,
          });
        },
      });

    try {
      await renderizar(concurrencia, "Renderizando");
    } catch (e) {
      // "No frame found at position": la caché de cuadros de <OffthreadVideo>
      // se quedó corta y descartó un cuadro que todavía hacía falta. Pasó de
      // verdad, de forma intermitente, exportando un video de celular de 17
      // Mbps con silencios cortados (cada corte obliga a saltar a otro punto
      // del original). Con la mitad de procesos en paralelo hay menos saltos
      // simultáneos y la caché alcanza. Cualquier otro error sigue de largo.
      if (!String(e).includes("No frame found at position")) throw e;
      console.warn(`[export job ${jobId}] step=remotion_render "No frame found" → reintento con menos concurrencia`);
      step = "remotion_render_retry";
      setJobState(jobId, { status: "running", step, progress: 0.12, message: "Reintentando con menos procesos en paralelo..." });
      await renderizar(Math.max(1, Math.floor((concurrencia ?? 8) / 2)), "Reintentando (menos procesos en paralelo)");
    }

    step = "tmp_read_output";
    setJobState(jobId, { status: "running", step, progress: 0.97, message: "Finalizando..." });
    // No leemos el archivo a memoria — lo deja en tmpOutputPath y /download lo streamea
    const st = await fs.stat(tmpOutputPath);
    if (st.size === 0) {
      throw new Error("MP4 generado tiene 0 bytes");
    }

    setJobState(jobId, {
      status: "done",
      outputPath: tmpOutputPath,
      filename,
      title: payload.analysis.title,
      durationSec: payload.transcription.duration,
      format: payload.form.format,
      objective: payload.form.objective,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[export job ${jobId}] step=${step} FAILED:`, msg);
    setJobState(jobId, {
      status: "error",
      step,
      error: msg,
      hint: hintForStep(step),
    });
  } finally {
    // Cerrar servidor http efímero (siempre)
    if (tmpServer) {
      await tmpServer.close().catch(() => {});
    }
  }
}
