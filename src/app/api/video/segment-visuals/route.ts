import { NextRequest, NextResponse } from "next/server";
import { generateImage } from "@/lib/gemini";
import { generateJSON } from "@/lib/ia";
import { buscarMediaOficial } from "@/lib/media-oficial";
import { buscarPexels, buscarPixabay, buscarUnsplash, buscarWikimedia, elegir, type Hallazgo, type Intento } from "@/lib/busqueda";
import { PLANTILLAS_3D, plantillaPara, validarEscena } from "@/lib/escena3d";
import { contextoDe, resumenExplicador, validarExplicador } from "@/lib/explicadores";
import { consultaLocal, mezclar } from "@/lib/mezcla";
import { sinColita } from "@/lib/video-trim";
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

// Ritmo de corte: cada TARGET_SEC segundos tiene que cambiar algo en pantalla.
// Fuente: benchmarks de retención en video corto (TikTok/Reels) — la
// recomendación consistente es "algo cambia cada 3-5s" para sostener la
// atención, con ediciones de alto rendimiento usando 1-3s por corte. 4s cae en
// el medio de ese rango. Un video de 3 minutos con TARGET_SEC=6 y un techo fijo
// de 12 segmentos daba imágenes de ~15-20s — muy por encima de cualquier
// benchmark de retención. Ver maxSegmentsFor().
const TARGET_SEC = 4;
const MIN_SEGMENT_SEC = 2;      // piso: menos que esto no aporta como corte
const MAX_WORDS = 12;           // corte duro por cantidad de palabras (bajó junto con TARGET_SEC)
// Techo de SEGURIDAD, no el objetivo normal. maxSegmentsFor() ya apunta a
// TARGET_SEC por segmento; esto sólo protege contra casos patológicos
// (duration corrupta, video de una hora) para no generar miles de llamadas.
const SAFETY_MAX_SEGMENTS = 60;
// Techos de llamadas externas: NO son un número fijo, escalan con la cantidad
// de segmentos. Antes eran fijos (8 / 15 / 15) porque el ritmo viejo daba
// ~8-12 segmentos por video — con TARGET_SEC=4 un video de 3 minutos puede
// tener 40+ segmentos, y esos mismos topes fijos dejaban MÁS DE LA MITAD del
// video en puro texto animado apenas se agotaban. Ver presupuestosPara().
const AI_IMAGES_RATIO = 0.3;      // ~30% de los segmentos, como mucho — es lo que más cuesta (dinero + tiempo)
const UNSPLASH_RATIO = 0.6;       // ~60% de los segmentos — barato, pero cuida la cuota horaria (50/hora)
const PEXELS_RATIO = 0.6;         // ídem, Pexels tiene más cupo (200/hora)
const MAX_AI_IMAGES_CEIL = 15;
const MAX_UNSPLASH_CEIL = 35;     // deja margen del cupo horario para otros usos en la misma hora
const MAX_PEXELS_CEIL = 50;

/** Presupuesto de llamadas externas para un video de esta cantidad de segmentos. */
function presupuestosPara(totalSegmentos: number) {
  const escalar = (ratio: number, techo: number, piso: number) =>
    Math.min(techo, Math.max(piso, Math.ceil(totalSegmentos * ratio)));
  return {
    maxAiImages: escalar(AI_IMAGES_RATIO, MAX_AI_IMAGES_CEIL, 5),
    maxUnsplashCalls: escalar(UNSPLASH_RATIO, MAX_UNSPLASH_CEIL, 10),
    maxPexelsCalls: escalar(PEXELS_RATIO, MAX_PEXELS_CEIL, 10),
    // Cada búsqueda oficial es una llamada a Claude con búsqueda web (cuesta
    // plata de verdad): techo bajo y fijo, no escala con el largo del video.
    maxOficial: Math.min(MAX_OFICIAL, Math.max(2, Math.ceil(totalSegmentos * 0.15))),
  };
}

const MAX_OFICIAL = 6;

