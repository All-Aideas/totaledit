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

/**
 * Los segmentos salen de las PALABRAS de Whisper, así que sólo cubren el tiempo
 * donde alguien habla. Todo lo demás —pausas largas, música, el silencio del
 * final— quedaba sin segmento, y ahí el panel superior caía al cartel del
 * título. En un video de 12s donde Whisper detecta 1s de habla, quedaban 11
 * segundos con la misma imagen fija: parecía que el panel estaba muerto.
 *
 * Esta función completa la línea de tiempo: rellena cada hueco y estira el
 * final hasta el cierre del video, para que SIEMPRE haya algo pasando arriba.
 */
function cubrirHuecos(segments: Segment[], duration: number): Segment[] {
  if (duration <= 0) return segments;

  const MIN_HUECO = 1.5;  // por debajo de esto no vale la pena un segmento propio
  const ordenados = [...segments].sort((a, b) => a.atSec - b.atSec);
  const completo: Segment[] = [];
  let cursor = 0;

  const agregarHueco = (desde: number, hasta: number, textoCercano: string) => {
    const dur = hasta - desde;
    if (dur < MIN_HUECO) {
      // Hueco chico: se lo regalamos al segmento anterior en vez de crear uno.
      const ultimo = completo[completo.length - 1];
      if (ultimo) ultimo.durationSec = +(hasta - ultimo.atSec).toFixed(2);
      return;
    }
    // Los huecos largos se parten para que tampoco se queden en una sola imagen.
    const partes = Math.max(1, Math.min(4, Math.round(dur / TARGET_SEC)));
    const cada = dur / partes;
    for (let i = 0; i < partes; i++) {
      completo.push({
        atSec: +(desde + i * cada).toFixed(2),
        durationSec: +cada.toFixed(2),
        text: textoCercano,
      });
    }
  };

  for (const s of ordenados) {
    if (s.atSec > cursor) agregarHueco(cursor, s.atSec, s.text);
    completo.push({ ...s });
    cursor = Math.max(cursor, s.atSec + s.durationSec);
  }

  if (cursor < duration) {
    agregarHueco(cursor, duration, ordenados[ordenados.length - 1]?.text ?? "");
  }

  return completo;
}

interface Segment {
  atSec: number;
  durationSec: number;
  text: string;
}

