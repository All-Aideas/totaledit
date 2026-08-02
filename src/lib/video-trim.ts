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
    analysis: { ...analysis, effects, topVisuals, assetPlacements, splitScreenAt },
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
