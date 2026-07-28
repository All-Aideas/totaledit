import { NextRequest, NextResponse } from "next/server";
import { generateImage, generateJSON } from "@/lib/gemini";
import type {
  ExtraAssetMeta,
  SegmentDiagnostic,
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
  tema?: string;         // concepto/persona/cosa concreta del segmento, si la hay
  esEspecifico?: boolean; // true si el segmento habla de algo puntual y nombrable
  query: string;         // 1-3 palabras en inglés para Unsplash / Pexels
  imagePrompt: string;   // descripción en inglés para la imagen IA
  caption: string;       // frase corta en español para el modo kinetic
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
      "tema": "el concepto, persona, lugar o cosa CONCRETA de la que habla ese segmento. Si nombra algo específico (una persona, un modelo científico, una empresa, un lugar), poné ESO textual. Si es genérico, poné null.",
      "esEspecifico": true o false,
      "query": "keyword en INGLÉS para buscar una foto de stock, 1 a 3 palabras, concreto y visual",
      "imagePrompt": "descripción en INGLÉS de una escena o ilustración concreta para ESE segmento. Si hay un tema específico, describilo A ÉL con precisión (ej. un diagrama de osciladores acoplados sincronizándose, no 'gente en una oficina'). 15-25 palabras.",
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
      tema: idea?.tema?.trim() || undefined,
      esEspecifico: idea?.esEspecifico === true,
      query: idea?.query?.trim() || fallbackWords,
      imagePrompt: idea?.imagePrompt?.trim() || `photograph illustrating: ${s.text.slice(0, 120)}`,
      caption: idea?.caption?.trim() || fallbackWords,
    };
  });
}

// ─── 3. Resolución de imágenes ──────────────────────────────────────────────

// Cada fetcher devuelve el resultado o un motivo legible del fallo. Nunca
// devuelve null pelado: sin el motivo, el usuario ve el segmento degradado a
// texto y no tiene forma de saber si fue la key, la quota o que no hubo match.
type Intento<T> = { ok: true; valor: T } | { ok: false; motivo: string };

async function fetchUnsplash(query: string): Promise<Intento<{ imageUrl: string; credit: string }>> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return { ok: false, motivo: "falta UNSPLASH_ACCESS_KEY en .env.local" };
  try {
    const url = `https://api.unsplash.com/photos/random?query=${encodeURIComponent(query)}&orientation=squarish&content_filter=high`;
    const res = await fetch(url, { headers: { Authorization: `Client-ID ${key}` } });
    if (res.status === 401) return { ok: false, motivo: "Unsplash 401 — ¿pegaste la Secret key en vez de la Access key?" };
    if (res.status === 403) return { ok: false, motivo: "Unsplash 403 — se acabó la quota (50/hora en modo Demo)" };
    if (!res.ok) return { ok: false, motivo: `Unsplash HTTP ${res.status}` };
    const data = await res.json();
    if (!data?.urls?.regular) return { ok: false, motivo: `Unsplash no encontró fotos para "${query}"` };
    return { ok: true, valor: { imageUrl: data.urls.regular, credit: `${data.user?.name ?? "Unsplash"} on Unsplash` } };
  } catch (e) {
    return { ok: false, motivo: `Unsplash error de red: ${String(e).slice(0, 80)}` };
  }
}

// ─── Pexels: clips de video de stock ────────────────────────────────────────
// Alternativa gratuita a generar video con IA. La API es free (200 req/hora,
// 20.000/mes, uso comercial) y sólo pide atribución visible.
// El clip NO se descarga acá: se guarda la URL y Remotion la baja en el render.

