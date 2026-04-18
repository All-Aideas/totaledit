import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import type { SavedBrandKit } from "@/lib/types";

const FILE = path.join(process.cwd(), "data", "brandkits.json");

async function readKits(): Promise<SavedBrandKit[]> {
  try {
    const raw = await fs.readFile(FILE, "utf-8");
    return JSON.parse(raw) as SavedBrandKit[];
  } catch {
    return [];
  }
}

async function writeKits(kits: SavedBrandKit[]): Promise<void> {
  await fs.writeFile(FILE, JSON.stringify(kits, null, 2), "utf-8");
}

// GET — lista todos
export async function GET() {
  const kits = await readKits();
  return NextResponse.json(kits);
}

// POST — crear nuevo
export async function POST(req: NextRequest) {
  const body = await req.json() as Omit<SavedBrandKit, "id" | "createdAt">;
  if (!body.name || !body.primary || !body.secondary) {
    return NextResponse.json({ error: "name, primary y secondary son requeridos" }, { status: 400 });
  }
  const kits = await readKits();
  const newKit: SavedBrandKit = {
    ...body,
    id: Date.now().toString(),
    createdAt: new Date().toISOString(),
  };
  kits.push(newKit);
  await writeKits(kits);
  return NextResponse.json(newKit, { status: 201 });
}

// DELETE — eliminar por id (no puede eliminar builtin)
export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requerido" }, { status: 400 });

  const kits = await readKits();
  const target = kits.find((k) => k.id === id);
  if (!target) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (target.builtin) return NextResponse.json({ error: "No se puede eliminar un kit builtin" }, { status: 403 });

  const updated = kits.filter((k) => k.id !== id);
  await writeKits(updated);
  return NextResponse.json({ ok: true });
}
