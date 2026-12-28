import type {
  AssetPlacement,
  TopVisual,
  TranscriptionResult,
  VideoAnalysis,
  VideoEffect,
  VideoForm,
  VoiceOverRange,
} from "./video-types";

// ─── Trim (in / out) ─────────────────────────────────────────────────────────
//
// El usuario elige desde y hasta qué segundo del video original quiere exportar
// (ej. del 20 al 50 → un clip de 30s). Todo lo que está en la línea de tiempo
// —palabras, efectos, visuales del top, assets— viene con timestamps del video
// ORIGINAL, así que hay que recortarlos y correrlos al nuevo cero.
//
// Estas funciones son puras y las usan tanto el preview (Player) como el export
// (Remotion server-side), para que lo que ves sea exactamente lo que se renderiza.

/** Ventana efectiva de trim, ya saneada contra la duración real del video. */
export function getTrimWindow(
  transcription: Pick<TranscriptionResult, "duration">,
  form: Pick<VideoForm, "trimStartSec" | "trimEndSec">,
): { startSec: number; endSec: number; durationSec: number; isTrimmed: boolean } {
  const total = Math.max(0, transcription.duration || 0);
  const rawStart = form.trimStartSec ?? 0;
  const rawEnd = form.trimEndSec ?? total;

  const startSec = Math.max(0, Math.min(rawStart, total));
  // El fin nunca puede quedar antes del inicio: mínimo 1s de clip.
  const endSec = Math.max(startSec + 1, Math.min(rawEnd, total || rawEnd));
  const durationSec = endSec - startSec;

  return {
    startSec,
    endSec,
    durationSec,
    isTrimmed: startSec > 0 || endSec < total,
  };
}

/** Solapamiento de [aStart,aEnd] con la ventana, ya corrido al nuevo cero. */
function clipRange(
  aStart: number,
  aEnd: number,
  win: { startSec: number; endSec: number },
): { start: number; end: number } | null {
  const start = Math.max(aStart, win.startSec);
  const end = Math.min(aEnd, win.endSec);
  if (end <= start) return null;
  return { start: +(start - win.startSec).toFixed(3), end: +(end - win.startSec).toFixed(3) };
}

/**
 * Aplica el trim a la transcripción y al análisis.
 *
 * Devuelve copias nuevas con los timestamps relativos al inicio del clip. Si no
 * hay trim configurado devuelve los objetos originales sin tocar, para no
 * romper la identidad referencial y evitar re-renders del Player.
 */
type TrimmableForm = Pick<VideoForm, "trimStartSec" | "trimEndSec" | "voiceOver" | "voiceOverRanges">;

export function applyTrim<F extends TrimmableForm>(
  transcription: TranscriptionResult,
  analysis: VideoAnalysis,
  form: F,
): { transcription: TranscriptionResult; analysis: VideoAnalysis; form: F; win: ReturnType<typeof getTrimWindow> } {
  const win = getTrimWindow(transcription, form);

  if (!win.isTrimmed) {
    return { transcription, analysis, form, win };
  }

  // Palabras: sólo las que caen dentro, con start/end corridos.
  const words = transcription.words
    .map((w) => {
      const r = clipRange(w.start, w.end, win);
      return r ? { word: w.word, start: r.start, end: r.end } : null;
    })
    .filter((w): w is NonNullable<typeof w> => w !== null);

  const trimmedTranscription: TranscriptionResult = {
    ...transcription,
    words,
    duration: win.durationSec,
    // El texto completo se reconstruye con las palabras que quedaron, así el
    // caption y los análisis posteriores hablan del clip y no del video entero.
    text: words.length > 0 ? words.map((w) => w.word).join(" ").trim() : transcription.text,
  };

  // Efectos puntuales (highlight) tienen start === end: los conservamos si el
  // instante cae dentro de la ventana, sin exigir solapamiento de duración.
  const effects: VideoEffect[] = analysis.effects
    .map((e) => {
      if (e.startSec === e.endSec) {
        if (e.startSec < win.startSec || e.startSec > win.endSec) return null;
        const t = +(e.startSec - win.startSec).toFixed(3);
        return { ...e, startSec: t, endSec: t };
      }
      const r = clipRange(e.startSec, e.endSec, win);
      return r ? { ...e, startSec: r.start, endSec: r.end } : null;
    })
    .filter((e): e is VideoEffect => e !== null);

  const rostro = analysis.rostro && {
    ...analysis.rostro,
    muestras: analysis.rostro.muestras.map((r) => ({ ...r, t: r.t - win.startSec })).filter((r) => r.t >= -1 && r.t <= win.durationSec + 1),
  };

  const topVisuals: TopVisual[] | undefined = analysis.topVisuals
    ?.map((v): TopVisual | null => {
      const r = clipRange(v.atSec, v.atSec + v.durationSec, win);
      if (!r) return null;
      // Si el visual arrancaba antes de la ventana y es un clip de video, hay
      // que avanzar también el punto de entrada del clip.
      const cutFromHead = Math.max(0, win.startSec - v.atSec);
      const trimmed: TopVisual = {
        ...v,
        atSec: r.start,
        durationSec: +(r.end - r.start).toFixed(3),
      };
      if (v.clipOffsetSec !== undefined) {
        trimmed.clipOffsetSec = v.clipOffsetSec + cutFromHead;
      }
      return trimmed;
    })
    .filter((v): v is TopVisual => v !== null);

  const assetPlacements: AssetPlacement[] | undefined = analysis.assetPlacements
    ?.map((p) => {
      const r = clipRange(p.atSec, p.atSec + p.durationSec, win);
      return r ? { ...p, atSec: r.start, durationSec: +(r.end - r.start).toFixed(3) } : null;
    })
    .filter((p): p is AssetPlacement => p !== null);

  const splitScreenAt = analysis.splitScreenAt
    ?.filter((t) => t >= win.startSec && t <= win.endSec)
    .map((t) => +(t - win.startSec).toFixed(3));

  return {
    transcription: trimmedTranscription,
    analysis: { ...analysis, effects, topVisuals, assetPlacements, splitScreenAt, rostro },
    // Los tramos de audio en off también están en tiempos del original.
    form: { ...form, voiceOverRanges: trimVoiceOverRanges(form.voiceOverRanges, win) },
    win,
  };
}