/**
 * Cuántos segmentos le convienen a un video de esta duración, apuntando a
 * TARGET_SEC por corte. No es un valor fijo: un video de 12s y uno de 3
 * minutos no pueden compartir el mismo techo sin que uno quede con cortes
 * carísimos (12s) o el otro con decenas de cortes de medio segundo.
 */
function maxSegmentsFor(durationSec: number): number {
  const ideal = Math.round(durationSec / TARGET_SEC);
  return Math.max(1, Math.min(SAFETY_MAX_SEGMENTS, ideal));
}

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

  const MIN_HUECO = MIN_SEGMENT_SEC;  // por debajo de esto no vale la pena un segmento propio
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
    // Los huecos largos se parten al mismo ritmo que el resto del video (cada
    // TARGET_SEC), sin un techo artificial por hueco. Antes esto capeaba en 4
    // partes SIN IMPORTAR cuánto durara el hueco: un silencio de 170s quedaba
    // en 4 segmentos de 42.5s cada uno — motivo real detrás de "8 segmentos en
    // un video de 3 minutos". El total general lo normaliza maxSegmentsFor()
    // más abajo si hiciera falta, así que acá no hace falta capear.
    const partes = Math.max(1, Math.round(dur / TARGET_SEC));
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
  escena?: unknown;           // plantilla o escena 3D, si tratamiento === "escena3d"
  explicador?: unknown;       // datos de la tarjeta, si tratamiento === "explicador" (se validan)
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
    const chunks = maxSegmentsFor(duration);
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
        durationSec: +Math.max(MIN_SEGMENT_SEC, w.end - start).toFixed(2),
        text: buffer.join(" ").trim(),
      });
      buffer = [];
      start = words[i + 1]?.start ?? w.end;
    }
  }

  // Si quedaron más segmentos de los que le convienen a esta duración, hay que
  // recortar el excedente. Antes esto fusionaba TODOS los pares adyacentes de
  // una sola pasada (una especie de reduce-by-half), lo que sobrecorregía
  // cualquier excedente por chico que fuera: pasarse por 1 solo segmento igual
  // duplicaba la duración de cada corte (46 segmentos de 4s pasaban a 23 de 8s,
  // cuando alcanzaba con fusionar UNO para llegar a 45). Ahora fusiona de a un
  // par por vez —el par de menor duración combinada, para no inflar un
  // segmento ya largo— y vuelve a chequear el conteo después de cada fusión.
  let segments = sinColita(cubrirHuecos(raw.filter((s) => s.text.length > 0), duration), duration);
  const limite = maxSegmentsFor(duration);
  while (segments.length > limite && segments.length > 1) {
    let iMenor = 0;
    let sumaMenor = Infinity;
    for (let i = 0; i < segments.length - 1; i++) {
      const suma = segments[i].durationSec + segments[i + 1].durationSec;
      if (suma < sumaMenor) { sumaMenor = suma; iMenor = i; }
    }
    const a = segments[iMenor];
    const b = segments[iMenor + 1];
    const fusionado: Segment = {
      atSec: a.atSec,
      durationSec: +(b.atSec + b.durationSec - a.atSec).toFixed(2),
      text: `${a.text} ${b.text}`.trim(),
    };
    segments = [...segments.slice(0, iMenor), fusionado, ...segments.slice(iMenor + 2)];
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
        case "stock": return `  · "stock" — buscar un VIDEO de stock (Pexels / Pixabay). Bueno para acción, ambiente y movimiento`;
        case "unsplash": return `  · "unsplash" — buscar una FOTO real (Unsplash). Bueno para escenas y objetos comunes`;
        case "imagen": return `  · "imagen" — GENERAR una imagen con IA. Es la única que puede ilustrar algo específico o abstracto (un modelo científico, una persona nombrada, un diagrama)`;
        case "oficial": return `  · "oficial" — buscar en la web la página OFICIAL de algo que se NOMBRA (un producto, un modelo de IA, una app, una empresa, un lanzamiento, un evento) y mostrar el video, GIF o imagen que publicó quien lo hizo`;
        case "wiki": return `  · "wiki" — buscar en Wikimedia un GIF, video, simulación, foto o diagrama REAL de algo con nombre: un modelo científico, un fenómeno, una máquina, un lugar, una persona histórica`;
        case "escena3d": return `  · "escena3d" — una ANIMACIÓN 3D dibujada: redes neuronales, datos que fluyen, plantas industriales, moléculas, crecimiento, embudos… Ideal para lo abstracto o para un mecanismo`;
        case "explicador": return `  · "explicador" — DIBUJAR lo que se explica con una tarjeta animada: un dato, una comparación, un proceso, una definición o algo que se sincroniza`;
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
      "escena": "sólo si tratamiento es 'escena3d': {\"plantilla\":\"id\"} (ver 2d). Si no, null",
      "explicador": "sólo si tratamiento es 'explicador': el objeto con los datos (ver 2c). Si no, null",
      "importancia": "alta" | "media" | "baja",
      "razon": "en español, por qué ESTE tratamiento para ESTE segmento. Una frase corta.",
      "tema": "el concepto, persona o cosa CONCRETA de la que habla el segmento. null si es genérico",
      "esEspecifico": true si un banco de fotos/videos de stock NO va a tener contenido real que lo represente (una persona nombrada, un modelo científico, un proceso industrial o químico puntual, cualquier tecnicismo). false sólo si es algo tan común que CUALQUIER banco de stock tiene fotos de sobra (una oficina, una reunión, alguien programando, un atardecer),
      "query": "keyword en INGLÉS para buscar stock, 1 a 3 palabras, concreto y visual",
      "imagePrompt": "descripción en INGLÉS de una escena concreta. Si hay tema específico, describilo A ÉL con precisión (ej: diagrama de osciladores acoplados sincronizándose, NO 'gente en una oficina'). 15-25 palabras",
      "caption": "frase corta en español, 3 a 6 palabras, que resuma el segmento"
    }
  ]
}

