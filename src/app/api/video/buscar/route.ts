import { NextRequest, NextResponse } from "next/server";
import { buscarTodo, FUENTES, type FuenteBusqueda } from "@/lib/busqueda";

export const runtime = "nodejs";

// Buscador del editor: devuelve varias opciones para que el usuario (o el bot) elija.
export async function POST(req: NextRequest) {
  let paso = "leer_pedido";
  try {
    const { consulta, fuente } = (await req.json()) as { consulta?: string; fuente?: FuenteBusqueda };
    if (!consulta?.trim()) return NextResponse.json({ error: "Falta qué buscar", paso, funcion: "buscar/POST" }, { status: 400 });
    if (!fuente || !FUENTES.includes(fuente)) return NextResponse.json({ error: "Fuente desconocida", paso, funcion: "buscar/POST", hint: `Usá una de: ${FUENTES.join(", ")}` }, { status: 400 });
    paso = "buscarTodo";
    return NextResponse.json(await buscarTodo(consulta, fuente));
  } catch (e) {
    return NextResponse.json({ error: "Falló la búsqueda", detail: String(e), paso, funcion: "buscar/POST", hint: "Probá de nuevo o cambiá las palabras." }, { status: 500 });
  }
}
