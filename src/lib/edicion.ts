// ─── Subtítulos por sentido, diseño "aire", versiones cortas y control previo ─
// Funciones puras, compartidas por el preview, el export, el editor y el QA.

import type { Rostro, TopVisual, TranscribedWord, TranscriptionResult, VideoAnalysis, VideoForm } from "./video-types";
import { DURACION_MIN, normalizar } from "./explicadores.ts";
import { aplicarCortes, applyTrim, calcularCortes, cortesEnVentana, formatSec } from "./video-trim.ts";

/** Medidas para 1080x1920. TikTok tapa abajo (texto y botones) y a la derecha. */
export const SEGURO = { izquierda: 72, derecha: 180, arriba: 180, abajo: 340, aireRostro: 60 };
export const PORTADA_SEC = 2.4;

// ─── Subtítulos ──────────────────────────────────────────────────────────────

export interface FraseSub { start: number; end: number; words: TranscribedWord[] }

const NO_CIERRA = new Set(
  "el la los las un una unos unas de del al a en y e o u que como por para con sin sobre mi tu su sus nos se si no pero porque cuando donde muy mas es son lo le les me te cada entre hasta desde esta este esa ese ya ni".split(" "),
);

/**
 * Corta el texto en frases de hasta 2 líneas respetando el sentido: corta en
 * pausas y puntuación, y nunca deja colgada una palabra como "de" o "que" (el
 * viejo subtítulo mostraba cosas como "es, él observa").
 */
export function partirSubtitulos(words: TranscribedWord[], maxLetras = 36, maxPalabras = 7): FraseSub[] {
  // 1) Tramos entre pausas o puntuación.
  const tramos: TranscribedWord[][] = [];
  for (const w of words) {
    if (!w.word.trim()) continue;
    const t = tramos[tramos.length - 1];
    const prev = t?.[t.length - 1];
    if (prev && Math.max(w.start - prev.end, w.pausaSec ?? 0) < (t.length === 1 ? 0.9 : 0.45) && !/[.!?…;:]$/.test(prev.word.trim())) t.push(w);
    else tramos.push([w]);
  }
  // 2) Adentro de cada tramo se reparte parejo: minimiza líneas dispares y
  //    penaliza cerrar en un conector. Evita la palabra huérfana del final.
  const out: FraseSub[] = [];
  for (const t of tramos) {
    const n = t.length;
    const acum = [0];
    for (const w of t) acum.push(acum[acum.length - 1] + w.word.trim().length + 1);
    const largo = (a: number, b: number) => acum[b] - acum[a] - 1;
    const ideal = largo(0, n) / Math.max(1, Math.ceil(largo(0, n) / maxLetras), Math.ceil(n / maxPalabras));
    const costo = [0], desde = [0];
    for (let b = 1; b <= n; b++) {
      costo[b] = Infinity;
      for (let a = b - 1; a >= 0 && (b - a === 1 || (b - a <= maxPalabras && largo(a, b) <= maxLetras)); a--) {
        const c = costo[a] + (largo(a, b) - ideal) ** 2 + (b < n && NO_CIERRA.has(normalizar(t[b - 1].word)) ? 400 : 0);
        if (c < costo[b]) { costo[b] = c; desde[b] = a; }
      }
    }
    const partes: FraseSub[] = [];
    for (let b = n; b > 0; b = desde[b]) {
      const ws = t.slice(desde[b], b);
      partes.unshift({ start: ws[0].start, end: ws[ws.length - 1].end, words: ws });
    }
    out.push(...partes);
  }
  // Se queda en pantalla hasta la siguiente si viene pegada: sin parpadeo.
  return out.map((f, i) => {
    const sig = out[i + 1];
    return { ...f, end: sig && sig.start - f.end < 0.7 ? sig.start : f.end + 0.3 };
  });
}

// ─── Diseño "aire" ───────────────────────────────────────────────────────────

/** El detector marca de cejas a mentón: el pelo queda por encima de la caja. */
const PELO = 0.36;
export const ALTO_MIN_TARJETA = 330;

export interface Hueco { top: number; height: number }

/** Coordenada Y del rostro (0-1 del video) → píxeles, con el video en "cover". */
function yEnPantalla(y: number, aspecto: number, W: number, H: number, posY: number): number {
  const altoVideo = Math.max(H, W / aspecto);
  return y * altoVideo - (altoVideo - H) * (posY / 100);
}