CÓMO DECIDIR:

${reglaMaterialPropio}

2. ALGO ESPECÍFICO → "imagen". Los bancos de stock no tienen fotos ni videos del modelo de Kuramoto,
   de un proceso industrial puntual (ej. "síntesis en una planta química"), de una persona nombrada,
   ni de ningún concepto técnico o abstracto. Buscar eso en un banco de stock devuelve CUALQUIER COSA
   con una etiqueta parecida — una vez trajo una pareja besándose para un video sobre sincronización
   de osciladores, porque "synchronization" les devolvió eso. Ante la duda de si existe stock
   realmente relacionado, elegí "imagen": generarla siempre da algo relevante, buscarla no.

${disponibles.includes("oficial") ? `2b. ALGO CON NOMBRE PROPIO QUE TIENE PÁGINA OFICIAL → "oficial". Si el segmento NOMBRA un producto,
   modelo de IA, app, empresa, lanzamiento o evento concreto ("salió el modelo Astra de Google",
   "Claude Opus 5.5", "el nuevo iPhone", "la Copa América"), lo mejor es lo que publicó quien lo
   hizo. En "tema" poné el nombre EXACTO y de quién es (ej. "Astra, modelo de IA de Google"). No lo
   uses para conceptos genéricos ni para personas sin un anuncio concreto. Como máximo ${MAX_OFICIAL}
   segmentos por video: elegí los momentos donde se presenta o se nombra por primera vez.

` : ""}${disponibles.includes("explicador") ? `2c. UN DATO, UNA COMPARACIÓN O PASOS CLAROS → "explicador". Como máximo 1 de cada 5 segmentos: es un
   condimento, no la base. Completá "explicador" con UNA forma:
     {"tipo":"dato","valor":100,"unidad":"°C","etiqueta":"a qué se refiere, máx 48 letras"} → sólo si dijo la cifra y su unidad
     {"tipo":"comparacion","a":"máx 32 letras","b":"máx 32 letras","atributo":"qué se compara, opcional"} → dos cosas contrastadas
     {"tipo":"proceso","pasos":["2 a 4 pasos","máx 34 letras c/u"]} → etapas en orden
     {"tipo":"definicion","concepto":"máx 28 letras","texto":"máx 90 letras"} → explicó qué es
     {"tipo":"sincronizacion","antes":"...","despues":"..."} → algo desordenado que termina acompasado
   Usá las palabras del propio video. PROHIBIDO inventar cifras, causas o etiquetas: se verifica contra la
   transcripción y lo inventado se descarta. No lo uses en hipótesis, negaciones ni si te falta un dato.
   Nunca dos seguidos: entre tarjeta y tarjeta tiene que respirar.

` : ""}${disponibles.includes("escena3d") ? `2d. UN MECANISMO O ALGO ABSTRACTO QUE SE MUEVE → "escena3d", como máximo 1 de cada 5 segmentos. Plantillas:
   ${Object.entries(PLANTILLAS_3D).map(([k, v]) => `${k} (${v.nombre})`).join(", ")}.

` : ""}${disponibles.includes("wiki") ? `2e. ALGO TÉCNICO O CIENTÍFICO CON NOMBRE → "wiki", con "query" = el nombre en inglés ("Kuramoto model",
   "distillation column"). Preferilo a "imagen" y a "unsplash" para esos temas.

` : ""}2f. LA MEZCLA. La BASE del video es material buscado: "stock", "unsplash", "wiki", "asset" y "oficial"
   juntos tienen que cubrir MÁS DE LA MITAD de los segmentos, con más videos que fotos. Nunca dos segmentos
   seguidos con la misma "query": buscá otra cosa concreta de lo que se está diciendo.

