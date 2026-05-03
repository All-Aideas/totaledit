// Helper para guardar/leer el historial de exports de video.
// Usa data/video-history.json + lockfile (igual que el historial de carruseles).

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import lockfile from "proper-lockfile";

const VIDEO_HISTORY_PATH = join(process.cwd(), "data", "video-history.json");
const DATA_DIR = join(process.cwd(), "data");

export interface VideoHistoryEntry {
  id: string;
  timestamp: string;         // ISO
  title: string;             // de analysis.title
  filename: string;          // nombre del archivo MP4 descargado
  durationSec: number;       // duración del video original
  format: string;            // "9:16" | "16:9" | "both"
  objective: string;         // de form.objective
  thumbnailUrl?: string;     // data URL del thumbnail generado (opcional, puede ser pesado)
}

export function readVideoHistory(): VideoHistoryEntry[] {
  try {
    if (!existsSync(VIDEO_HISTORY_PATH)) return [];
    return JSON.parse(readFileSync(VIDEO_HISTORY_PATH, "utf-8"));
  } catch {
    return [];
  }
}

export async function appendVideoHistory(entry: Omit<VideoHistoryEntry, "id" | "timestamp">): Promise<VideoHistoryEntry> {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(VIDEO_HISTORY_PATH)) writeFileSync(VIDEO_HISTORY_PATH, "[]", "utf-8");

  const newEntry: VideoHistoryEntry = {
    id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };

  let release: (() => Promise<void>) | undefined;
  try {
    release = await lockfile.lock(VIDEO_HISTORY_PATH, { retries: { retries: 5, minTimeout: 50, maxTimeout: 200 } });
    const current: VideoHistoryEntry[] = JSON.parse(readFileSync(VIDEO_HISTORY_PATH, "utf-8"));
    current.push(newEntry);
    // Máximo 100 entradas (los MP4 pueden ser referencias a archivos ya borrados)
    if (current.length > 100) current.splice(0, current.length - 100);
    writeFileSync(VIDEO_HISTORY_PATH, JSON.stringify(current, null, 2), "utf-8");
  } finally {
    if (release) await release();
  }

  return newEntry;
}

export async function deleteVideoHistory(id: string): Promise<void> {
  if (!existsSync(VIDEO_HISTORY_PATH)) return;

  let release: (() => Promise<void>) | undefined;
  try {
    release = await lockfile.lock(VIDEO_HISTORY_PATH, { retries: { retries: 5, minTimeout: 50, maxTimeout: 200 } });
    const current: VideoHistoryEntry[] = JSON.parse(readFileSync(VIDEO_HISTORY_PATH, "utf-8"));
    const updated = current.filter((e) => e.id !== id);
    writeFileSync(VIDEO_HISTORY_PATH, JSON.stringify(updated, null, 2), "utf-8");
  } finally {
    if (release) await release();
  }
}