// ─── Audio en off por tramos ─────────────────────────────────────────────────

/**
 * ¿Este segundo del video va en modo audio en off?
 *
 * Si hay tramos definidos mandan ellos; si no, manda el booleano global. Se
 * evalúa por frame en la composición, así el video puede alternar entre split y
 * pantalla completa a lo largo del timeline.
 */
export function isVoiceOverAt(
  sec: number,
  form: Pick<VideoForm, "voiceOver" | "voiceOverRanges">,
): boolean {
  const ranges = form.voiceOverRanges ?? [];
  if (ranges.length > 0) {
    return ranges.some((r) => sec >= r.startSec && sec < r.endSec);
  }
  return form.voiceOver === true;
}

/** Recorta los tramos de audio en off a la ventana de trim y los corre al nuevo cero. */
export function trimVoiceOverRanges(
  ranges: VoiceOverRange[] | undefined,
  win: { startSec: number; endSec: number },
): VoiceOverRange[] | undefined {
  if (!ranges || ranges.length === 0) return ranges;
  return ranges
    .map((r): VoiceOverRange | null => {
      const clipped = clipRange(r.startSec, r.endSec, win);
      return clipped ? { ...r, startSec: clipped.start, endSec: clipped.end } : null;
    })
    .filter((r): r is VoiceOverRange => r !== null);
}

/**
 * Normaliza una lista de tramos: ordena, sanea contra la duración y fusiona los
 * que se solapan o se tocan. Sin esto, dos tramos encimados harían parpadear el
 * layout en el borde.
 */
export function normalizeVoiceOverRanges(
  ranges: VoiceOverRange[],
  totalDurationSec: number,
): VoiceOverRange[] {
  const saneados = ranges
    .map((r) => ({
      ...r,
      startSec: Math.max(0, Math.min(r.startSec, totalDurationSec)),
      endSec: Math.max(0, Math.min(r.endSec, totalDurationSec)),
    }))
    .filter((r) => r.endSec - r.startSec >= 0.5)
    .sort((a, b) => a.startSec - b.startSec);

  const fusionados: VoiceOverRange[] = [];
  for (const r of saneados) {
    const ultimo = fusionados[fusionados.length - 1];
    if (ultimo && r.startSec <= ultimo.endSec) {
      ultimo.endSec = Math.max(ultimo.endSec, r.endSec);
      if (!ultimo.label && r.label) ultimo.label = r.label;
    } else {
      fusionados.push({ ...r });
    }
  }
  return fusionados;
}

/**
 * Propone un tramo nuevo en el hueco más grande que quede libre.
 * Mismo criterio que los segmentos del panel superior.
 */