3. ACCIÓN Y AMBIENTE GENÉRICOS → "stock". Reservalo para lo que CUALQUIER banco de stock tiene de
   sobra: gente caminando, una ciudad, manos escribiendo, un laboratorio genérico, olas del mar. Si
   dudás entre "esto seguro que existe en Pexels" y "esto es muy específico de lo que estoy
   diciendo", andá con la duda: usá ${disponibles.includes("imagen") ? '"imagen"' : disponibles.includes("wiki") ? '"wiki"' : '"unsplash"'}.

4. FRASES SIN REFERENTE VISUAL → "kinetic". Conectores, transiciones, "y entonces", "lo que quiero
   decirte es". Meterle una foto genérica a estos momentos es ruido: mejor la frase en pantalla.
   Como máximo 1 de cada 8 segmentos: si en la frase hay algo concreto para mostrar, buscalo.

5. IMPORTANCIA. "alta" para la idea central, el dato fuerte, el gancho o el cierre — ahí la tipografía
   va más grande y conviene el mejor material. "baja" para relleno y conectores.

REGLAS:
- Exactamente ${segments.length} ideas, en el mismo orden que los segmentos.
- No repitas "query" ni "imagePrompt" entre segmentos.
- No pongas todos los segmentos con el mismo tratamiento: el video tiene que respirar y variar.
- "assetId" tiene que ser un id exacto de la lista, o null.
- "caption" en español rioplatense, sin emojis.
- Nada de texto, letras ni logos dentro de las imágenes generadas.`;

  // "medium": acá la IA decide de verdad qué va en cada momento del video.
  const res = await generateJSON<{ ideas: SegmentIdea[] }>(prompt, { effort: "medium" });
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
      explicador: idea?.explicador ?? undefined,
      escena: idea?.escena ?? undefined,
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

// Los buscadores (Pexels, Pixabay, Unsplash, Wikimedia) viven en src/lib/busqueda.ts:
// los comparten esta ruta, el buscador de cada segmento y el bot.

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
    // Segmentos que el usuario bloqueó en el editor (🔒). "Regenerar" no los
    // vuelve a pedir a la IA: se devuelven tal cual llegaron, igual que la
    // ubicación manual de material propio. Ver la regla de locks en CLAUDE.md.
    lockedVisuals?: TopVisual[];
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body inválido" }, { status: 400 });
  }

  const { transcription, extraAssets = [], strategies, objective, lockedVisuals = [] } = body;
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
    : ["asset", "stock", "wiki", "unsplash", "escena3d", "explicador", "kinetic"];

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
    if (s === "stock" && !process.env.PEXELS_API_KEY && !process.env.PIXABAY_API_KEY) {
      descartadas.push("🎬 Videos de stock: falta PEXELS_API_KEY o PIXABAY_API_KEY en .env.local (las dos son gratis)");
      return false;
    }
    if (s === "oficial" && !process.env.ANTHROPIC_API_KEY) {
      descartadas.push("🏢 Material oficial: falta ANTHROPIC_API_KEY en .env.local (busca en la web con Claude)");
      return false;
    }
    return true;
  });
  const pool: TopStrategy[] = active.length > 0 ? active : ["kinetic"];

  let ideas: SegmentIdea[];
  let sinIA: string | undefined;
  try {
    ideas = await orquestar(segments, transcription.text, extraAssets, pool, objetivo);
  } catch (e) {
    // Que falle la IA no puede dejar el video sin imágenes: se sigue con búsquedas
    // armadas acá mismo. Antes caía TODO a texto animado.
    sinIA = `La IA que elige los visuales no respondió (${String(e).slice(0, 140)}). Busqué videos y fotos por palabras clave.`;
    console.warn("[segment-visuals] orquestar falló, sigo sin IA:", String(e).slice(0, 300));
    ideas = segments.map((s) => {
      const c = consultaLocal(s.text);
      return { tratamiento: (c.nombre && pool.includes("wiki") ? "wiki" : pool.find((k) => ["stock", "unsplash", "wiki"].includes(k)) ?? "kinetic"), importancia: "media", esEspecifico: c.nombre, query: c.query, imagePrompt: s.text, caption: s.text } as SegmentIdea;
    });
  }

  // La IA propone y mezclar() garantiza: más de la mitad es material buscado. Si
  // el usuario pidió UNA sola fuente (cambiar un segmento), no se toca nada.
  if (pool.length > 1) {
    const final = mezclar(ideas.map((x, i) => ({ tratamiento: x.tratamiento, importancia: x.importancia, tieneNombre: x.esEspecifico && !!x.query, texto: segments[i].text })), pool);
    ideas = ideas.map((x, i) => {
      if (final[i] === x.tratamiento) return x;
      return { ...x, tratamiento: final[i], query: x.query?.trim() || consultaLocal(segments[i].text).query, razon: "Para que el video no repita siempre lo mismo." };
    });
  }

  let aiUsed = 0;
  let unsplashUsed = 0;
  let pexelsUsed = 0;
  const asignados = new Set<string>();   // un archivo propio se usa una sola vez

  // Presupuesto para ESTE video puntual: escala con la cantidad de segmentos
  // en vez de ser un número fijo (ver presupuestosPara arriba). Sin esto, un
  // video con muchos segmentos agotaba los topes fijos a la mitad y el resto
  // caía todo a texto animado.
  const { maxAiImages, maxUnsplashCalls, maxPexelsCalls, maxOficial } = presupuestosPara(segments.length);
  let oficialUsed = 0;

  // Un mismo clip o foto no aparece dos veces en el video.
  const mostrados = new Set<string>(lockedVisuals.map((v) => v.videoUrl ?? v.imageUrl ?? "").filter(Boolean));
  const uno = (l: Intento<Hallazgo[]>, dur: number): Intento<Hallazgo> => {
    if (!l.ok) return l;
    const h = elegir(l.valor, dur, mostrados);
    return h ? { ok: true, valor: h } : { ok: false, motivo: "no quedó nada sin usar" };
  };

  async function intentarUnsplash(query: string): Promise<Intento<Hallazgo>> {
    if (unsplashUsed >= maxUnsplashCalls) return { ok: false, motivo: `tope de ${maxUnsplashCalls} fotos de Unsplash por video (cuida la cuota horaria)` };
    unsplashUsed++;
    return uno(await buscarUnsplash(query), 0);
  }
  // Pixabay tiene su propio presupuesto: su límite es por minuto, no por hora.
  let pixabayUsed = 0;
  /** Video de stock: Pexels primero (mejor catálogo vertical), Pixabay de respaldo. */
  async function intentarStock(query: string, durationSec: number, motivos: string[]): Promise<Intento<Hallazgo>> {
    if (process.env.PEXELS_API_KEY) {
      const r = pexelsUsed++ >= maxPexelsCalls ? { ok: false as const, motivo: `tope de ${maxPexelsCalls} clips de Pexels por video` } : uno(await buscarPexels(query), durationSec);
      if (r.ok) return r;
      motivos.push(r.motivo);
    }
    if (process.env.PIXABAY_API_KEY) {
      const r = pixabayUsed++ >= maxPexelsCalls ? { ok: false as const, motivo: `tope de ${maxPexelsCalls} clips de Pixabay por video` } : uno(await buscarPixabay(query), durationSec);
      if (r.ok) return r;
      motivos.push(r.motivo);
    }
    return { ok: false, motivo: "ninguna fuente de video de stock trajo un clip" };
  }
  let wikiUsed = 0;
  async function intentarWiki(query: string, durationSec: number): Promise<Intento<Hallazgo>> {
    if (wikiUsed++ >= 24) return { ok: false, motivo: "tope de 24 búsquedas en Wikimedia por video" };
    return uno(await buscarWikimedia(query, "wiki"), durationSec);
  }
  /**
   * La cadena completa: si una fuente no trae nada se prueba la que sigue, y como
   * último intento la búsqueda armada con el texto. Recién después queda en texto.
   */
  async function buscarConRespaldo(primera: "stock" | "unsplash" | "wiki", query: string, seg: Segment, motivos: string[], especifico: boolean): Promise<Hallazgo | null> {
    const q = query?.trim() || consultaLocal(seg.text).query;
    // Algo con nombre propio no se busca en un banco genérico: trae cualquier cosa.
    const orden = primera === "wiki" ? ["wiki"] : primera === "stock" ? ["stock", "unsplash"] : ["unsplash", "stock"];
    const probar = async (f: string, k: string) => {
      const r = f === "stock" ? await intentarStock(k, seg.durationSec, motivos) : f === "wiki" ? await intentarWiki(k, seg.durationSec) : await intentarUnsplash(k);
      if (r.ok) return r.valor;
      if (f !== "stock") motivos.push(r.motivo);
      return null;
    };
    for (const f of orden) {
      if (f !== primera && !pool.includes(f as TopStrategy) && pool.length > 1) continue;
      const h = await probar(f, q);
      if (h) return h;
    }
    if (!especifico || primera === "wiki") {
      const local = consultaLocal(seg.text);
      if (!local.nombre && local.query !== q && (pool.includes("stock") || pool.includes("unsplash"))) return probar(pool.includes("stock") ? "stock" : "unsplash", local.query);
    }
    return null;
  }

  const diagnostics: SegmentDiagnostic[] = [];

  // Techo absoluto por segmento. Cada fetcher individual (Unsplash, Pexels,
  // Gemini) ya tiene su propio timeout, pero esto es la última red: si por lo
  // que sea uno se escapa igual, no se lleva puesto el video entero. Sin esto
  // fue justamente cómo se colgó: un solo segmento tardando minutos bloqueaba
  // la respuesta completa, porque Promise.all espera al más lento de todos.
  const SEGMENT_TIMEOUT_MS = 40_000;
  const SEGMENT_TIMEOUT_OFICIAL_MS = 75_000;

  // Todo lo que sigue —resolver cada segmento, colocar el material huérfano,
  // armar la respuesta— vivía SIN protección: si algo tiraba una excepción acá
  // (una promesa rechazada que se cuela más allá del Promise.race, un índice
  // fuera de rango con muchos segmentos, lo que sea), Next.js devolvía un 500
  // en blanco, sin detail ni hint — justo lo que la regla del proyecto prohíbe
  // ("un fallo silencioso es un bug"). Pasó una vez en vivo con un video largo
  // bajo carga; no se pudo reproducir en tres reintentos limpios (era
  // transitorio, probablemente cuota agotada a mitad de una corrida con mucha
  // concurrencia), pero sin esto el usuario se queda sin ninguna pista de qué
  // fue. Con el try/catch, la próxima vez el mensaje va a decir qué pasó.
  try {
  const topVisuals = await Promise.all(
    segments.map((seg, i) => {
      const trabajo = resolverSegmento(seg, i);
      // La búsqueda oficial encadena búsqueda web + bajar la página + verificar
      // el archivo: necesita más aire que una foto de Unsplash.
      const techo = ideas[i]?.tratamiento === "oficial" ? SEGMENT_TIMEOUT_OFICIAL_MS : SEGMENT_TIMEOUT_MS;
      const timeout = new Promise<TopVisual>((resolve) => {
        setTimeout(() => {
          const idea = ideas[i];
          resolve({
            atSec: seg.atSec,
            durationSec: seg.durationSec,
            kind: "kinetic",
            text: idea?.caption || seg.text,
            importancia: idea?.importancia,
            razon: `Este segmento tardó más de ${techo / 1000}s (probablemente una API externa lenta) y quedó en texto animado para no trabar el resto del video.`,
          });
        }, techo);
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
    if (kind === "imagen" && aiUsed >= maxAiImages) {
      motivos.push(`tope de ${maxAiImages} imágenes IA por video`);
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

    if (kind === "explicador") {
      // La IA propone y el código verifica: una cifra o una etiqueta que no se
      // dijo se descarta. Sin tarjeta queda texto, nunca un dato inventado.
      const v = validarExplicador(idea.explicador, contextoDe(transcription.words ?? [], seg.atSec, seg.atSec + seg.durationSec) || seg.text);
      if (v.ok) return cerrar({ ...base, kind: "explicador", explicador: v.valor, text: resumenExplicador(v.valor) });
      motivos.push(`explicador descartado: ${v.motivo}`);
      return cerrar(base);
    }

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
        const foto = await intentarUnsplash(idea.query);
        if (foto.ok) {
          return cerrar(deHallazgo(base, foto.valor));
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

    if (kind === "stock" || kind === "unsplash" || kind === "wiki") {
      const h = await buscarConRespaldo(kind, idea.query, seg, motivos, !!idea.esEspecifico);
      return cerrar(h ? deHallazgo(base, h) : base);
    }

    if (kind === "escena3d") {
      const pedida = idea.escena as { plantilla?: string } | undefined;
      const id = pedida?.plantilla && PLANTILLAS_3D[pedida.plantilla] ? pedida.plantilla : plantillaPara(seg.text) ?? "datos";
      const v = validarEscena(PLANTILLAS_3D[id].escena);
      if (v.ok) return cerrar({ ...base, kind: "escena3d", escena: v.valor, razon: base.razon ?? `Animación 3D: ${PLANTILLAS_3D[id].nombre}.` });
      motivos.push(v.motivo);
      return cerrar(base);
    }

    if (kind === "oficial") {
      const tema = idea.tema || idea.query;
      if (oficialUsed >= maxOficial) {
        motivos.push(`tope de ${maxOficial} búsquedas oficiales por video (cada una cuesta saldo de Claude)`);
      } else {
        oficialUsed++;
        const oficial = await buscarMediaOficial(tema, seg.text);
        if (oficial.ok) {
          const m = oficial.valor;
          return cerrar({
            ...base,
            kind: "oficial",
            ...(m.tipo === "video" ? { videoUrl: m.url, clipOffsetSec: 0 } : { imageUrl: m.url }),
            query: tema,
            credit: m.credito,
          });
        }
        motivos.push(oficial.motivo);
      }
      // Sin material oficial: algo generado sobre el tema sigue siendo más fiel
      // que una foto de stock con una etiqueta parecida.
      if (pool.includes("imagen") && aiUsed < maxAiImages) {
        const imagen = await generateAiImage(idea.imagePrompt, aiUsed++);
        if (imagen.ok) return cerrar({ ...base, kind: "imagen", imageUrl: imagen.valor, query: idea.imagePrompt });
        motivos.push(imagen.motivo);
      }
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
      const foto = await intentarUnsplash(idea.query);
      if (foto.ok) {
        return cerrar(deHallazgo(base, foto.valor));
      }
      motivos.push(foto.motivo);
      return cerrar(base);
    }

    return cerrar(base);
  }

  function deHallazgo(base: TopVisual, h: Hallazgo): TopVisual {
    return { ...base, kind: h.kind, videoUrl: h.videoUrl, imageUrl: h.imageUrl, query: h.query, credit: h.credit, clipDurationSec: h.clipDurationSec, ...(h.videoUrl ? { clipOffsetSec: 0 } : {}) };
  }

  diagnostics.sort((a, b) => a.index - b.index);

  // ─── Ubicación manual: lo que el usuario escribió MANDA ───────────────────
  // Si en la tabla de material propio puso "de 0:20 a 0:30", eso es una
  // instrucción, no una sugerencia. Se crea (o se reescribe) el segmento en ese
  // tramo exacto, por encima de lo que haya decidido la IA.
  const manuales = extraAssets.filter(
    (a) => Number.isFinite(a.entradaSec) && Number.isFinite(a.salidaSec) && (a.salidaSec as number) > (a.entradaSec as number)
  );

  // Saca de la línea de tiempo cualquier segmento que se pise con [desde, hasta),
  // recortando los que se solapan parcialmente. La usan tanto la ubicación
  // manual como los segmentos bloqueados — ambos son "instrucción, no sugerencia".
  function liberarVentana(desde: number, hasta: number) {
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
  }

  for (const asset of manuales) {
    const desde = Math.max(0, asset.entradaSec as number);
    const hasta = Math.min(transcription.duration || (asset.salidaSec as number), asset.salidaSec as number);
    if (hasta - desde < 0.5) continue;

    liberarVentana(desde, hasta);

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

  // ─── Segmentos bloqueados (🔒): lo que el usuario fijó en el editor MANDA ──
  // "Regenerar" vuelve a pedirle todo a la IA, pero un segmento bloqueado no
  // se toca ni de casualidad — es la señal más fuerte que el usuario puede dar
  // ("esto me gustó, quedate quieto"). Se devuelve tal cual llegó, sin volver
  // a resolverlo, igual que la ubicación manual de material propio.
  const bloqueados = lockedVisuals.filter(
    (v) => v.locked && Number.isFinite(v.atSec) && Number.isFinite(v.durationSec) && v.durationSec > 0
  );

  for (const visual of bloqueados) {
    const desde = Math.max(0, visual.atSec);
    const hasta = Math.min(transcription.duration || visual.atSec + visual.durationSec, visual.atSec + visual.durationSec);
    if (hasta - desde < 0.5) continue;

    liberarVentana(desde, hasta);

    topVisuals.push({ ...visual, atSec: +desde.toFixed(2), durationSec: +(hasta - desde).toFixed(2) });
    if (visual.assetId) asignados.add(visual.assetId);
  }

  if (manuales.length > 0 || bloqueados.length > 0) {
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
    estrategiasDescartadas: sinIA ? [sinIA, ...descartadas] : descartadas,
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
  } catch (e) {
    return NextResponse.json(
      {
        error: "Error resolviendo los visuales del panel superior",
        detail: String(e),
        hint: "Se cortó a mitad de camino armando los segmentos. Reintentá — si vuelve a pasar con el mismo video, correlo con menos estrategias activas para achicar la cantidad de llamadas externas en simultáneo.",
      },
      { status: 500 }
    );
  }
}
