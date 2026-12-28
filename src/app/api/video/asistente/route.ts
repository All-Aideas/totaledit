import { NextRequest, NextResponse } from "next/server";
import { generateJSON } from "@/lib/ia";
import { promptBot, validarOps, type PedidoBot } from "@/lib/asistente";

export const runtime = "nodejs";
export const maxDuration = 120;

// Orden en castellano → operaciones validadas. Acá no se cambia nada: aplica el front.
export async function POST(req: NextRequest) {
  let paso = "leer_pedido";
  try {
    const p = (await req.json()) as PedidoBot;
    if (!p?.orden?.trim() || !Array.isArray(p.segmentos)) return NextResponse.json({ error: "Falta la orden o los segmentos", paso, funcion: "asistente/POST" }, { status: 400 });
    paso = "generateJSON";
    const r = await generateJSON<{ respuesta?: string; operaciones?: unknown }>(promptBot({ ...p, orden: p.orden.slice(0, 1500), historial: (p.historial ?? []).slice(-4) }), { effort: "low", rapido: true });
    paso = "validarOps";
    const { ops, rechazos } = validarOps(r.operaciones ?? [], p.segmentos.length);
    return NextResponse.json({ respuesta: typeof r.respuesta === "string" ? r.respuesta.slice(0, 400) : "", ops, rechazos });
  } catch (e) {
    return NextResponse.json({
      error: "La IA no pudo responder", detail: String(e).slice(0, 300), paso, funcion: "asistente/POST",
      hint: "Revisá GEMINI_API_KEY (o ANTHROPIC_API_KEY) en .env.local. Sin IA el bot igual entiende órdenes simples, como “poné un video de camiones en el segmento 3”.",
    }, { status: 500 });
  }
}