export function suggestVoiceOverSlot(
  ranges: VoiceOverRange[],
  totalDurationSec: number,
  defaultDurationSec = 10,
): VoiceOverRange {
  const ordenados = normalizeVoiceOverRanges(ranges, totalDurationSec);
  if (ordenados.length === 0) {
    return { startSec: 0, endSec: Math.min(defaultDurationSec, totalDurationSec) };
  }

  let mejor = { startSec: 0, gap: ordenados[0].startSec };
  for (let i = 0; i < ordenados.length - 1; i++) {
    const gap = ordenados[i + 1].startSec - ordenados[i].endSec;
    if (gap > mejor.gap) mejor = { startSec: ordenados[i].endSec, gap };
  }
  const finUltimo = ordenados[ordenados.length - 1].endSec;
  const gapFinal = totalDurationSec - finUltimo;
  if (gapFinal > mejor.gap) mejor = { startSec: finUltimo, gap: gapFinal };

  if (mejor.gap < 0.5) {
    const startSec = Math.max(0, totalDurationSec - defaultDurationSec);
    return { startSec: +startSec.toFixed(2), endSec: totalDurationSec };
  }

  return {
    startSec: +mejor.startSec.toFixed(2),
    endSec: +(mejor.startSec + Math.min(defaultDurationSec, mejor.gap)).toFixed(2),
  };
}

// ─── Pantalla completa por segmento ─────────────────────────────────────────
//
// Cada segmento del panel de arriba puede pedir cómo se ve la pantalla:
// "visual" (el contenido a pantalla completa), "cara" (el speaker a pantalla
// completa) o "dividida" (50/50). Sin valor, manda lo de siempre: el layout
// general y los tramos de audio en off.

/** Segmento del panel de arriba que está en pantalla en este segundo. */
export function visualActivoEn(sec: number, visuals: TopVisual[] | undefined): TopVisual | undefined {
  return (visuals ?? []).find((v) => sec >= v.atSec && sec < v.atSec + v.durationSec);
}

/**
 * Qué layout usar en este segundo. Lo que pidió el segmento manda sobre el
 * resto. En pantalla dividida, "visual" y "cara" NO cambian de layout: se
 * animan dentro del split (ver progresoPantalla), así no hay salto brusco.
 */
export function layoutEn(
  sec: number,
  visuals: TopVisual[] | undefined,
  form: Pick<VideoForm, "layout" | "voiceOver" | "voiceOverRanges">,
): "split" | "single" | "voiceover" {
  // "aire" es pantalla dividida + segmentos "cara" (ver dirigirAire en edicion.ts).
  const base = isVoiceOverAt(sec, form) ? "voiceover" : form.layout === "single" ? "single" : "split";
  const pide = visualActivoEn(sec, visuals)?.pantalla;
  if (!pide) return base;
  if (pide === "dividida") return "split";
  if (base === "split") return "split";
  return pide === "visual" ? "voiceover" : "single";
}

/**
 * 0→1: cuánto ocupa la pantalla completa pedida por los segmentos ("cara" o
 * "visual") en este segundo.
 *
 * La rampa va ADENTRO de la ventana (no antes ni después): así, si un
 * segmento "visual" termina justo donde arranca uno "cara", una animación
 * termina antes de que empiece la otra y nunca se pisan. Segmentos seguidos
 * con el mismo pedido se funden en una sola ventana — sin eso, la pantalla
 * volvería a 50/50 por un instante en cada borde.
 */
export function progresoPantalla(
  sec: number,
  visuals: TopVisual[] | undefined,
  modo: "cara" | "visual",
  rampaSec = 0.3,
): number {
  const ventanas: { ini: number; fin: number }[] = [];
  for (const v of [...(visuals ?? [])].sort((a, b) => a.atSec - b.atSec)) {
    if (v.pantalla !== modo) continue;
    const ult = ventanas[ventanas.length - 1];
    if (ult && v.atSec - ult.fin < 0.05) ult.fin = Math.max(ult.fin, v.atSec + v.durationSec);
    else ventanas.push({ ini: v.atSec, fin: v.atSec + v.durationSec });
  }
  for (const w of ventanas) {
    if (sec < w.ini || sec >= w.fin) continue;
    // Una ventana muy corta usa media duración de rampa a cada lado.
    const r = Math.min(rampaSec, (w.fin - w.ini) / 2);
    if (r <= 0) return 1;
    // Al arrancar el video no hay nada desde donde animar: con rampa, el cuadro 0
    // (la portada en redes) salía a mitad de camino.
    const entrada = w.ini <= 0.05 ? 1 : (sec - w.ini) / r;
    return Math.min(1, entrada, (w.fin - sec) / r);
  }
  return 0;
}

