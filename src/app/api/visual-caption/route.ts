import { NextRequest, NextResponse } from "next/server";
import { generateWithImages } from "@/lib/gemini";

export async function POST(req: NextRequest) {
  const { slides, platform } = await req.json() as {
    slides: { title: string; body: string; type: string; imageUrl?: string }[];
    platform: string;
  };

  if (!slides?.length) return NextResponse.json({ error: "No slides" }, { status: 400 });

  // Fetch up to 4 slide images and convert to base64
  const images: { base64: string; mimeType: string }[] = [];
  const slidesWithImages = slides.filter((s) => s.imageUrl).slice(0, 4);

  for (const slide of slidesWithImages) {
    try {
      const res = await fetch(slide.imageUrl!);
      if (!res.ok) continue;
      const contentType = res.headers.get("content-type") ?? "image/jpeg";
      const mimeType = contentType.split(";")[0].trim();
      const buffer = await res.arrayBuffer();
      const base64 = Buffer.from(buffer).toString("base64");
      images.push({ base64, mimeType });
    } catch {
      // skip image on error
    }
  }

  const slidesSummary = slides
    .map((s, i) => `Slide ${i + 1} (${s.type}): "${s.title}" — ${s.body}`)
    .join("\n");

  const platformLabel = platform === "instagram" ? "Instagram" : platform === "linkedin" ? "LinkedIn" : "Instagram y LinkedIn";

  const prompt = `Sos un experto en contenido para redes sociales. Analizá estas ${images.length > 0 ? `${images.length} imágenes del carrusel` : "diapositivas"} junto con sus textos y generá un caption optimizado para ${platformLabel}.

Textos de los slides:
${slidesSummary}

El caption debe:
- Empezar con un hook potente que enganche en la primera línea
- Hacer referencia a los elementos visuales que se ven en las imágenes
- Tener máximo 150 palabras
- Incluir 1 CTA al final
- Ser natural y no sonar generado por IA

Devolvé un JSON con exactamente este formato:
{
  "caption": "El caption completo aquí",
  "hook": "Solo la primera línea/frase del caption"
}`;

  try {
    const result = await generateWithImages<{ caption: string; hook: string }>(prompt, images);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: "Error generando caption visual", detail: String(e) }, { status: 500 });
  }
}
