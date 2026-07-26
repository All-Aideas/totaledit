import type {
  AssetPlacement,
  TopVisual,
  TranscriptionResult,
  VideoAnalysis,
  VideoEffect,
  VideoForm,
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
export function applyTrim(
  transcription: TranscriptionResult,
  analysis: VideoAnalysis,
  form: Pick<VideoForm, "trimStartSec" | "trimEndSec">,
): { transcription: TranscriptionResult; analysis: VideoAnalysis; win: ReturnType<typeof getTrimWindow> } {
  const win = getTrimWindow(transcription, form);

  if (!win.isTrimmed) {
    return { transcription, analysis, win };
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
    win,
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