// ─── Segmentos del panel superior ────────────────────────────────────────────

/**
 * Inserta un segmento nuevo manteniendo el orden cronológico.
 * Lo usa el botón "➕ Agregar segmento" del editor de visuales.
 */
export function insertTopVisual(visuals: TopVisual[], nuevo: TopVisual): TopVisual[] {
  return [...visuals, nuevo].sort((a, b) => a.atSec - b.atSec);
}

// ─── Reflow: los segmentos bloqueados quedan quietos, el resto se reacomoda ───
//
// Caso de uso real: el usuario sube 2 videos, les fija a mano "de 0:15 a 0:30"
// y "de 1:00 a 1:20", y los bloquea (🔒). Si después agrega más segmentos —o la
// IA vuelve a proponer una secuencia—, esos dos tienen que quedar exactamente
// donde están. Todo lo demás se estira o se achica para seguir llenando el
// tiempo libre alrededor, sin superponerse nunca con un bloqueado.

const MIN_UNLOCKED_SEC = 0.5; // piso: por debajo de esto un segmento no aporta nada

export function reflowTopVisuals(visuals: TopVisual[], totalDurationSec: number): TopVisual[] {
  if (totalDurationSec <= 0 || visuals.length === 0) return visuals;

  const ordenados = [...visuals].sort((a, b) => a.atSec - b.atSec);

  // Particionamos en corridas: tramos bloqueados (fijos) y corridas de
  // segmentos libres entre ellos, que se reescalan para llenar exactamente el
  // hueco que les queda.
  type Corrida =
    | { tipo: "bloqueado"; visual: TopVisual }
    | { tipo: "libre"; visuales: TopVisual[] };

  const corridas: Corrida[] = [];
  let bufferLibre: TopVisual[] = [];
  for (const v of ordenados) {
    if (v.locked) {
      if (bufferLibre.length > 0) {
        corridas.push({ tipo: "libre", visuales: bufferLibre });
        bufferLibre = [];
      }
      corridas.push({ tipo: "bloqueado", visual: v });
    } else {
      bufferLibre.push(v);
    }
  }
  if (bufferLibre.length > 0) corridas.push({ tipo: "libre", visuales: bufferLibre });

  const resultado: TopVisual[] = [];
  let cursor = 0;

  for (let i = 0; i < corridas.length; i++) {
    const corrida = corridas[i];

    if (corrida.tipo === "bloqueado") {
      resultado.push(corrida.visual);
      cursor = corrida.visual.atSec + corrida.visual.durationSec;
      continue;
    }

    // Hasta dónde llega el espacio libre: el próximo bloqueado, o el final del
    // video si no hay ninguno después.
    const proximoBloqueo = corridas.slice(i + 1).find((c): c is Extract<Corrida, { tipo: "bloqueado" }> => c.tipo === "bloqueado");
    const finLibre = proximoBloqueo ? proximoBloqueo.visual.atSec : totalDurationSec;
    const espacioLibre = Math.max(0, finLibre - cursor);

    // Si no entran todos ni al piso mínimo, se descartan los últimos de la
    // corrida en vez de comprimirlos a cero o superponerlos con el siguiente
    // bloqueado. Caso raro (implica muchísimos segmentos en muy poco hueco).
    // Y si ni siquiera UNO entra al piso, no se coloca ninguno — mejor un hueco
    // sin cubrir (cae al cartel del título) que invadir el próximo bloqueado.
    const cantidadQueEntra = espacioLibre < MIN_UNLOCKED_SEC
      ? 0
      : Math.min(corrida.visuales.length, Math.max(1, Math.floor(espacioLibre / MIN_UNLOCKED_SEC)));
    const usados = corrida.visuales.slice(0, cantidadQueEntra);
    const duracionOriginal = usados.reduce((acc, v) => acc + v.durationSec, 0) || 1;
    const factor = espacioLibre / duracionOriginal;

    let avance = 0;
    for (const v of usados) {
      const restante = espacioLibre - avance;
      if (restante < MIN_UNLOCKED_SEC - 0.001) break; // no queda lugar ni para el piso
      const propuesta = Math.max(MIN_UNLOCKED_SEC, v.durationSec * factor);
      // Nunca se pasa del hueco disponible, aunque el piso o el redondeo empujen para arriba.
      const duracionNueva = +Math.min(propuesta, restante).toFixed(2);
      resultado.push({ ...v, atSec: +(cursor + avance).toFixed(2), durationSec: duracionNueva });
      avance += duracionNueva;
    }

    cursor = finLibre;
  }

  return resultado;
}

