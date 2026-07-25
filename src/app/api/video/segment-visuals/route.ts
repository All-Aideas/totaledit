import { NextRequest, NextResponse } from "next/server";
import { generateImage, generateJSON } from "@/lib/gemini";
import type {
  ExtraAssetMeta,
  TopStrategy,
  TopVisual,
  TopVisualKind,
  TranscriptionResult,
} from "@/lib/video-types";

export const runtime = "nodejs";
export const maxDuration = 300;

// Genera los visuales del panel superior (split layout) a partir de la
// transcripción: parte el audio en segmentos de ~6s y le asigna a cada uno un
// contenido distinto (asset propio / foto Unsplash / imagen IA / tipografía).
//
// Sin esta ruta el front recibía 404 y `analysis.topVisuals` quedaba vacío →
// TopPanel caía siempre al fallback `KineticTypography(analysis.title)`, o sea
// SIEMPRE lo mismo durante todo el video.

const MAX_SEGMENTS = 12;        // techo de segmentos (latencia + costo)
const TARGET_SEC = 6;           // duración objetivo de cada segmento
const MAX_WORDS = 16;           // corte duro por cantidad de palabras
const MAX_AI_IMAGES = 5;        // techo de llamadas a gemini-image por request

interface Segment {
  atSec: number;
  durationSec: number;
  text: string;
}

interface SegmentIdea {
  query: string;        // 1-3 palabras en inglés para Unsplash
  imagePrompt: string;  // descripción en inglés para la imagen IA
  caption: string;      // frase corta en español para el modo kinetic
}

// ─── 1. Segmentación de la transcripción ────────────────────────────────────
// Usa los timestamps palabra-por-palabra de Whisper. Corta cuando se llega al
// target de segundos, al máximo de palabras, o en puntuación fuerte.
function buildSegments(t: TranscriptionResult): Segment[] {
  const words = t.words ?? [];
  const duration = t.duration || (words.at(-1)?.end ?? 0);

  // Sin timestamps (transcripción degradada) → partimos el texto en bloques
  // iguales para no dejar el panel vacío.
  if (words.length === 0) {
    const chunks = Math.max(1, Math.min(MAX_SEGMENTS, Math.round(duration / TARGET_SEC) || 1));
    const per = duration / chunks;
    const textWords = (t.text ?? "").split(/\s+/).filter(Boolean);
    const wordsPer = Math.ceil(textWords.length / chunks) || 1;
    return Array.from({ length: chunks }, (_, i) => ({
      atSec: +(i * per).toFixed(2),
      durationSec: +per.toFixed(2),
      text: textWords.slice(i * wordsPer, (i + 1) * wordsPer).join(" "),
    }));
  }

  const raw: Segment[] = [];
  let start = words[0].start;
  let buffer: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    buffer.push(w.word);
    const elapsed = w.end - start;
    const isLast = i === words.length - 1;
    const strongPunct = /[.!?]$/.test(w.word.trim());
    const longEnough = elapsed >= TARGET_SEC * 0.7;

    if (isLast || buffer.length >= MAX_WORDS || elapsed >= TARGET_SEC || (strongPunct && longEnough)) {
      raw.push({
        atSec: +start.toFixed(2),
        durationSec: +Math.max(1.5, w.end - start).toFixed(2),
        text: buffer.join(" ").trim(),
      });
      buffer = [];
      start = words[i + 1]?.start ?? w.end;
    }
  }

  // Si quedaron más de MAX_SEGMENTS, fusionamos de a pares hasta entrar.
  let segments = raw.filter((s) => s.text.length > 0);
  while (segments.length > MAX_SEGMENTS) {
    const merged: Segment[] = [];
    for (let i = 0; i < segments.length; i += 2) {
      const a = segments[i];
      const b = segments[i + 1];
      merged.push(
        b
          ? { atSec: a.atSec, durationSec: +(b.atSec + b.durationSec - a.atSec).toFixed(2), text: `${a.text} ${b.text}` }
          : a
      );
    }
    segments = merged;
  }

  return segments;
}

// ─── 2. Ideas por segmento (Gemini) ─────────────────────────────────────────
// Una sola llamada para todos los segmentos: más barato y más coherente que
// pedir una idea por segmento por separado.
async function buildIdeas(segments: Segment[], fullText: string): Promise<SegmentIdea[]> {
  const list = segments
    .map((s, i) => `${i}. [${s.atSec}s–${(s.atSec + s.durationSec).toFixed(1)}s] "${s.text}"`)
    .join("\n");

  const prompt = `Sos director de arte de contenido para redes sociales.
Un video fue transcripto y partido en ${segments.length} segmentos. Para CADA segmento tenés que proponer
qué se ve en el panel superior de la pantalla mientras esa frase se escucha.

TEMA GENERAL DEL VIDEO:
"${fullText.slice(0, 1500)}"

SEGMENTOS:
${list}

Devolvé ÚNICAMENTE un JSON con esta forma exacta:
{
  "ideas": [
    {
      "query": "keyword en INGLÉS para buscar una foto de stock, 1 a 3 palabras, concreto y visual",
      "imagePrompt": "descripción en INGLÉS de una escena fotográfica concreta para ESE segmento (sujeto, acción, entorno, luz). 15-25 palabras.",
      "caption": "frase corta en español, 3 a 6 palabras, que resuma ESE segmento"
    }
  ]
}

REGLAS IMPORTANTES:
- Devolvé exactamente ${segments.length} ideas, en el mismo orden que los segmentos.
- Cada idea tiene que ser DISTINTA de las demás: distinto sujeto y distinta escena. Nunca repitas el mismo "query" ni la misma "imagePrompt".
- "imagePrompt" describe una escena real y específica del contenido de ese segmento, NO un fondo abstracto ni un degradado.
- Nada de texto, letras, logos ni marcas de agua dentro de la imagen.
- "caption" en español rioplatense, sin emojis.`;

  const res = await generateJSON<{ ideas: SegmentIdea[] }>(prompt);
  const ideas = res?.ideas ?? [];

  // Relleno defensivo: si Gemini devolvió de menos, completamos con el texto
  // del segmento para no romper el round-robin.
  return segments.map((s, i) => {
    const idea = ideas[i];
    const fallbackWords = s.text.split(/\s+/).slice(0, 5).join(" ");
    return {
      query: idea?.query?.trim() || fallbackWords,
      imagePrompt: idea?.imagePrompt?.trim() || `photograph illustrating: ${s.text.slice(0, 120)}`,
      caption: idea?.caption?.trim() || fallbackWords,
    };
  });
}

