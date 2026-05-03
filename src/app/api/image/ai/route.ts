import { NextRequest, NextResponse } from "next/server";

// Genera imágenes con gemini-2.5-flash-image via Google AI REST API.
// (imagen-3.0-generate-002 requiere acceso especial no disponible con la API key estándar.)

export async function POST(req: NextRequest) {
  const { prompt } = await req.json();
  if (!prompt) return NextResponse.json({ error: "prompt requerido" }, { status: 400 });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "GEMINI_API_KEY no configurado" }, { status: 500 });

  const finalPrompt = `${prompt}, professional photography, high quality, no text, no watermark`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${key}`;

  const body = {
    contents: [{ parts: [{ text: finalPrompt }] }],
    generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    return NextResponse.json({ error: `Imagen error ${res.status}`, detail: err }, { status: res.status });
  }

  const data = await res.json();

  // La respuesta puede tener texto + imagen como partes separadas. Buscamos la parte con inlineData.
  const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] =
    data.candidates?.[0]?.content?.parts ?? [];
  const imagePart = parts.find((p) => p.inlineData?.data);

  if (!imagePart?.inlineData) {
    return NextResponse.json({ error: "Sin imagen en la respuesta", detail: JSON.stringify(data).slice(0, 500) }, { status: 500 });
  }

  const { mimeType, data: b64 } = imagePart.inlineData;
  return NextResponse.json({ url: `data:${mimeType};base64,${b64}` });
}