/**
 * Propone dónde ubicar un segmento nuevo: en el hueco más grande que haya entre
 * los segmentos existentes, o justo después del último si no hay huecos.
 * Así el botón "agregar" cae en un lugar razonable sin que el usuario calcule.
 */
export function suggestNewSegmentSlot(
  visuals: TopVisual[],
  totalDurationSec: number,
  defaultDurationSec = 4,
): { atSec: number; durationSec: number } {
  if (visuals.length === 0) {
    return { atSec: 0, durationSec: Math.min(defaultDurationSec, totalDurationSec) };
  }

  const ordenados = [...visuals].sort((a, b) => a.atSec - b.atSec);
  let mejor = { atSec: 0, gap: 0 };

  // Hueco antes del primero
  if (ordenados[0].atSec > 0.5) {
    mejor = { atSec: 0, gap: ordenados[0].atSec };
  }

  // Huecos entre segmentos
  for (let i = 0; i < ordenados.length - 1; i++) {
    const finActual = ordenados[i].atSec + ordenados[i].durationSec;
    const gap = ordenados[i + 1].atSec - finActual;
    if (gap > mejor.gap) mejor = { atSec: finActual, gap };
  }

  // Hueco después del último
  const ultimo = ordenados[ordenados.length - 1];
  const finUltimo = ultimo.atSec + ultimo.durationSec;
  const gapFinal = totalDurationSec - finUltimo;
  if (gapFinal > mejor.gap) mejor = { atSec: finUltimo, gap: gapFinal };

  // Sin huecos reales → lo encimamos al final, que el usuario reacomode.
  if (mejor.gap < 0.5) {
    const atSec = Math.max(0, Math.min(finUltimo, Math.max(0, totalDurationSec - defaultDurationSec)));
    return { atSec: +atSec.toFixed(2), durationSec: defaultDurationSec };
  }

  return {
    atSec: +mejor.atSec.toFixed(2),
    durationSec: +Math.min(defaultDurationSec, mejor.gap).toFixed(2),
  };
}

// ─── Formato de tiempo ───────────────────────────────────────────────────────

/** Menos que esto al final del video no se llega a ver. */
export const COLITA_MIN_SEC = 1;

/**
 * Ningún segmento pasa del final. El piso de 2 s por segmento dejaba uno que
 * arrancaba en 39,84 con el video terminando en 39,9: figuraba en el editor, el
 * bot lo cambiaba y en el MP4 no aparecía. Lo que no entra se funde con el anterior.
 */
export function sinColita<S extends { atSec: number; durationSec: number; text?: string }>(segmentos: S[], total: number): S[] {
  if (!(total > 0)) return segmentos;
  const r: S[] = [];
  for (const s of [...segmentos].sort((a, b) => a.atSec - b.atSec)) {
    const queda = total - s.atSec;
    const previo = r[r.length - 1];
    if (previo && queda < COLITA_MIN_SEC) {
      previo.durationSec = +(total - previo.atSec).toFixed(2);
      if (s.text) previo.text = `${previo.text ?? ""} ${s.text}`.trim();
    } else {
      r.push({ ...s, durationSec: +Math.min(s.durationSec, queda).toFixed(2) });
    }
  }
  return r;
}

/** 95.4 → "1:35" · para mostrar tiempos en la UI. */
export function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Acepta "1:35", "95", "95.4" → 95.4 · devuelve null si no parsea. */
export function parseTime(input: string): number | null {
  const t = input.trim();
  if (!t) return null;
  if (t.includes(":")) {
    const [m, s] = t.split(":");
    const min = parseFloat(m);
    const seg = parseFloat(s);
    if (Number.isNaN(min) || Number.isNaN(seg)) return null;
    return min * 60 + seg;
  }
  const n = parseFloat(t);
  return Number.isNaN(n) ? null : n;
}

// ─── Quitar silencios y muletillas (jump cuts) ──────────────────────────────
//
// El recorte in/out saca UN tramo continuo. Esto saca varios pedazos del medio:
// las pausas largas entre frases y las muletillas ("eh", "mmm") que Whisper
// haya transcripto. Lo que queda se pega de corrido (jump cut), que es el
// ritmo estándar de video corto.
//
// Los cortes se DERIVAN de la transcripción + el form (no se guardan), así
// preview y export calculan exactamente lo mismo. Se aplican DESPUÉS del
// recorte in/out, sobre la línea de tiempo ya corrida al nuevo cero.
//
// Ojo con una limitación de Whisper: suele "limpiar" las muletillas y no las
// escribe. Cuando pasa, igual quedan como un hueco entre palabras, y si el
// hueco es más largo que la pausa mínima, se corta como silencio.

