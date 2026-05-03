import { NextRequest, NextResponse } from "next/server";
import { generateJSON } from "@/lib/gemini";

export async function POST(req: NextRequest) {
  const { transcriptionText, title, objective, platform, frameUrl } = await req.json() as {
    transcriptionText: string;
    title?: string;
    objective?: string;
    platform?: string;
    frameUrl?: string; // base64 data URL capturado del video
  };

  if (!transcriptionText?.trim()) {
    return NextResponse.json({ error: "Falta transcriptionText" }, { status: 400 });
  }

  const platformLabel = platform === "linkedin" ? "LinkedIn" : "Instagram Reels / TikTok";
  const objectiveLabel = objective === "educational" ? "educativo" : objective === "promotional" ? "promocional" : "viral";

  const prompt = `Sos un experto en thumbnails para video de redes sociales (${platformLabel}, contenido ${objectiveLabel}).

Analizá esta transcripción de video y generá las especificaciones para el thumbnail ideal.

${title ? `TÍTULO DEL VIDEO: "${title}"\n` : ""}TRANSCRIPCIÓN:
"${transcriptionText.slice(0, 2000)}"

Devolvé un JSON con exactamente este formato:
{
  "headline": "Texto principal del thumbnail (máx 6 palabras, impactante, en mayúsculas o primera letra mayúscula)",
  "subheadline": "Texto secundario opcional (máx 8 palabras)",
  "imagePrompt": "Descripción detallada en inglés para generar la imagen de fondo ideal (escena, colores, composición, estilo fotográfico)",
  "colorScheme": "Descripción de la paleta de colores recomendada para el texto superpuesto",
  "keyMoment": "El momento más impactante del video para usar como frase o gancho en el thumbnail (frase del video o paráfrasis)",
  "style": "realistic" | "illustrated" | "gradient" | "minimal"
}

Sé concreto y específico. El headline debe generar curiosidad o urgencia. La imagePrompt debe describir una escena visualmente atractiva, bien iluminada, con espacio para texto superpuesto.`;

  try {
    const result = await generateJSON<{
      headline: string;
      subheadline: string;
      imagePrompt: string;
      colorScheme: string;
      keyMoment: string;
      style: string;
    }>(prompt);

    // Si el usuario capturó un frame del video, lo usamos directamente como imagen de fondo.
    // Si no, generamos una imagen con gemini-2.5-flash-image.
    let imageUrl: string | null = frameUrl ?? null;

    if (!imageUrl) {
      try {
        const key = process.env.GEMINI_API_KEY;
        if (!key) throw new Error("GEMINI_API_KEY no configurado");

        const imgPrompt = `YouTube/Instagram thumbnail background, ${result.imagePrompt}, professional quality, 16:9 ratio, leave space for text overlay, high contrast, cinematic. All Aideas brand palette: primary orange #FFA800, secondary #FF6F00, slate blue-gray #425066. No text, no watermark.`;

        const imgRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${key}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: imgPrompt }] }],
              generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
            }),
          }
        );

        if (imgRes.ok) {
          const imgData = await imgRes.json();
          const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] =
            imgData.candidates?.[0]?.content?.parts ?? [];
          const imagePart = parts.find((p) => p.inlineData?.data);
          if (imagePart?.inlineData) {
            const { mimeType, data } = imagePart.inlineData;
            imageUrl = `data:${mimeType};base64,${data}`;
          }
        }
      } catch { /* imagen opcional */ }
    }

    return NextResponse.json({ ...result, imageUrl });
  } catch (e) {
    return NextResponse.json({ error: "Error generando thumbnail", detail: String(e) }, { status: 500 });
  }
}
