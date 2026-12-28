// In-memory job map para exports de video.
// Uso un global para sobrevivir al HMR de Next dev (sino se pierde en cada save).
//
// IMPORTANTE: este store solo funciona porque Total Edit corre 100% local en una
// sola instancia. En multi-server/edge habría que usar Redis o similar.

import type { AssetKind } from "./video-types";

export type ExportJobStep =
  | "init"
  | "tmp_write_input"
  | "tmp_write_assets"
  | "start_tmp_server"
  | "descargar_media"
  | "remotion_bundle"
  | "remotion_select_composition"
  | "remotion_render"
  | "remotion_render_retry"
  | "tmp_read_output";

export type ExportJobState =
  | { status: "queued"; step: ExportJobStep; progress: number; message: string }
  | { status: "running"; step: ExportJobStep; progress: number; message: string }
  | { status: "done"; outputPath: string; filename: string; title?: string; durationSec?: number; format?: string; objective?: string }
  | { status: "error"; step: ExportJobStep; error: string; hint: string };

interface ExportJobInternal {
  state: ExportJobState;
  // Cleanup hook llamado por el endpoint /download tras servir el archivo.
  cleanup?: () => Promise<void> | void;
  createdAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __teExportJobs: Map<string, ExportJobInternal> | undefined;
}

const jobs: Map<string, ExportJobInternal> =
  globalThis.__teExportJobs ?? (globalThis.__teExportJobs = new Map());

export function createJob(): string {
  // crypto.randomUUID está en runtime node de Next 15
  const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  jobs.set(id, {
    state: { status: "queued", step: "init", progress: 0, message: "Encolando..." },
    createdAt: Date.now(),
  });
  // Limpiar jobs viejos (> 30 min) para no leakear memoria si el user se va
  const CUTOFF = Date.now() - 30 * 60 * 1000;
  for (const [k, v] of jobs.entries()) {
    if (v.createdAt < CUTOFF) {
      v.cleanup?.();
      jobs.delete(k);
    }
  }
  return id;
}

export function getJob(id: string): ExportJobState | undefined {
  return jobs.get(id)?.state;
}

export function setJobState(id: string, state: ExportJobState): void {
  const j = jobs.get(id);
  if (!j) return;
  j.state = state;
}

export function setJobCleanup(id: string, cleanup: () => Promise<void> | void): void {
  const j = jobs.get(id);
  if (!j) return;
  j.cleanup = cleanup;
}

export async function consumeJobCleanup(id: string): Promise<void> {
  const j = jobs.get(id);
  if (!j) return;
  if (j.cleanup) {
    try { await j.cleanup(); } catch { /* ignore */ }
    j.cleanup = undefined;
  }
  jobs.delete(id);
}

// Helper para construir el message del step (UI lo muestra debajo de la barra)
export function messageForStep(step: ExportJobStep): string {
  switch (step) {
    case "init": return "Inicializando...";
    case "tmp_write_input": return "Guardando video en tmp...";
    case "tmp_write_assets": return "Guardando assets extra...";
    case "start_tmp_server": return "Levantando servidor http efímero...";
    case "remotion_bundle": return "Bundleando composición Remotion...";
    case "remotion_select_composition": return "Seleccionando composición...";
    case "remotion_render": return "Renderizando frames con Chromium...";
    case "remotion_render_retry": return "Reintentando el render con menos procesos en paralelo...";
    case "tmp_read_output": return "Leyendo MP4 final...";
    default: return "Procesando...";
  }
}

// Asset kind reexportado por conveniencia (algunos consumers lo necesitan)
export type { AssetKind };