export type MotivoCorte = "silencio" | "muletilla";
export interface Corte {
  startSec: number;
  endSec: number;
  motivo: MotivoCorte;
}

/** Un pedazo que se conserva: [desdeSec, hastaSec) de la entrada → arranca en salidaSec del video final. */
export interface Tramo {
  desdeSec: number;
  hastaSec: number;
  salidaSec: number;
}

// Sólo sonidos de relleno puros. "este", "bueno", "o sea" también son palabras
// con significado: cortarlas a ciegas rompe frases, así que no están.
const MULETILLAS = new Set([
  "eh", "ehh", "eeh", "ehm", "em", "emm", "mm", "mmm", "hmm", "mhm",
  "um", "umm", "uh", "uhm", "ah", "ahh",
]);
/** Aire que se deja pegado a la voz a cada lado del corte, para que no suene mordido. */
export const PAUSA_AIRE_SEC = 0.15;
/** Un corte más corto que esto no se nota y sólo agrega un salto de imagen. */
const CORTE_MIN_SEC = 0.25;
export const SILENCIO_MIN_DEFAULT_SEC = 0.6;

export function esMuletilla(palabra: string): boolean {
  const limpia = palabra
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]/g, "");
  return limpia.length > 0 && MULETILLAS.has(limpia);
}

function fusionarCortes(cortes: Corte[], total: number): Corte[] {
  const saneados = cortes
    .map((c) => ({ ...c, startSec: Math.max(0, c.startSec), endSec: Math.min(total, c.endSec) }))
    .filter((c) => c.endSec - c.startSec >= CORTE_MIN_SEC)
    .sort((a, b) => a.startSec - b.startSec);
  const out: Corte[] = [];
  for (const c of saneados) {
    const ultimo = out[out.length - 1];
    if (ultimo && c.startSec <= ultimo.endSec) {
      ultimo.endSec = Math.max(ultimo.endSec, c.endSec);
      if (c.motivo === "muletilla") ultimo.motivo = "muletilla";
    } else {
      out.push({ ...c });
    }
  }
  return out.map((c) => ({ ...c, startSec: +c.startSec.toFixed(3), endSec: +c.endSec.toFixed(3) }));
}

/**
 * Qué pedazos se sacan, en segundos del video ORIGINAL.
 * Vacío si la opción está apagada o no hay palabras con timestamps.
 */
export function calcularCortes(
  transcription: Pick<TranscriptionResult, "words" | "duration" | "silencios">,
  form: Pick<VideoForm, "quitarSilencios" | "silencioMinSec">,
): Corte[] {
  if (!form.quitarSilencios) return [];
  const total = Math.max(0, transcription.duration || 0);
  const palabras = [...(transcription.words ?? [])].sort((a, b) => a.start - b.start);
  if (palabras.length === 0 || total === 0) return [];

  const minPausa = Math.max(0.2, form.silencioMinSec ?? SILENCIO_MIN_DEFAULT_SEC);
  const habladas = palabras.filter((w) => !esMuletilla(w.word));
  const muletillas = palabras.filter((w) => esMuletilla(w.word));
  if (habladas.length === 0) return [];

  const cortes: Corte[] = [];
  const contieneMuletilla = (desde: number, hasta: number) =>
    muletillas.some((mu) => mu.start >= desde - 0.01 && mu.end <= hasta + 0.01);

  // Silencio al principio y al final del video.
  if (habladas[0].start >= minPausa) {
    cortes.push({ startSec: 0, endSec: habladas[0].start - PAUSA_AIRE_SEC, motivo: contieneMuletilla(0, habladas[0].start) ? "muletilla" : "silencio" });
  }
  const ultima = habladas[habladas.length - 1];
  if (total - ultima.end >= minPausa) {
    cortes.push({ startSec: ultima.end + PAUSA_AIRE_SEC, endSec: total, motivo: contieneMuletilla(ultima.end, total) ? "muletilla" : "silencio" });
  }

  // Pausas entre palabras. Si en el medio hay una muletilla, el hueco entre
  // las palabras "de verdad" la incluye, así que se va con la pausa.
  for (let i = 0; i < habladas.length - 1; i++) {
    const fin = habladas[i].end;
    const sig = habladas[i + 1].start;
    if (sig - fin >= minPausa) {
      cortes.push({
        startSec: fin + PAUSA_AIRE_SEC,
        endSec: sig - PAUSA_AIRE_SEC,
        motivo: contieneMuletilla(fin, sig) ? "muletilla" : "silencio",
      });
    }
  }

  // Muletillas pegadas a la voz (sin pausa larga alrededor): se saca sólo el sonido.
  for (const mu of muletillas) {
    cortes.push({ startSec: mu.start, endSec: mu.end, motivo: "muletilla" });
  }

  // Silencios medidos en el audio: atrapan las pausas que Whisper tapó
  // estirando una palabra. El audio es la verdad sobre "acá no suena nada";
  // el umbral ya es adaptativo al volumen de este video (loudnorm).
  for (const s of transcription.silencios ?? []) {
    if (s.endSec - s.startSec < minPausa) continue;
    const desde = s.startSec <= 0.01 ? 0 : s.startSec + PAUSA_AIRE_SEC;
    const hasta = s.endSec >= total - 0.01 ? total : s.endSec - PAUSA_AIRE_SEC;
    cortes.push({ startSec: desde, endSec: hasta, motivo: contieneMuletilla(s.startSec, s.endSec) ? "muletilla" : "silencio" });
  }

  return fusionarCortes(cortes, total);
}

