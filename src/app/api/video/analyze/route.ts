import { NextRequest, NextResponse } from "next/server";
import { generateJSON } from "@/lib/ia";
import type { TranscriptionResult, VideoAnalysis, VideoForm } from "@/lib/video-types";

export async function POST(req: NextRequest) {
  const { transcription, form }: { transcription: TranscriptionResult; form: VideoForm } = await req.json();

  const objectiveMap = {
    virality: "máxima viralidad — momentos de impacto, frases potentes, ritmo dinámico",
    educational: "educativo — información clara, momentos clave de aprendizaje",
    promotional: "promocional — beneficios All Aideas, CTA, momentos persuasivos",
  };

  const prompt = `Sos editor de video experto en contenido viral para redes sociales argentinas.
Analizá esta transcripción de un video y detectá los mejores momentos para aplicar efectos visuales.

TRANSCRIPCIÓN COMPLETA:
"${transcription.text}"

DURACIÓN: ${transcription.duration} segundos
OBJETIVO: ${objectiveMap[form.objective]}

Devolvé ÚNICAMENTE un JSON válido:
{
  "title": "título corto e impactante para el video (máx 8 palabras)",
  "caption": "caption completo para Instagram/LinkedIn (80-120 palabras)",
  "hashtags": ["#tag1", "#tag2", "#tag3", "#tag4", "#tag5"],
  "effects": [
    {
      "type": "zoom",
      "startSec": 2.5,
      "endSec": 4.0,
      "label": "momento de dato impactante"
    },
    {
      "type": "bw",
      "startSec": 8.0,
      "endSec": 10.5,
      "label": "frase poderosa"
    },
    {
      "type": "highlight",
      "startSec": 12.3,
      "endSec": 12.3,
      "label": "palabra clave"
    }
  ],
  "splitScreenAt": [5.2, 15.8]
}

Reglas para los efectos:
- "zoom": usalo en datos/estadísticas sorprendentes (1-3 momentos)
- "bw": usalo en frases filosóficas o de reflexión profunda (0-2 momentos)
- "highlight": flash naranja en palabras CLAVE muy impactantes (2-5 momentos)
- "splitscreen": timestamps donde la narrativa sugiere mostrar otro ángulo (0-2 momentos)
- Los tiempos deben estar dentro de 0 y ${transcription.duration}
- Priorizar momentos de mayor impacto emocional o informativo`;

  try {
    const analysis = await generateJSON<VideoAnalysis>(prompt, { rapido: true });
    return NextResponse.json(analysis);
  } catch (e) {
    return NextResponse.json({ error: "Error analizando con Gemini", detail: String(e) }, { status: 500 });
  }
}