/** Espacio libre arriba de la cabeza mientras dura el tramo. null = no se sabe o no entra. */
export function huecoArriba(rostro: Rostro | undefined, desde: number, hasta: number, W = 1080, H = 1920, posY = 30): Hueco | null {
  if (!rostro || rostro.muestras.length === 0) return null;
  const cerca = rostro.muestras.filter((r) => r.t >= desde - 1.5 && r.t <= hasta + 1.5);
  const usar = cerca.length > 0 ? cerca : rostro.muestras;
  const cabeza = Math.min(...usar.map((r) => yEnPantalla(r.y - r.h * PELO, rostro.aspecto, W, H, posY)));
  const height = Math.round(cabeza - SEGURO.aireRostro - SEGURO.arriba);
  return height >= ALTO_MIN_TARJETA ? { top: SEGURO.arriba, height: Math.min(height, 620) } : null;
}

/**
 * Encuadre vertical (0-100) que centra la cara en el panel de abajo. Con el 30%
 * fijo de antes, si la cara estaba baja en el video la pantalla dividida cortaba
 * la boca. null = sin cara detectada.
 */
export function encuadreAuto(rostro: Rostro | undefined, W = 1080, altoPanel = 960): number | null {
  if (!rostro || rostro.muestras.length === 0) return null;
  const altoVideo = W / rostro.aspecto;
  if (altoVideo <= altoPanel + 1) return null;
  const cs = rostro.muestras.map((r) => r.y + r.h * 0.42).sort((a, b) => a - b);
  const c = cs[Math.floor(cs.length / 2)] * altoVideo;
  return Math.round(Math.max(0, Math.min(100, ((c - altoPanel / 2) / (altoVideo - altoPanel)) * 100)));
}

/** Centro (px) del subtítulo con la cara a pantalla completa: debajo de la boca y fuera de la zona que tapa TikTok. */
export function ySubtituloCara(rostro: Rostro | undefined, W = 1080, H = 1920, posY = 30): number {
  const tope = H - SEGURO.abajo;
  if (!rostro || rostro.muestras.length === 0) return tope - 20;
  const ys = rostro.muestras.map((r) => yEnPantalla(r.y + r.h, rostro.aspecto, W, H, posY)).sort((a, b) => a - b);
  return Math.max(H * 0.62, Math.min(tope - 20, ys[Math.floor(ys.length * 0.8)] + 90));
}

/**
 * Director visual del diseño "aire". Explicador con lugar arriba de la cabeza o
 * texto suelto → cara completa; foto, video o explicador sin lugar → dividida.
 * Lo que el usuario eligió por segmento manda.
 */
export function dirigirAire(visuals: TopVisual[] | undefined, rostro: Rostro | undefined, W = 1080, H = 1920, posY = 30): TopVisual[] | undefined {
  return visuals?.map((v) => {
    if (v.pantalla) return v;
    if (v.kind === "kinetic") return { ...v, pantalla: "cara" as const };
    if (v.kind === "explicador" && huecoArriba(rostro, v.atSec, v.atSec + v.durationSec, W, H, posY)) return { ...v, pantalla: "cara" as const };
    return v;
  });
}

// ─── Versiones cortas ────────────────────────────────────────────────────────

export interface VersionCorta { objetivo: number; startSec: number; endSec: number; arranca: string }

const ABRE_BIEN = /^(que|como|por que|cuando|sabian|sabias|ustedes|fijense|mira|si|hoy|esto|nadie|el error|lo que)\b/;
const ABRE_MAL = /^(y|pero|entonces|bueno|o sea|porque|que comparten|en relacion|tambien|ademas|eh)\b/;

/** El mejor tramo continuo cerca de 30, 60 y 90 s: empieza y termina en una pausa y prioriza donde explicás. */
export function sugerirVersiones(t: Pick<TranscriptionResult, "words" | "duration">, visuals: TopVisual[] = [], objetivos = [30, 60, 90]): VersionCorta[] {
  const fr = partirSubtitulos(t.words, 90, 16);
  if (fr.length === 0) return [];
  const cortes = fr.filter((f, i) => i === 0 || f.start - fr[i - 1].words[fr[i - 1].words.length - 1].end >= 0.4);
  const finDe = (f: FraseSub) => f.words[f.words.length - 1].end;
  const out: VersionCorta[] = [];
  for (const obj of objetivos) {
    if (t.duration < obj * 1.25) continue;
    let mejor: (VersionCorta & { p: number }) | null = null;
    for (const ini of cortes) {
      for (const f of fr) {
        const dur = finDe(f) - ini.start;
        if (dur < obj * 0.8 || dur > obj * 1.1) continue;
        const sig = fr[fr.indexOf(f) + 1];
        const pausaFinal = sig ? sig.start - finDe(f) : 1;
        if (pausaFinal < 0.35) continue;
        const txt = normalizar(ini.words.map((w) => w.word).join(" "));
        const explica = visuals.filter((v) => v.kind === "explicador" && v.atSec >= ini.start && v.atSec + v.durationSec <= finDe(f) + 0.5).length;
        const p = explica * 3 + (ABRE_BIEN.test(txt) ? 3 : 0) - (ABRE_MAL.test(txt) ? 4 : 0) + Math.min(1, pausaFinal) - Math.abs(dur - obj) / obj - ini.start / Math.max(1, t.duration);
        if (!mejor || p > mejor.p) mejor = { objetivo: obj, startSec: Math.max(0, +(ini.start - 0.1).toFixed(2)), endSec: +Math.min(t.duration, finDe(f) + 0.3).toFixed(2), arranca: ini.words.map((w) => w.word).join(" ").slice(0, 60), p };
      }
    }
    if (mejor) out.push({ objetivo: mejor.objetivo, startSec: mejor.startSec, endSec: mejor.endSec, arranca: mejor.arranca });
  }
  return out;
}