/** Pasa los cortes al tiempo de la ventana de trim (recortados y corridos al nuevo cero). */
export function cortesEnVentana(cortes: Corte[], win: { startSec: number; endSec: number }): Corte[] {
  return fusionarCortes(
    cortes
      .map((c) => ({ ...c, startSec: Math.max(c.startSec, win.startSec) - win.startSec, endSec: Math.min(c.endSec, win.endSec) - win.startSec }))
      .filter((c) => c.endSec > c.startSec),
    win.endSec - win.startSec,
  );
}

/** Lo que queda entre cortes, con dónde arranca cada pedazo en el video final. */
export function tramosConservados(cortes: Corte[], duracionSec: number): Tramo[] {
  const tramos: Tramo[] = [];
  let cursor = 0;
  let salida = 0;
  for (const c of cortes) {
    if (c.startSec > cursor) {
      tramos.push({ desdeSec: cursor, hastaSec: c.startSec, salidaSec: +salida.toFixed(3) });
      salida += c.startSec - cursor;
    }
    cursor = Math.max(cursor, c.endSec);
  }
  if (duracionSec > cursor) tramos.push({ desdeSec: cursor, hastaSec: duracionSec, salidaSec: +salida.toFixed(3) });
  return tramos;
}

/** Al revés que mapearTiempo: segundo del video final → segundo de entrada. */
export function tiempoOriginal(t: number, tramos: Tramo[]): number {
  for (const tr of tramos) if (t < tr.salidaSec + (tr.hastaSec - tr.desdeSec)) return tr.desdeSec + Math.max(0, t - tr.salidaSec);
  return tramos[tramos.length - 1]?.hastaSec ?? t;
}

/** Segundo de entrada → segundo del video final. Un instante dentro de un corte colapsa al punto de pegado. */
export function mapearTiempo(t: number, tramos: Tramo[]): number {
  if (tramos.length === 0) return 0;
  for (const tr of tramos) {
    if (t < tr.desdeSec) return tr.salidaSec;               // cae en un corte (o antes del primero)
    if (t <= tr.hastaSec) return +(tr.salidaSec + (t - tr.desdeSec)).toFixed(3);
  }
  const ult = tramos[tramos.length - 1];
  return +(ult.salidaSec + (ult.hastaSec - ult.desdeSec)).toFixed(3);
}

/** Un segmento del panel de arriba que quedó más corto que esto parpadea: se funde con el anterior. */
const VISUAL_MIN_TRAS_CORTE_SEC = 0.6;

/**
 * Aplica los cortes (ya en tiempo de la ventana) a transcripción, análisis y
 * form. Devuelve también los tramos, que la composición usa para armar el
 * video y el audio del speaker a pedazos.
 */
