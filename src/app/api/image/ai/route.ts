import { NextRequest, NextResponse } from "next/server";
import { generateImage } from "@/lib/gemini";

// Genera imágenes con la chain de modelos de imagen de Gemini.
// La rotación de estilo y el fallback entre modelos viven en src/lib/gemini.ts.

export async function POST(req: NextRequest) {
  const { prompt } = await req.json();
  if (!prompt) return NextResponse.json({ error: "prompt requerido" }, { status: 400 });

  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ error: "GEMINI_API_KEY no configurado" }, { status: 500 });
  }

  try {
    const url = await generateImage(prompt);
    if (!url) {
      return NextResponse.json({ error: "El modelo no devolvió ninguna imagen" }, { status: 500 });
    }
    return NextResponse.json({ url });
  } catch (e) {
    const detail = String(e);
    // 429 en imágenes casi siempre es free tier: la generación de imágenes no
    // entra en el plan gratuito de Google AI Studio.
    const isQuota = detail.includes("429") || /quota/i.test(detail);
    return NextResponse.json(
      {
        error: isQuota ? "Sin quota para generar imágenes" : "Error generando la imagen",
        detail,
        hint: isQuota
          ? "La generación de imágenes de Gemini no entra en el free tier. Habilitá facturación en el proyecto de Google Cloud de tu API key."
          : undefined,
      },
      { status: isQuota ? 429 : 500 }
    );
  }
}