async function fetchPexelsVideo(query: string, durationSec: number): Promise<Intento<{ videoUrl: string; credit: string }>> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return { ok: false, motivo: "falta PEXELS_API_KEY en .env.local (es gratis, sin tarjeta)" };
  try {
    const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=10`;
    const res = await fetch(url, { headers: { Authorization: key } });
    if (res.status === 401) return { ok: false, motivo: "Pexels 401 — API key inválida" };
    if (res.status === 429) return { ok: false, motivo: "Pexels 429 — se acabó la quota (200/hora)" };
    if (!res.ok) return { ok: false, motivo: `Pexels HTTP ${res.status}` };

    const data = await res.json();
    const videos: Array<{
      duration: number;
      user?: { name?: string };
      video_files?: Array<{ link: string; width: number; height: number; file_type: string }>;
    }> = data.videos ?? [];

    if (videos.length === 0) return { ok: false, motivo: `Pexels no tiene clips para "${query}"` };

    // Preferimos clips que cubran el segmento completo, para no cortar a negro.
    // Y entre esos, los más CORTOS: Remotion baja el archivo entero durante el
    // render, así que agarrar un clip de 60s para usar 6s significa descargar
    // ~100 MB al pedo. Nos quedamos con los 4 más cortos que sirvan y elegimos
    // al azar entre ellos, para no repetir siempre el mismo.
    const sirven = videos.filter((v) => v.duration >= durationSec);
    const pool = (sirven.length > 0 ? sirven : videos)
      .slice()
      .sort((a, b) => a.duration - b.duration)
      .slice(0, 4);
    const elegido = pool[Math.floor(Math.random() * pool.length)];

    // De las variantes del clip, la de menor resolución que siga siendo >= 720p
    // de ancho: alcanza para media pantalla y baja mucho el tiempo de descarga
    // durante el render.
    const files = (elegido.video_files ?? []).filter((f) => f.file_type === "video/mp4");
    if (files.length === 0) return { ok: false, motivo: "el clip de Pexels no tiene variante mp4" };
    const ordenados = [...files].sort((a, b) => a.width - b.width);
    const file = ordenados.find((f) => f.width >= 720) ?? ordenados[ordenados.length - 1];

    return {
      ok: true,
      valor: { videoUrl: file.link, credit: `${elegido.user?.name ?? "Pexels"} on Pexels` },
    };
  } catch (e) {
    return { ok: false, motivo: `Pexels error de red: ${String(e).slice(0, 80)}` };
  }
}

// `index` rota el estilo fotográfico para que dos segmentos seguidos no salgan
// visualmente idénticos.
async function generateAiImage(imagePrompt: string, index: number): Promise<Intento<string>> {
  if (!process.env.GEMINI_API_KEY) return { ok: false, motivo: "falta GEMINI_API_KEY en .env.local" };
  try {
    const url = await generateImage(imagePrompt, index);
    if (!url) return { ok: false, motivo: "el modelo respondió sin imagen" };
    return { ok: true, valor: url };
  } catch (e) {
    const detalle = String(e);
    if (detalle.includes("429") || /quota/i.test(detalle)) {
      return { ok: false, motivo: "sin quota de imágenes IA — habilitá facturación en Google Cloud" };
    }
    return { ok: false, motivo: `Gemini imagen: ${detalle.slice(0, 90)}` };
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

  // Estrategias activas. Una estrategia sin su requisito (key, assets) se
  // descarta ACÁ y se reporta, en vez de fallar segmento por segmento.
  const requested: TopStrategy[] = strategies?.length
    ? strategies
    : ["asset", "unsplash", "imagen", "stock", "kinetic"];

  const descartadas: string[] = [];
  const active = requested.filter((s) => {
    if (s === "asset" && extraAssets.length === 0) {
      descartadas.push("📎 Material extra: no subiste ningún archivo");
      return false;
    }
    if (s === "unsplash" && !process.env.UNSPLASH_ACCESS_KEY) {
      descartadas.push("🌄 Unsplash: falta UNSPLASH_ACCESS_KEY en .env.local");
      return false;
    }
    if (s === "imagen" && !process.env.GEMINI_API_KEY) {
      descartadas.push("🤖 Imagen IA: falta GEMINI_API_KEY en .env.local");
      return false;
    }
    if (s === "stock" && !process.env.PEXELS_API_KEY) {
      descartadas.push("🎬 Videos de stock: falta PEXELS_API_KEY en .env.local (es gratis, sacala en pexels.com/api)");
      return false;
    }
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

  const diagnostics: SegmentDiagnostic[] = [];

  const topVisuals = await Promise.all(
    segments.map(async (seg, i): Promise<TopVisual> => {
      const idea = ideas[i];
      let intentado: TopVisualKind = pool[i % pool.length] as TopVisualKind;
      const motivos: string[] = [];

      // Ruteo por contenido, no sólo round-robin.
      //
      // Si el segmento habla de algo PUNTUAL y nombrable — el modelo de
      // Kuramoto, una persona, una empresa — los bancos de stock no lo tienen:
      // buscar "Kuramoto" en Pexels devuelve cualquier cosa o nada. La imagen
      // generada sí puede ilustrarlo, porque parte de una descripción.
      // Por eso esos segmentos se desvían a "imagen" cuando está disponible.
      if (idea.esEspecifico && idea.tema && (intentado === "stock" || intentado === "unsplash")) {
        if (pool.includes("imagen") && aiUsed < MAX_AI_IMAGES) {
          motivos.push(`“${idea.tema}” es muy específico para un banco de stock → se ilustra con IA`);
          intentado = "imagen";
        }
      }

      let kind: TopVisualKind = intentado;

      // Techo de imágenes IA — el resto de los slots "imagen" caen a Unsplash.
      if (kind === "imagen" && aiUsed >= MAX_AI_IMAGES) {
        motivos.push(`tope de ${MAX_AI_IMAGES} imágenes IA por video`);
        kind = pool.includes("unsplash") ? "unsplash" : "kinetic";
      }

      const base: TopVisual = {
        atSec: seg.atSec,
        durationSec: seg.durationSec,
        kind: "kinetic",
        text: idea.caption || seg.text,
      };

      /** Registra cómo terminó el segmento y devuelve el visual. */
      const cerrar = (visual: TopVisual): TopVisual => {
        diagnostics.push({
          index: i,
          atSec: seg.atSec,
          intentado,
          resultado: visual.kind,
          ok: visual.kind === intentado,
          motivo: motivos.length > 0 ? motivos.join(" · ") : undefined,
        });
        return visual;
      };

      if (kind === "asset") {
        const asset = extraAssets[assetCursor % extraAssets.length];
        assetCursor++;
        return cerrar({
          ...base,
          kind: "asset",
          assetId: asset.id,
          durationSec: asset.preferredDurationSec ?? seg.durationSec,
        });
      }

      if (kind === "stock") {
        const clip = await fetchPexelsVideo(idea.query, seg.durationSec);
        if (clip.ok) {
          return cerrar({ ...base, kind: "stock", videoUrl: clip.valor.videoUrl, query: idea.query, credit: clip.valor.credit, clipOffsetSec: 0 });
        }
        motivos.push(clip.motivo);
        // Degradamos a foto antes de caer a texto.
        const foto = await fetchUnsplash(idea.query);
        if (foto.ok) {
          return cerrar({ ...base, kind: "unsplash", imageUrl: foto.valor.imageUrl, query: idea.query, credit: foto.valor.credit });
        }
        motivos.push(foto.motivo);
        return cerrar(base);
      }

      if (kind === "unsplash") {
        const foto = await fetchUnsplash(idea.query);
        if (foto.ok) {
          return cerrar({ ...base, kind: "unsplash", imageUrl: foto.valor.imageUrl, query: idea.query, credit: foto.valor.credit });
        }
        motivos.push(foto.motivo);
        return cerrar(base);
      }

      if (kind === "imagen") {
        const slot = aiUsed++;
        const imagen = await generateAiImage(idea.imagePrompt, slot);
        if (imagen.ok) {
          return cerrar({ ...base, kind: "imagen", imageUrl: imagen.valor, query: idea.imagePrompt });
        }
        motivos.push(imagen.motivo);
        // Si falló la IA, intentamos Unsplash antes de caer a texto.
        const foto = await fetchUnsplash(idea.query);
        if (foto.ok) {
          return cerrar({ ...base, kind: "unsplash", imageUrl: foto.valor.imageUrl, query: idea.query, credit: foto.valor.credit });
        }
        motivos.push(foto.motivo);
        return cerrar(base);
      }

      return cerrar(base);
    })
  );

  diagnostics.sort((a, b) => a.index - b.index);

  return NextResponse.json({
    topVisuals,
    // El front muestra esto cuando algo degradó. Sin esto, un segmento que cae
    // a texto animado es indistinguible de uno que la IA quiso que fuera texto.
    diagnostics,
    estrategiasDescartadas: descartadas,
    resumen: {
      segmentos: topVisuals.length,
      conImagen: topVisuals.filter((v) => v.imageUrl).length,
      conVideo: topVisuals.filter((v) => v.videoUrl).length,
      soloTexto: topVisuals.filter((v) => v.kind === "kinetic").length,
      degradados: diagnostics.filter((d) => !d.ok).length,
    },
  });
}
