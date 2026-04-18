import { NextRequest, NextResponse } from "next/server";
import { generateJSON } from "@/lib/gemini";

export async function POST(req: NextRequest) {
  const { text, platform, objective, tone } = await req.json() as {
    text: string;
    platform: string;
    objective: string;
    tone: string;
  };

  if (!text?.trim()) return NextResponse.json({ error: "No hay texto" }, { status: 400 });

  const platformLabel = platform === "instagram" ? "Instagram" : platform === "linkedin" ? "LinkedIn" : "Instagram y LinkedIn";

  const prompt = `Sos un experto en estrategia de contenido para redes sociales con conocimiento profundo de tendencias en ${platformLabel}.

Analizá este texto y el contexto de publicación, y devolve recomendaciones concretas para maximizar el impacto.

TEXTO A ANALIZAR:
"${text.slice(0, 1500)}"

CONTEXTO:
- Plataforma: ${platformLabel}
- Objetivo: ${objective}
- Tono: ${tone}

Analizá:
1. Si el ángulo del contenido está saturado o es diferenciador
2. Si el formato elegido (carrusel) es el más efectivo para este tema y plataforma
3. Qué tipo de hook funciona mejor para este tema en ${platformLabel}
4. Qué ajustes al ángulo o enfoque maximizarían el engagement

Devolvé un JSON con exactamente este formato:
{
  "score": 75,
  "verdict": "Frase de 1 línea resumiendo el potencial del contenido",
  "suggestions": [
    "Sugerencia concreta 1 con ejemplo específico",
    "Sugerencia concreta 2 con ejemplo específico",
    "Sugerencia concreta 3 con ejemplo específico"
  ],
  "recommended_hook": "Ejemplo de hook recomendado para el slide 1 (máx 10 palabras)",
  "recommended_angle": "Ángulo o enfoque alternativo más diferenciador (1-2 líneas)"
}

score va de 0 a 100 (potencial de engagement). Sé específico y accionable, no genérico.`;

  try {
    const result = await generateJSON<{
      score: number;
      verdict: string;
      suggestions: string[];
      recommended_hook: string;
      recommended_angle: string;
    }>(prompt);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: "Error analizando tendencias", detail: String(e) }, { status: 500 });
  }
}
