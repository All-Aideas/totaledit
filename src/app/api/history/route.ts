import { NextRequest, NextResponse } from "next/server";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

const HISTORY_PATH = join(process.cwd(), "data", "history.json");

export interface HistoryEntry {
  id: string;
  timestamp: string;
  platform: string;
  objective: string;
  tone: string;
  themeId: string;
  textSnippet: string;
  slidesCount: number;
  caption: string;
  hashtags: string[];
  // Campos para "Usar como plantilla"
  fullText?: string;
  extraPrompt?: string;
  slideCountMin?: number;
  slideCountMax?: number;
  // Filtrado por cliente
  brandKitName?: string;
}

function readHistory(): HistoryEntry[] {
  try {
    if (!existsSync(HISTORY_PATH)) return [];
    return JSON.parse(readFileSync(HISTORY_PATH, "utf-8"));
  } catch {
    return [];
  }
}

function writeHistory(entries: HistoryEntry[]) {
  writeFileSync(HISTORY_PATH, JSON.stringify(entries, null, 2), "utf-8");
}

// GET /api/history → lista todas las entradas
// GET /api/history?id=xxx → devuelve una entrada puntual
export async function GET(req: NextRequest) {
  const id = new URL(req.url).searchParams.get("id");
  const entries = readHistory();
  if (id) {
    const entry = entries.find((e) => e.id === id);
    if (!entry) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    return NextResponse.json(entry);
  }
  return NextResponse.json(entries.slice().reverse()); // más recientes primero
}

// POST /api/history → guarda una nueva entrada
export async function POST(req: NextRequest) {
  const body = await req.json() as Omit<HistoryEntry, "id" | "timestamp">;

  const entry: HistoryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    ...body,
  };

  const entries = readHistory();
  entries.push(entry);
  // Limitar a 200 entradas máximo
  if (entries.length > 200) entries.splice(0, entries.length - 200);
  writeHistory(entries);

  return NextResponse.json(entry, { status: 201 });
}

// DELETE /api/history?id=xxx → borra una entrada
export async function DELETE(req: NextRequest) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  const entries = readHistory();
  const filtered = entries.filter((e) => e.id !== id);
  writeHistory(filtered);

  return NextResponse.json({ ok: true });
}
