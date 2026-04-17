import { NextRequest, NextResponse } from "next/server";
import { generateJSON } from "@/lib/gemini";

export async function POST(req: NextRequest) {
  const body = await req.json();

  if (body.mode === "design") {
    // Review all slides holistically
    const { slides } = body as { slides: { type: string; title: string; body: string }[] };
    if (!slides?.length) return NextResponse.json({ error: "No slides" }, { status: 400 });

    const prompt = `Sos un experto en diseño de contenido para redes sociales. Analizá estos ${slides.length} slides de un carrusel y devolve una lista de sugerencias de mejora concretas y accionables.

Slides:
${slides.map((s, i) => `Slide ${i + 1} (${s.type}): TÍTULO: "${s.title}" | CUERPO: "${s.body}"`).join("\n")}

Devolvé un JSON con exactamente este formato:
{
  "feedback": [
    "Sugerencia 1 concreta",
    "Sugerencia 2 concreta",
    "Sugerencia 3 concreta"
  ]
}

Máximo 5 sugerencias. Cada sugerencia debe mencionar el slide específico (ej: "Slide 2: ...") y decir exactamente qué mejorar. Sé directo y accionable.`;

    const result = await generateJSON<{ feedback: string[] }>(prompt);
    return NextResponse.json(result);
  }

  if (body.mode === "copy") {
    // Review one slide's copy
    const { slide } = body as { slide: { type: string; title: string; body: string } };
    if (!slide) return NextResponse.json({ error: "No slide" }, { status: 400 });

    const prompt = `Sos un experto en copywriting para redes sociales. Analizá este slide y sugerí una versión mejorada.

Slide tipo: ${slide.type}
Título actual: "${slide.title}"
Cuerpo actual: "${slide.body}"

Reglas por tipo:
- hook: debe enganchar en las primeras 2 palabras, crear urgencia o curiosidad
- content: información clara, fácil de escanear, máx 3 líneas
- stat: la estadística debe estar en el título, el dato debe sorprender
- quote: debe sonar memorable, máximo 15 palabras en el cuerpo
- cta: acción clara, una sola cosa pedida, verbo en imperativo

Devolvé un JSON con exactamente este formato:
{
  "suggestion": "Explicación breve de qué mejorar y por qué (1-2 líneas)",
  "title": "Título mejorado",
  "body": "Cuerpo mejorado"
}`;

    const result = await generateJSON<{ suggestion: string; title: string; body: string }>(prompt);
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "mode inválido" }, { status: 400 });
}
