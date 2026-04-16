import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const { prompt } = await req.json();
  if (!prompt) return NextResponse.json({ error: "prompt requerido" }, { status: 400 });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "GEMINI_API_KEY no configurado" }, { status: 500 });

  // Imagen 3 via Google AI REST API
  const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${key}`;

  const body = {
    instances: [{ prompt: `${prompt}, professional photography, high quality, vibrant colors` }],
    parameters: { sampleCount: 1, aspectRatio: "1:1" },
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
  const b64 = data.predictions?.[0]?.bytesBase64Encoded;
  if (!b64) return NextResponse.json({ error: "Sin imagen en la respuesta" }, { status: 500 });

  return NextResponse.json({ url: `data:image/png;base64,${b64}` });
}