// ─── 3. Resolución de imágenes ──────────────────────────────────────────────

async function fetchUnsplash(query: string): Promise<{ imageUrl: string; credit: string } | null> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return null;
  try {
    const url = `https://api.unsplash.com/photos/random?query=${encodeURIComponent(query)}&orientation=squarish&content_filter=high`;
    const res = await fetch(url, { headers: { Authorization: `Client-ID ${key}` } });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.urls?.regular) return null;
    return { imageUrl: data.urls.regular, credit: `${data.user?.name ?? "Unsplash"} on Unsplash` };
  } catch {
    return null;
  }
}

// `index` rota el estilo fotográfico para que dos segmentos seguidos no salgan
// visualmente idénticos.
async function generateAiImage(imagePrompt: string, index: number): Promise<string | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    return await generateImage(imagePrompt, index);
  } catch {
    // Sin quota o modelo caído → el caller degrada a Unsplash y después a texto.
    return null;
  }
}

// ─── Handler ────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  let body: {
    transcription: TranscriptionResult;
    extraAssets?: ExtraAssetMeta[];
    strategies?: TopStrategy[];
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 });
  }

  const { transcription, extraAssets = [], strategies } = body;
  if (!transcription?.text?.trim()) {
    return NextResponse.json({ error: "Falta transcription" }, { status: 400 });
  }

  const segments = buildSegments(transcription);
  if (segments.length === 0) {
    return NextResponse.json({ topVisuals: [] });
  }

  // Estrategias activas. "asset" sólo si el usuario subió algo; "unsplash" sólo
  // con key; "imagen" sólo con key. Si no queda ninguna → todo kinetic.
  const requested: TopStrategy[] = strategies?.length
    ? strategies
    : ["asset", "unsplash", "imagen", "kinetic"];
  const active = requested.filter((s) => {
    if (s === "asset") return extraAssets.length > 0;
    if (s === "unsplash") return Boolean(process.env.UNSPLASH_ACCESS_KEY);
    if (s === "imagen") return Boolean(process.env.GEMINI_API_KEY);
    return true;
  });
  const pool: TopStrategy[] = active.length > 0 ? active : ["kinetic"];

  let ideas: SegmentIdea[];
  try {
    ideas = await buildIdeas(segments, transcription.text);
  } catch (e) {
    return NextResponse.json(
      { error: "Error generando ideas de visuales con Gemini", detail: String(e) },
      { status: 500 }
    );
  }

  // Round-robin de estrategias sobre los segmentos.
  let aiUsed = 0;
  let assetCursor = 0;

  const topVisuals = await Promise.all(
    segments.map(async (seg, i): Promise<TopVisual> => {
      const idea = ideas[i];
      let kind: TopVisualKind = pool[i % pool.length] as TopVisualKind;

      // Techo de imágenes IA — el resto de los slots "imagen" caen a Unsplash.
      if (kind === "imagen" && aiUsed >= MAX_AI_IMAGES) {
        kind = pool.includes("unsplash") ? "unsplash" : "kinetic";
      }

      const base: TopVisual = {
        atSec: seg.atSec,
        durationSec: seg.durationSec,
        kind: "kinetic",
        text: idea.caption || seg.text,
      };

      if (kind === "asset") {
        const asset = extraAssets[assetCursor % extraAssets.length];
        assetCursor++;
        return {
          ...base,
          kind: "asset",
          assetId: asset.id,
          durationSec: asset.preferredDurationSec ?? seg.durationSec,
        };
      }

      if (kind === "unsplash") {
        const photo = await fetchUnsplash(idea.query);
        if (photo) {
          return { ...base, kind: "unsplash", imageUrl: photo.imageUrl, query: idea.query, credit: photo.credit };
        }
        return base; // sin foto → kinetic
      }

      if (kind === "imagen") {
        const slot = aiUsed++;
        const imageUrl = await generateAiImage(idea.imagePrompt, slot);
        if (imageUrl) {
          return { ...base, kind: "imagen", imageUrl, query: idea.imagePrompt };
        }
        // Si falló la IA, intentamos Unsplash antes de caer a texto.
        const photo = await fetchUnsplash(idea.query);
        if (photo) {
          return { ...base, kind: "unsplash", imageUrl: photo.imageUrl, query: idea.query, credit: photo.credit };
        }
        return base;
      }

      return base;
    })
  );

  return NextResponse.json({ topVisuals });
}