// ─── Control antes de exportar ───────────────────────────────────────────────

export interface Aviso { nivel: "ok" | "aviso"; texto: string; que?: string }

/** Revisa la línea de tiempo FINAL (con recorte y silencios ya aplicados). */
export function revisarEdicion(rawT: TranscriptionResult, rawA: VideoAnalysis, form: VideoForm): Aviso[] {
  const rec = applyTrim(rawT, rawA, form);
  const { transcription, analysis, duracionSec } = aplicarCortes(rec.transcription, rec.analysis, rec.form, cortesEnVentana(calcularCortes(rawT, form), rec.win));
  const out: Aviso[] = [];
  const vs = [...(analysis.topVisuals ?? [])].sort((a, b) => a.atSec - b.atSec);
  const conPanel = (form.layout ?? "split") !== "single";

  const intro = form.introOutroMode === "intro" || form.introOutroMode === "both";
  const gancho = (form.gancho?.trim() || analysis.title || "").trim();
  if (form.portada === false && !intro) out.push({ nivel: "aviso", texto: "La portada está apagada.", que: "Activala para que la miniatura muestre el gancho." });
  else if (!intro && !gancho) out.push({ nivel: "aviso", texto: "La portada no tiene texto.", que: "Escribí el gancho." });
  else if (gancho.length > 70) out.push({ nivel: "aviso", texto: `El gancho tiene ${gancho.length} letras.`, que: "Con menos de 70 se lee de un vistazo." });
  else out.push({ nivel: "ok", texto: "El primer cuadro no sale vacío" });

  if (conPanel) {
    let cursor = 0, hueco: number | null = null;
    for (const v of vs) { if (v.atSec - cursor > 0.3 && hueco === null) hueco = cursor; cursor = Math.max(cursor, v.atSec + v.durationSec); }
    if (hueco === null && duracionSec - cursor > 0.5) hueco = cursor;
    if (hueco !== null) out.push({ nivel: "aviso", texto: `Hay un hueco sin visual en ${formatSec(hueco)}.`, que: "Agregá un segmento ahí." });
    else out.push({ nivel: "ok", texto: "No quedan huecos en la línea de tiempo" });

    const cortas = vs.filter((v) => v.kind === "explicador" && v.explicador && v.durationSec < DURACION_MIN[v.explicador.tipo] * 0.75);
    if (cortas.length > 0) out.push({ nivel: "aviso", texto: `${cortas.length} explicador(es) duran muy poco para leerse (${cortas.map((v) => formatSec(v.atSec)).join(", ")}).`, que: "Alargalos o sacalos." });
    if (form.layout === "aire") {
      if (!analysis.rostro) out.push({ nivel: "aviso", texto: "No se detectó tu cara.", que: "Las tarjetas van en pantalla dividida para no taparte." });
      else {
        const sin = vs.filter((v) => v.kind === "explicador" && !v.pantalla && !huecoArriba(analysis.rostro, v.atSec, v.atSec + v.durationSec)).length;
        out.push(sin > 0
          ? { nivel: "aviso", texto: `${sin} explicador(es) no entran arriba de tu cabeza.`, que: "Salen en pantalla dividida. Para el próximo video, dejá más aire arriba." }
          : { nivel: "ok", texto: "Ninguna tarjeta te tapa la cara" });
      }
    }
  }
  if (transcription.words.length > 0 && form.subtitleStyle === "none") out.push({ nivel: "aviso", texto: "Va sin subtítulos.", que: "Mucha gente mira sin sonido." });
  if (duracionSec > 95) out.push({ nivel: "aviso", texto: `Dura ${formatSec(duracionSec)}.`, que: "Probá una versión corta." });
  return out;
}