interface SegmentIdea {
  tratamiento: TopStrategy;   // qué decidió la IA para este segmento
  assetId?: string;           // cuál archivo propio, si tratamiento === "asset"
  importancia: "alta" | "media" | "baja";
  razon?: string;             // por qué eligió eso — se muestra en el editor
  tema?: string;              // concepto/persona/cosa concreta del segmento, si la hay
  esEspecifico?: boolean;     // true si el tema es puntual y nombrable
  query: string;              // 1-3 palabras en inglés para Unsplash / Pexels
  imagePrompt: string;        // descripción en inglés para la imagen IA
  caption: string;            // frase corta en español para el modo kinetic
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
  let segments = cubrirHuecos(raw.filter((s) => s.text.length > 0), duration);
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

// ─── 2. Orquestación (Gemini decide TODO) ───────────────────────────────────
//
// Antes esto era un round-robin: se rotaba entre las estrategias activas por
// posición del segmento. O sea, arbitrario — al segmento 0 le tocaba Unsplash
// porque era el 0, no porque tuviera sentido.
//
// Ahora una sola llamada lee la transcripción completa, ve qué material subió
// el usuario (con nombres de archivo, para poder emparejarlo con lo que se dice)
// y decide para CADA segmento:
//   · qué tratamiento va (material propio / video de stock / foto / imagen IA / texto)
//   · CUÁL de los archivos propios, si corresponde
//   · cuánto pesa ese momento, que define el tamaño de la tipografía
// Todo condicionado al objetivo: no se arma igual un video viral que uno educativo.

const OBJETIVO_GUIA: Record<string, string> = {
  virality:
    "VIRALIDAD. Priorizá el impacto visual y el ritmo: más video en movimiento, cortes marcados, " +
    "y texto grande sólo en las frases que funcionan como gancho. Los momentos flojos pasan rápido.",
  educational:
    "EDUCATIVO. Priorizá la comprensión: cuando se explica un concepto, mostralo (diagrama, ilustración, " +
    "material propio). El texto grande va en las definiciones y los datos que hay que retener, no en el relleno.",
  promotional:
    "PROMOCIONAL. Priorizá la credibilidad y el cierre: material propio y pruebas concretas cuando se " +
    "habla del servicio, y texto grande en el beneficio y en la llamada a la acción.",
};

async function orquestar(
  segments: Segment[],
  fullText: string,
  extraAssets: ExtraAssetMeta[],
  disponibles: TopStrategy[],
  objetivo: string,
): Promise<SegmentIdea[]> {
  const list = segments
    .map((s, i) => `${i}. [${s.atSec}s–${(s.atSec + s.durationSec).toFixed(1)}s] "${s.text}"`)
    .join("\n");

  // Los nombres de archivo son la única pista de contenido que tenemos de lo
  // que subió el usuario, y suelen ser descriptivos ("grafico-ventas.png").
  const listaAssets = extraAssets.length > 0
    ? extraAssets
        .map((a, i) => `  - id="${a.id}" · ${a.kind === "video" ? "VIDEO" : a.kind === "gif" ? "GIF" : "IMAGEN"} · archivo: "${a.filename}"` +
          (a.durationSec ? ` · dura ${a.durationSec.toFixed(1)}s` : "") +
          ` · orden en que lo subió: ${i + 1}`)
        .map((linea, i) => {
          const a = extraAssets[i];
          // Los que el usuario ya ubicó a mano no hay que decidirlos: se los
          // marcamos para que no gaste un segmento en ellos.
          const fijo = Number.isFinite(a.entradaSec) && Number.isFinite(a.salidaSec);
          return fijo
            ? `${linea} · YA UBICADO A MANO por el usuario de ${a.entradaSec}s a ${a.salidaSec}s — NO lo asignes vos`
            : linea;
        })
        .join("\n")
    : "  (el usuario no subió material propio)";

  const tratamientosPosibles = disponibles
    .map((s) => {
      switch (s) {
        case "asset": return `  · "asset" — usar UNO de los archivos que subió el usuario (indicá cuál en assetId)`;
        case "stock": return `  · "stock" — buscar un VIDEO de stock (Pexels). Bueno para acción, ambiente y movimiento`;
        case "unsplash": return `  · "unsplash" — buscar una FOTO real (Unsplash). Bueno para escenas y objetos comunes`;
        case "imagen": return `  · "imagen" — GENERAR una imagen con IA. Es la única que puede ilustrar algo específico o abstracto (un modelo científico, una persona nombrada, un diagrama)`;
        case "kinetic": return `  · "kinetic" — mostrar la frase con tipografía animada, sin imagen`;
      }
    })
    .join("\n");

  const usaAsset = disponibles.includes("asset") && extraAssets.length > 0;
  const reglaMaterialPropio = usaAsset
    ? `1. MATERIAL PROPIO: SE USA TODO, SIN EXCEPCIÓN.
   El usuario se tomó el trabajo de subir esos archivos, así que TODOS tienen que aparecer en el
   video. No es opcional. Hay ${extraAssets.length} archivo(s) y cada uno va en UN segmento distinto.
   Buscá para cada archivo el mejor momento —mirá el nombre del archivo y emparejalo con lo que se
   dice ahí—. Si alguno no tiene un momento obvio, ponelo igual en el segmento donde menos desentone:
   es mejor su material en un lugar imperfecto que descartarlo.
   Un archivo por segmento, sin repetir.`
    : `1. TRATAMIENTOS: Elegí únicamente entre los tratamientos disponibles habilitados. NO asignes material propio ("asset").`;

  const prompt = `Sos el director de arte de un video para redes. Vos decidís qué se ve en pantalla
en cada momento. No repartas al azar: cada decisión tiene que tener un motivo ligado a lo que se dice.

OBJETIVO DEL VIDEO: ${OBJETIVO_GUIA[objetivo] ?? OBJETIVO_GUIA.virality}

TRANSCRIPCIÓN COMPLETA:
"${fullText.slice(0, 3000)}"

SEGMENTOS (en orden cronológico):
${list}

MATERIAL PROPIO QUE SUBIÓ EL USUARIO:
${listaAssets}

TRATAMIENTOS DISPONIBLES (no uses ninguno que no esté en esta lista):
${tratamientosPosibles}

Devolvé ÚNICAMENTE un JSON con esta forma exacta:
{
  "ideas": [
    {
      "tratamiento": "uno de los tratamientos disponibles",
      "assetId": "sólo si tratamiento es 'asset': el id exacto del archivo elegido. Si no, null",
      "importancia": "alta" | "media" | "baja",
      "razon": "en español, por qué ESTE tratamiento para ESTE segmento. Una frase corta.",
      "tema": "el concepto, persona o cosa CONCRETA de la que habla el segmento. null si es genérico",
      "esEspecifico": true si el tema es algo puntual y nombrable (una persona, un modelo científico, una empresa),
      "query": "keyword en INGLÉS para buscar stock, 1 a 3 palabras, concreto y visual",
      "imagePrompt": "descripción en INGLÉS de una escena concreta. Si hay tema específico, describilo A ÉL con precisión (ej: diagrama de osciladores acoplados sincronizándose, NO 'gente en una oficina'). 15-25 palabras",
      "caption": "frase corta en español, 3 a 6 palabras, que resuma el segmento"
    }
  ]
}

CÓMO DECIDIR:

${reglaMaterialPropio}

2. ALGO ESPECÍFICO → "imagen". Los bancos de stock no tienen fotos del modelo de Kuramoto, ni de una
   persona puntual, ni de un concepto abstracto. Si el segmento habla de algo así, generá la imagen.

3. ACCIÓN Y AMBIENTE → "stock". Si el segmento describe algo que se mueve o un lugar, un video de
   stock aporta más que una foto fija.

4. FRASES SIN REFERENTE VISUAL → "kinetic". Conectores, transiciones, "y entonces", "lo que quiero
   decirte es". Meterle una foto genérica a estos momentos es ruido: mejor la frase en pantalla.
   Un video que es 100% imágenes cansa; el texto da respiro.

5. IMPORTANCIA. "alta" para la idea central, el dato fuerte, el gancho o el cierre — ahí la tipografía
   va más grande y conviene el mejor material. "baja" para relleno y conectores.

REGLAS:
- Exactamente ${segments.length} ideas, en el mismo orden que los segmentos.
- No repitas "query" ni "imagePrompt" entre segmentos.
- No pongas todos los segmentos con el mismo tratamiento: el video tiene que respirar y variar.
- "assetId" tiene que ser un id exacto de la lista, o null.
- "caption" en español rioplatense, sin emojis.
- Nada de texto, letras ni logos dentro de las imágenes generadas.`;

  const res = await generateJSON<{ ideas: SegmentIdea[] }>(prompt);
  const ideas = res?.ideas ?? [];

  const idsValidos = new Set(extraAssets.map((a) => a.id));

  // Relleno defensivo: si Gemini devolvió de menos o inventó un tratamiento que
  // no está habilitado, caemos a algo válido en vez de romper.
  return segments.map((s, i) => {
    const idea = ideas[i];
    const fallbackWords = s.text.split(/\s+/).slice(0, 5).join(" ");
    const propuesto = idea?.tratamiento as TopStrategy | undefined;
    const tratamiento: TopStrategy =
      propuesto && disponibles.includes(propuesto) ? propuesto : "kinetic";

    return {
      tratamiento,
      assetId: idea?.assetId && idsValidos.has(idea.assetId) ? idea.assetId : undefined,
      importancia: idea?.importancia === "alta" || idea?.importancia === "baja" ? idea.importancia : "media",
      razon: idea?.razon?.trim() || undefined,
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
    // Sin timeout, un servidor lento acá bloqueaba TODO el video: los
    // segmentos corren en paralelo, pero la respuesta final espera al más
    // lento de todos.
    const res = await fetch(url, { headers: { Authorization: `Client-ID ${key}` }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 401) return { ok: false, motivo: "Unsplash 401 — ¿pegaste la Secret key en vez de la Access key?" };
    if (res.status === 403) return { ok: false, motivo: "Unsplash 403 — se acabó la quota (50/hora en modo Demo)" };
    if (!res.ok) return { ok: false, motivo: `Unsplash HTTP ${res.status}` };
    const data = await res.json();
    if (!data?.urls?.regular) return { ok: false, motivo: `Unsplash no encontró fotos para "${query}"` };
    return { ok: true, valor: { imageUrl: data.urls.regular, credit: `${data.user?.name ?? "Unsplash"} on Unsplash` } };
  } catch (e) {
    const detalle = String(e);
    const esTimeout = detalle.includes("Timeout") || detalle.includes("aborted");
    return { ok: false, motivo: esTimeout ? "Unsplash tardó demasiado (>15s), se saltó" : `Unsplash error de red: ${detalle.slice(0, 80)}` };
  }
}

// ─── Pexels: clips de video de stock ────────────────────────────────────────
// Alternativa gratuita a generar video con IA. La API es free (200 req/hora,
// 20.000/mes, uso comercial) y sólo pide atribución visible.
// El clip NO se descarga acá: se guarda la URL y Remotion la baja en el render.

async function fetchPexelsVideo(query: string, durationSec: number): Promise<Intento<{ videoUrl: string; credit: string; clipDurationSec: number }>> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return { ok: false, motivo: "falta PEXELS_API_KEY en .env.local (es gratis, sin tarjeta)" };
  try {
    const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=10`;
    const res = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(15_000) });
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
      valor: {
        videoUrl: file.link,
        credit: `${elegido.user?.name ?? "Pexels"} on Pexels`,
        // Necesaria para repetir el clip en loop si dura menos que su slot.
        clipDurationSec: elegido.duration,
      },
    };
  } catch (e) {
    const detalle = String(e);
    const esTimeout = detalle.includes("Timeout") || detalle.includes("aborted");
    return { ok: false, motivo: esTimeout ? "Pexels tardó demasiado (>15s), se saltó" : `Pexels error de red: ${detalle.slice(0, 80)}` };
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
    // El objetivo cambia el criterio del orquestador: un video viral y uno
    // educativo no se arman igual.
    objective?: string;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 });
  }

  const { transcription, extraAssets = [], strategies, objective } = body;
  const objetivo = objective ?? "virality";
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
    ideas = await orquestar(segments, transcription.text, extraAssets, pool, objetivo);
  } catch (e) {
    return NextResponse.json(
      {
        error: "Error orquestando los visuales con Gemini",
        detail: String(e),
        hint: "Falló la llamada que decide qué va en cada segmento. Revisá GEMINI_API_KEY y la quota; el front va a usar texto animado de respaldo.",
      },
      { status: 500 }
    );
  }

  let aiUsed = 0;
  const asignados = new Set<string>();   // un archivo propio se usa una sola vez

  const diagnostics: SegmentDiagnostic[] = [];

  // Techo absoluto por segmento. Cada fetcher individual (Unsplash, Pexels,
  // Gemini) ya tiene su propio timeout, pero esto es la última red: si por lo
  // que sea uno se escapa igual, no se lleva puesto el video entero. Sin esto
  // fue justamente cómo se colgó: un solo segmento tardando minutos bloqueaba
  // la respuesta completa, porque Promise.all espera al más lento de todos.
  const SEGMENT_TIMEOUT_MS = 40_000;

  const topVisuals = await Promise.all(
    segments.map((seg, i) => {
      const trabajo = resolverSegmento(seg, i);
      const timeout = new Promise<TopVisual>((resolve) => {
        setTimeout(() => {
          const idea = ideas[i];
          resolve({
            atSec: seg.atSec,
            durationSec: seg.durationSec,
            kind: "kinetic",
            text: idea?.caption || seg.text,
            importancia: idea?.importancia,
            razon: `Este segmento tardó más de ${SEGMENT_TIMEOUT_MS / 1000}s (probablemente una API externa lenta) y quedó en texto animado para no trabar el resto del video.`,
          });
        }, SEGMENT_TIMEOUT_MS);
      });
      return Promise.race([trabajo, timeout]);
    })
  );

  async function resolverSegmento(seg: Segment, i: number): Promise<TopVisual> {
    const idea = ideas[i];
    // La IA decide el tratamiento. Ya viene validado contra las estrategias
    // habilitadas en orquestar().
    const intentado: TopVisualKind = idea.tratamiento as TopVisualKind;
    const motivos: string[] = [];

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
      importancia: idea.importancia,
      razon: idea.razon,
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
      // La IA eligió CUÁL archivo va acá, emparejando el nombre con lo que se
      // dice. Si eligió uno ya usado, o no eligió, tomamos el primero libre:
      // repetir el mismo material en dos momentos se nota feo.
      let asset = idea.assetId ? extraAssets.find((a) => a.id === idea.assetId) : undefined;
      if (asset && asignados.has(asset.id)) {
        motivos.push(`la IA repitió “${asset.filename}”, se usa otro archivo`);
        asset = undefined;
      }
      if (!asset) {
        asset = extraAssets.find((a) => !asignados.has(a.id));
      }
      if (!asset) {
        motivos.push("ya se usaron todos los archivos propios");
        const foto = await fetchUnsplash(idea.query);
        if (foto.ok) {
          return cerrar({ ...base, kind: "unsplash", imageUrl: foto.valor.imageUrl, query: idea.query, credit: foto.valor.credit });
        }
        motivos.push(foto.motivo);
        return cerrar(base);
      }
      asignados.add(asset.id);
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
        return cerrar({ ...base, kind: "stock", videoUrl: clip.valor.videoUrl, query: idea.query, credit: clip.valor.credit, clipOffsetSec: 0, clipDurationSec: clip.valor.clipDurationSec });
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
  }

  diagnostics.sort((a, b) => a.index - b.index);

  // ─── Ubicación manual: lo que el usuario escribió MANDA ───────────────────
  // Si en la tabla de material propio puso "de 0:20 a 0:30", eso es una
  // instrucción, no una sugerencia. Se crea (o se reescribe) el segmento en ese
  // tramo exacto, por encima de lo que haya decidido la IA.
  const manuales = extraAssets.filter(
    (a) => Number.isFinite(a.entradaSec) && Number.isFinite(a.salidaSec) && (a.salidaSec as number) > (a.entradaSec as number)
  );

  for (const asset of manuales) {
    const desde = Math.max(0, asset.entradaSec as number);
    const hasta = Math.min(transcription.duration || (asset.salidaSec as number), asset.salidaSec as number);
    if (hasta - desde < 0.5) continue;

    // Sacamos de la línea de tiempo cualquier segmento que se pise con el tramo
    // pedido, y recortamos los que se solapan parcialmente.
    for (let i = topVisuals.length - 1; i >= 0; i--) {
      const v = topVisuals[i];
      const vFin = v.atSec + v.durationSec;
      if (vFin <= desde || v.atSec >= hasta) continue;          // no se toca
      if (v.atSec >= desde && vFin <= hasta) { topVisuals.splice(i, 1); continue; } // tapado entero
      if (v.atSec < desde && vFin > hasta) {                     // el tramo cae en el medio
        topVisuals[i] = { ...v, durationSec: +(desde - v.atSec).toFixed(2) };
        topVisuals.push({ ...v, atSec: hasta, durationSec: +(vFin - hasta).toFixed(2) });
        continue;
      }
      if (v.atSec < desde) topVisuals[i] = { ...v, durationSec: +(desde - v.atSec).toFixed(2) };
      else topVisuals[i] = { ...v, atSec: hasta, durationSec: +(vFin - hasta).toFixed(2) };
    }

    topVisuals.push({
      atSec: +desde.toFixed(2),
      durationSec: +(hasta - desde).toFixed(2),
      kind: "asset",
      assetId: asset.id,
      text: asset.filename,
      importancia: "alta",
      razon: `Lo ubicaste vos a mano: de ${desde.toFixed(1)}s a ${hasta.toFixed(1)}s.`,
      clipOffsetSec: 0,
      clipDurationSec: asset.durationSec,
    });
    asignados.add(asset.id);
  }

  if (manuales.length > 0) {
    topVisuals.sort((a, b) => a.atSec - b.atSec);
  }

  // ─── Red de seguridad: ningún archivo del usuario queda afuera ─────────────
  // El prompt le exige a la IA usar todo el material propio, pero un modelo
  // puede olvidarse. Si quedó alguno sin colocar, lo metemos nosotros en el
  // segmento de menor importancia que todavía no tenga material del usuario.
  // Antes esos archivos quedaban huérfanos: el usuario los subía y no aparecían.
  // Ojo: sólo si "asset" está entre las estrategias pedidas. Cuando el usuario
  // cambia UN segmento a "video de stock", el front no manda extraAssets — pero
  // si los mandara, esta red le pisaría el clip de Pexels con su propio video.
  // Pedir stock y recibir tu archivo es exactamente lo contrario de lo pedido.
  const huerfanos = pool.includes("asset") ? extraAssets.filter((a) => !asignados.has(a.id)) : [];
  const colocadosARaja: string[] = [];

  if (huerfanos.length > 0) {
    // Candidatos: segmentos que no usan material propio, los menos importantes
    // primero, para no tapar un momento clave.
    const peso = { baja: 0, media: 1, alta: 2 } as const;
    const candidatos = topVisuals
      .map((v, i) => ({ v, i }))
      .filter(({ v }) => v.kind !== "asset")
      .sort((a, b) => peso[a.v.importancia ?? "media"] - peso[b.v.importancia ?? "media"]);

    for (const asset of huerfanos) {
      const slot = candidatos.shift();
      if (!slot) break; // no hay más lugares que pisar
      topVisuals[slot.i] = {
        ...topVisuals[slot.i],
        kind: "asset",
        assetId: asset.id,
        imageUrl: undefined,
        videoUrl: undefined,
        credit: undefined,
        razon: `Lo subiste vos y la IA no lo había ubicado, así que lo puse acá (${asset.filename}).`,
      };
      asignados.add(asset.id);
      colocadosARaja.push(asset.filename);
    }
  }

  const sinLugar = extraAssets.filter((a) => !asignados.has(a.id)).map((a) => a.filename);

  return NextResponse.json({
    topVisuals,
    // El front muestra esto cuando algo degradó. Sin esto, un segmento que cae
    // a texto animado es indistinguible de uno que la IA quiso que fuera texto.
    diagnostics,
    estrategiasDescartadas: descartadas,
    // Qué pasó con el material propio — se muestra en el front.
    materialPropio: {
      subidos: extraAssets.length,
      usados: asignados.size,
      reubicados: colocadosARaja,
      sinLugar,
    },
    resumen: {
      segmentos: topVisuals.length,
      conImagen: topVisuals.filter((v) => v.imageUrl).length,
      conVideo: topVisuals.filter((v) => v.videoUrl).length,
      soloTexto: topVisuals.filter((v) => v.kind === "kinetic").length,
      degradados: diagnostics.filter((d) => !d.ok).length,
    },
  });
}