export function aplicarCortes<F extends Pick<VideoForm, "voiceOverRanges">>(
  transcription: TranscriptionResult,
  analysis: VideoAnalysis,
  form: F,
  cortes: Corte[],
): { transcription: TranscriptionResult; analysis: VideoAnalysis; form: F; tramos: Tramo[]; duracionSec: number } {
  const duracion = transcription.duration;
  const tramos = tramosConservados(cortes, duracion);
  if (cortes.length === 0) {
    return { transcription, analysis, form, tramos, duracionSec: duracion };
  }
  const final = tramos.reduce((a, t) => a + (t.hastaSec - t.desdeSec), 0);
  const m = (t: number) => mapearTiempo(t, tramos);
  // Sólo desaparece del subtítulo la palabra que quedó ENTERA adentro de un
  // corte (las muletillas). Una palabra que Whisper estiró sobre una pausa
  // cortada por el audio se conserva, con su final pegado al corte.
  const enteraEnCorte = (s: number, e: number) => cortes.some((c) => s >= c.startSec - 0.01 && e <= c.endSec + 0.01);

  const words = transcription.words
    .filter((w) => !enteraEnCorte(w.start, w.end))
    .map((w, i, todas) => {
      const pausa = i > 0 ? w.start - todas[i - 1].end : 0;
      return { ...w, start: m(w.start), end: m(w.end), ...(pausa >= 0.45 ? { pausaSec: +pausa.toFixed(2) } : {}) };
    })
    .filter((w) => w.end > w.start);

  const effects: VideoEffect[] = analysis.effects
    .map((e): VideoEffect | null => {
      if (e.startSec === e.endSec) {
        const t = m(e.startSec);
        return { ...e, startSec: t, endSec: t };
      }
      const s = m(e.startSec);
      const f = m(e.endSec);
      return f - s >= 0.05 ? { ...e, startSec: s, endSec: f } : null;
    })
    .filter((e): e is VideoEffect => e !== null);

  let topVisuals: TopVisual[] | undefined;
  if (analysis.topVisuals) {
    const mapeados = [...analysis.topVisuals]
      .sort((a, b) => a.atSec - b.atSec)
      .map((v) => {
        const s = m(v.atSec);
        const f = m(v.atSec + v.durationSec);
        return { ...v, atSec: s, durationSec: +(f - s).toFixed(3) };
      })
      .filter((v) => v.durationSec > 0.001);
    // Los que quedaron cortitos (eran casi todo silencio) se funden con el anterior.
    const fundidos: TopVisual[] = [];
    for (const v of mapeados) {
      const prev = fundidos[fundidos.length - 1];
      if (v.durationSec < VISUAL_MIN_TRAS_CORTE_SEC && prev) {
        prev.durationSec = +(v.atSec + v.durationSec - prev.atSec).toFixed(3);
      } else {
        fundidos.push({ ...v });
      }
    }
    topVisuals = fundidos;
  }

  const assetPlacements: AssetPlacement[] | undefined = analysis.assetPlacements
    ?.map((p) => {
      const s = m(p.atSec);
      const f = m(p.atSec + p.durationSec);
      return { ...p, atSec: s, durationSec: +(f - s).toFixed(3) };
    })
    .filter((p) => p.durationSec >= 0.3);

  const splitScreenAt = analysis.splitScreenAt?.map(m);
  const rostro = analysis.rostro && { ...analysis.rostro, muestras: analysis.rostro.muestras.map((r) => ({ ...r, t: m(r.t) })) };

  const voiceOverRanges = form.voiceOverRanges
    ?.map((r) => ({ ...r, startSec: m(r.startSec), endSec: m(r.endSec) }))
    .filter((r) => r.endSec - r.startSec >= 0.3);

  return {
    transcription: {
      ...transcription,
      words,
      duration: +final.toFixed(3),
      text: words.length > 0 ? words.map((w) => w.word).join(" ").trim() : transcription.text,
    },
    analysis: { ...analysis, effects, topVisuals, assetPlacements, splitScreenAt, rostro },
    form: { ...form, voiceOverRanges },
    tramos,
    duracionSec: +final.toFixed(3),
  };
}

/**
 * Duración final del video: ventana de trim menos lo que sacan los cortes.
 * La usan Root.tsx (export) y el Player (preview), así duran lo mismo.
 */
export function getDuracionFinal(
  transcription: Pick<TranscriptionResult, "words" | "duration" | "silencios">,
  form: Pick<VideoForm, "trimStartSec" | "trimEndSec" | "quitarSilencios" | "silencioMinSec">,
): { durationSec: number; cortes: Corte[]; ahorroSec: number } {
  const win = getTrimWindow(transcription, form);
  const cortes = cortesEnVentana(calcularCortes(transcription, form), win);
  const ahorro = cortes.reduce((a, c) => a + (c.endSec - c.startSec), 0);
  return { durationSec: Math.max(1, +(win.durationSec - ahorro).toFixed(3)), cortes, ahorroSec: +ahorro.toFixed(3) };
}
