import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const colabUrl = process.env.COLAB_WHISPER_URL;
  if (!colabUrl) {
    return NextResponse.json({ error: "COLAB_WHISPER_URL no configurado en .env.local" }, { status: 500 });
  }

  // Forward the multipart form data (video file) to the Colab endpoint
  const formData = await req.formData();

  let res: Response;
  try {
    res = await fetch(`${colabUrl}/transcribe`, {
      method: "POST",
      body: formData,
    });
  } catch (e) {
    return NextResponse.json({
      error: "No se pudo conectar con Colab. Verificá que el notebook esté corriendo y la URL de ngrok sea correcta.",
      detail: String(e),
    }, { status: 503 });
  }

  if (!res.ok) {
    const text = await res.text();
    return NextResponse.json({ error: `Colab error ${res.status}`, detail: text }, { status: res.status });
  }

  const data = await res.json();
  return NextResponse.json(data);
}
