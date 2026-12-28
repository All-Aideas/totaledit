"use client";

import { useMemo, useState } from "react";
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  Img,
  OffthreadVideo,
  Audio,
  interpolate,
  spring,
  Sequence,
  Loop,
  getRemotionEnvironment,
} from "remotion";
import { Gif } from "@remotion/gif";
import { FUENTE, useFuente } from "./tipografia";
import { BRAND } from "../../lib/brand";
import { aplicarCortes, applyTrim, calcularCortes, cortesEnVentana, layoutEn, progresoPantalla, type Tramo } from "../../lib/video-trim";

import { dirigirAire, encuadreAuto, huecoArriba, partirSubtitulos, PORTADA_SEC, SEGURO, ySubtituloCara, type Hueco } from "../../lib/edicion";
import { visualActivoEn } from "../../lib/video-trim";
import { ExplicadorVista } from "./Explicadores";
import { Escena3DVista } from "./Escena3D";
import { nivelesDe, tablaAces, tablaColor } from "../../lib/acabado";
import { camaraDe, camaraImagen, capasTransicion, TRANSICION_SEC, transicionDe } from "../../lib/movimiento";

import type {
  TranscriptionResult,
  VideoAnalysis,
  VideoForm,
  AssetKind,
  TopVisual,
  ColorPalette,
  CustomPaletteColors,
  ColorFilter,
} from "../../lib/video-types";

// ─── Paletas ───────────────────────────────────────────────────────────────
// Devuelve los 3 colores clave (primary, primaryDark, navy) según la paleta
// elegida en el form. "allAideas" mantiene el brand original; el resto son
// presets para variar el look sin tocar el brand kit.

function getPaletteColors(palette?: ColorPalette, custom?: CustomPaletteColors): { primary: string; primaryDark: string; navy: string } {
  switch (palette ?? "allAideas") {
    case "bw":
      return { primary: "#FFFFFF", primaryDark: "#A0A0A0", navy: "#0E0E0E" };
    case "vibrant":
      return { primary: "#FF3D71", primaryDark: "#9C27B0", navy: "#1A237E" };
    case "pastel":
      return { primary: "#F4978E", primaryDark: "#F08080", navy: "#7A8FB1" };
    case "custom":
      return {
        primary: custom?.primary ?? BRAND.colors.primary,
        primaryDark: custom?.primaryDark ?? BRAND.colors.primaryDark,
        navy: custom?.navy ?? BRAND.colors.navy,
      };
    case "allAideas":
    default:
      return {
        primary: BRAND.colors.primary,
        primaryDark: BRAND.colors.primaryDark,
        navy: BRAND.colors.navy,
      };
  }
}

/**
 * Detecta GIFs por URL. Sirve para imágenes que no pasan por `extraAssets` y
 * por lo tanto no tienen un `kind` declarado (fotos de Unsplash, imágenes IA,
 * o cualquier URL remota que el usuario pegue).
 */
function isGifUrl(url: string): boolean {
  return /\.gif($|\?)/i.test(url) || url.startsWith("data:image/gif");
}

/**
 * Monta el video o el audio del speaker respetando los cortes de silencios y
 * muletillas: un <Sequence> por tramo conservado, cada uno arrancando en su
 * punto del original (jump cut). Sin cortes renderiza un solo elemento, igual
 * que antes de que existiera esta función.
 *
 * Los frames de cada tramo se calculan encadenados (el fin de uno es el inicio
 * del siguiente) para que el redondeo nunca deje un frame negro entre tramos.
 */
function PorTramos({
  tramos,
  videoStartFrom,
  children,
}: {
  tramos?: Tramo[];
  videoStartFrom: number;
  children: (startFrom: number, duracionFrames?: number) => React.ReactNode;
}) {
  const { fps, durationInFrames } = useVideoConfig();
  const hayCortes = !!tramos && (tramos.length > 1 || (tramos.length === 1 && tramos[0].desdeSec > 0));
  if (!hayCortes) return <>{children(videoStartFrom)}</>;
  return (
    <>
      {tramos.map((t, i) => {
        const desde = Math.round(t.salidaSec * fps);
        const hasta = i < tramos.length - 1 ? Math.round(tramos[i + 1].salidaSec * fps) : durationInFrames;
        const dur = Math.max(1, hasta - desde);
        return (
          <Sequence key={i} from={desde} durationInFrames={dur} layout="none">
            {children(videoStartFrom + Math.round(t.desdeSec * fps), dur)}
          </Sequence>
        );
      })}
    </>
  );
}

/** Fundido de 2 frames en cada borde de un tramo de audio: evita el "clic" del jump cut. */
function fundidoDeTramo(f: number, dur: number): number {
  if (dur <= 5) return 1;
  return interpolate(f, [0, 2, dur - 2, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

/**
 * Reproduce un clip dentro de su tramo de la línea de tiempo.
 *
 * El `<Sequence from={fromFrame}>` NO es opcional: sin él, `<OffthreadVideo>`
 * lee el frame absoluto de la composición. Un clip ubicado en el segundo 30
 * intentaba mostrar el segundo 30 DEL CLIP — que muchas veces ni existe — y
 * quedaba congelado en su último frame. Ese era el motivo de que los videos se
 * vieran quietos en el preview.
 *
 * Con la Sequence, el clip arranca en su segundo 0 cuando arranca el segmento.
 * Y si además dura menos que el tramo, `<Loop>` lo repite en vez de congelarlo.
 */
function ClipConLoop({
  src, fromFrame, slotFrames, clipDurationSec, startFromFrames, style,
}: {
  src: string;
  fromFrame: number;
  slotFrames: number;
  clipDurationSec?: number;
  startFromFrames: number;
  style: React.CSSProperties;
}) {
  const { fps } = useVideoConfig();
  // En el preview, un clip que el navegador no puede abrir no puede tirar abajo
  // todo el editor: queda un cartel y el resto del video sigue. En el export el
  // error se deja pasar, para que se vea.
  const [roto, setRoto] = useState(false);
  const cuidar = getRemotionEnvironment().isRendering ? undefined : (e: Error) => { console.warn("[ClipConLoop] no se pudo reproducir", src, e.message); if (/Code \d/.test(e.message)) setRoto(true); };
  if (roto) return <div style={{ ...style, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 40, fontWeight: 700, textAlign: "center", padding: 60 }}>Este clip no abre. Elegí otro en 🔎 Buscar.</div>;
  const video = (
    <OffthreadVideo src={src} muted volume={0} startFrom={startFromFrames} style={style} onError={cuidar} />
  );

  // Cuántos frames del clip quedan disponibles después del recorte de entrada.
  const utiles = clipDurationSec ? Math.round(clipDurationSec * fps - startFromFrames) : 0;
  const necesitaLoop = utiles > 0 && utiles < slotFrames;

  return (
    <Sequence from={fromFrame} durationInFrames={slotFrames} layout="none">
      {necesitaLoop ? <Loop durationInFrames={utiles}>{video}</Loop> : video}
    </Sequence>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface VideoCompositionProps {
  videoUrl: string;
  transcription: TranscriptionResult;
  analysis: VideoAnalysis;
  form: VideoForm;
  // Mapa id → { url, kind, durationSec? } para imágenes/videos extra
  extraAssets?: Record<string, { url: string; kind: AssetKind; durationSec?: number }>;
  // URL de la pista de música de fondo (opcional). Se sirve desde el tmpServer.
  musicUrl?: string;
}

// ─── Subtitle word ────────────────────────────────────────────────────────────

function SubtitleWord({
  word, startFrame, isActive, accentColor,
}: { word: string; startFrame: number; endFrame: number; isActive: boolean; accentColor: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const opacity = interpolate(frame, [startFrame, startFrame + 3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const scale = spring({ frame: frame - startFrame, fps, config: { damping: 12, stiffness: 200 } });

  return (
    <span style={{
      display: "inline-block",
      opacity,
      transform: `scale(${interpolate(scale, [0, 1], [0.8, 1])})`,
      color: isActive ? accentColor : BRAND.colors.white,
      fontWeight: isActive ? 900 : 700,
      fontSize: isActive ? 52 : 46,
      textShadow: "0 2px 12px rgba(0,0,0,0.8)",
      margin: "0 6px",
      transition: "color 0.1s",
    }}>
      {word}
    </span>
  );
}

// ─── Subtitles layer ──────────────────────────────────────────────────────────

/**
 * Posición "custom" de los subtítulos (0-100 % del ALTO) → píxeles.
 *
 * Antes era `paddingTop: "${y}%"`, y en CSS el porcentaje de un padding se
 * calcula sobre el ANCHO del contenedor, no el alto: en un video vertical
 * 1080x1920, "80%" quedaba en 864px (el 45% de la pantalla). Por eso
 * "abajo" nunca bajaba. Tope en 85%: más abajo el texto se sale del cuadro.
 */
function subtituloYpx(yPercent: number | undefined, height: number): number {
  const y = Math.max(0, Math.min(85, yPercent ?? 80));
  return Math.round((y / 100) * height);
}

function SubtitlesLayer({
  transcription,
  position,
  yPercent,
  accentColor,
}: {
  transcription: TranscriptionResult;
  position: "top" | "middle" | "bottom" | "custom";
  yPercent?: number;
  accentColor: string;
}) {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const currentSec = frame / fps;

  const activeIdx = transcription.words.findIndex(
    (w) => currentSec >= w.start && currentSec <= w.end
  );

  const windowStart = Math.max(0, activeIdx - 2);
  const windowEnd = Math.min(transcription.words.length - 1, activeIdx + 4);
  const visibleWords = transcription.words.slice(windowStart, windowEnd + 1);

  if (activeIdx < 0 && currentSec > 0.5) return null;

  const positionStyles: React.CSSProperties = (() => {
    switch (position) {
      case "top":
        return { justifyContent: "flex-start", alignItems: "center", paddingTop: 120 };
      case "middle":
        return { justifyContent: "center", alignItems: "center" };
      case "custom":
        return { justifyContent: "flex-start", alignItems: "center", paddingTop: subtituloYpx(yPercent, height) };
      case "bottom":
      default:
        return { justifyContent: "flex-end", alignItems: "center", paddingBottom: 120 };
    }
  })();

  return (
    <AbsoluteFill style={{ ...positionStyles, pointerEvents: "none", zIndex: 10 }}>
      <div style={{
        maxWidth: "85%",
        textAlign: "center",
        lineHeight: 1.3,
        background: "rgba(0,0,0,0.55)",
        borderRadius: 16,
        padding: "12px 24px",
      }}>
        {visibleWords.map((w, i) => (
          <SubtitleWord
            key={windowStart + i}
            word={w.word}
            startFrame={Math.round(w.start * fps)}
            endFrame={Math.round(w.end * fps)}
            isActive={windowStart + i === activeIdx}
            accentColor={accentColor}
          />
        ))}
      </div>
    </AbsoluteFill>
  );
}

// ─── Highlighted subtitles (estilo Opus Clip / Captions.ai) ──────────────────
// Agrupa palabras en frases cortas (5–7 palabras o hasta corte por puntuación),
// detecta la "keyword" de cada frase (palabra más larga no-stopword) y la pinta
// con fontSize mayor + accentColor + un bounce sutil. Sólo se muestra la frase
// activa al segundo actual.

const ES_STOPWORDS = new Set([
  "el","la","los","las","un","una","unos","unas","de","del","al","a","en","y","o","u","que","como","mas","más",
  "es","son","ser","esta","está","este","estos","estas","ese","esa","eso","esto","por","para","con","sin","sobre",
  "yo","tu","tú","el","él","ella","nosotros","ustedes","ellos","ellas","mi","mis","tus","su","sus","nuestro",
  "lo","le","les","me","te","se","si","sí","no","ni","pero","porque","cuando","donde","ya","muy","tan","todo","todos",
]);

interface HighlightedPhrase {
  start: number;     // sec
  end: number;       // sec
  words: { text: string; isKeyword: boolean }[];
}

function buildHighlightedPhrases(words: TranscriptionResult["words"]): HighlightedPhrase[] {
  const phrases: HighlightedPhrase[] = [];
  let bucket: TranscriptionResult["words"] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    // Score keyword: longer + non-stopword wins. Tie-break: earlier word.
    let bestIdx = 0;
    let bestScore = -1;
    for (let i = 0; i < bucket.length; i++) {
      const raw = bucket[i].word.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
      if (!raw) continue;
      const isStop = ES_STOPWORDS.has(raw);
      const score = (isStop ? 0 : raw.length) + raw.length * 0.1;
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    phrases.push({
      start: bucket[0].start,
      end: bucket[bucket.length - 1].end,
      words: bucket.map((w, i) => ({ text: w.word, isKeyword: i === bestIdx })),
    });
    bucket = [];
  };

  for (const w of words) {
    bucket.push(w);
    const endsSentence = /[.!?…]$/.test(w.word.trim());
    if (endsSentence || bucket.length >= 6) flush();
  }
  flush();
  return phrases;
}

function HighlightedSubtitlesLayer({
  transcription,
  position,
  yPercent,
  accentColor,
}: {
  transcription: TranscriptionResult;
  position: "top" | "middle" | "bottom" | "custom";
  yPercent?: number;
  accentColor: string;
}) {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const currentSec = frame / fps;

  // Memo via module-level wouldn't work because input depends on transcription.
  // Cheap to recompute per render: small N.
  const phrases = buildHighlightedPhrases(transcription.words);
  const active = phrases.find((p) => currentSec >= p.start && currentSec <= p.end);
  if (!active) return null;

  const positionStyles: React.CSSProperties = (() => {
    switch (position) {
      case "top":    return { justifyContent: "flex-start", alignItems: "center", paddingTop: 120 };
      case "middle": return { justifyContent: "center", alignItems: "center" };
      case "custom":
        return { justifyContent: "flex-start", alignItems: "center", paddingTop: subtituloYpx(yPercent, height) };
      case "bottom":
      default:       return { justifyContent: "flex-end", alignItems: "center", paddingBottom: 120 };
    }
  })();

  const phraseStartFrame = Math.round(active.start * fps);
  const enter = spring({
    frame: frame - phraseStartFrame,
    fps,
    config: { damping: 14, stiffness: 220 },
  });
  const enterScale = interpolate(enter, [0, 1], [0.85, 1]);
  const enterOpacity = interpolate(enter, [0, 1], [0, 1]);

  return (
    <AbsoluteFill style={{ ...positionStyles, pointerEvents: "none", zIndex: 10 }}>
      <div
        style={{
          maxWidth: "85%",
          textAlign: "center",
          lineHeight: 1.15,
          padding: "16px 28px",
          background: "rgba(0,0,0,0.62)",
          borderRadius: 18,
          opacity: enterOpacity,
          transform: `scale(${enterScale})`,
        }}
      >
        {active.words.map((w, i) => {
          if (!w.isKeyword) {
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  margin: "0 6px",
                  fontSize: 56,
                  fontWeight: 800,
                  color: BRAND.colors.white,
                  textShadow: "0 2px 12px rgba(0,0,0,0.85)",
                  textTransform: "uppercase",
                  letterSpacing: -0.5,
                }}
              >
                {w.text}
              </span>
            );
          }
          // Keyword: bouncy + bigger + paleta primary
          const keyBounce = spring({
            frame: frame - phraseStartFrame - 3,
            fps,
            config: { damping: 8, stiffness: 260 },
          });
          const keyScale = interpolate(keyBounce, [0, 1], [0.6, 1.08]);
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                margin: "0 8px",
                fontSize: 88,
                fontWeight: 900,
                color: accentColor,
                textShadow: `0 0 18px ${accentColor}80, 0 2px 14px rgba(0,0,0,0.85)`,
                textTransform: "uppercase",
                letterSpacing: -1,
                transform: `scale(${keyScale})`,
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

// ─── Subtítulos por frases ───────────────────────────────────────────────────
// Una frase entera, quieta, cortada por sentido (partirSubtitulos). La palabra
// que está sonando cambia de color y nada más: no salta ni cambia de tamaño.

function FrasesSubtitulos({ transcription, centroY, accentColor }: { transcription: TranscriptionResult; centroY: number; accentColor: string }) {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const sec = frame / fps;
  const lista = useMemo(() => partirSubtitulos(transcription.words), [transcription.words]);
  const activa = lista.find((f) => sec >= f.start - 0.04 && sec < f.end - 0.04);
  if (!activa) return null;
  // Al medio de la zona libre: los botones de TikTok tapan la derecha.
  const vertical = width < 1400;
  const lateral = vertical ? 110 : 260;
  return (
    <div style={{ position: "absolute", left: lateral, right: lateral, top: centroY, transform: "translateY(-50%)", textAlign: "center", zIndex: 10, pointerEvents: "none", textWrap: "balance" }}>
      {activa.words.map((w, i) => (
        <span key={i} style={{
          fontSize: 62, lineHeight: 1.16, fontWeight: 800, letterSpacing: -0.5,
          color: sec >= w.start - 0.04 && sec < Math.max(w.end, activa.words[i + 1]?.start ?? w.end) - 0.04 ? accentColor : BRAND.colors.white,
          // Contorno + sombra: se lee sobre cualquier fondo sin una caja negra.
          WebkitTextStroke: "10px rgba(8,10,14,0.92)", paintOrder: "stroke fill", textShadow: "0 6px 20px rgba(0,0,0,0.55)",
        }}>{w.word.trim()}{i < activa.words.length - 1 ? " " : ""}</span>
      ))}
    </div>
  );
}

// ─── Portada ─────────────────────────────────────────────────────────────────
// Las redes toman el primer cuadro como miniatura. Antes el panel de arriba
// arrancaba con las letras en opacidad 0: portada vacía en todos los videos.
// El gancho está dibujado ENTERO desde el cuadro 0 y recién después se va.

// La misma pieza sirve, en "aire", para la frase clave de un momento importante:
// ahí sí entra y sale con animación (entra = true).

function PortadaLayer({ texto, hueco, primary, primaryDark, navy, desdeSec = 0, durSec = PORTADA_SEC, entra = false }: { texto: string; hueco: Hueco | null; primary: string; primaryDark: string; navy: string; desdeSec?: number; durSec?: number; entra?: boolean }) {
  const frameAbs = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const frame = frameAbs - Math.round(desdeSec * fps);
  const fin = durSec * fps;
  if (frame < 0 || frame >= fin) return null;
  const aparece = entra ? spring({ frame, fps, config: { damping: 18, stiffness: 170 } }) : 1;
  const opacity = aparece * interpolate(frame, [fin - 7, fin], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const caja = hueco ? { left: 60, right: 60, top: hueco.top, height: hueco.height } : { left: 0, right: 0, top: 0, height: height / 2 };
  const ancho = width - (hueco ? 120 : 160);
  const masLarga = Math.max(...texto.split(/\s+/).map((w) => w.length));
  const lineas = 4;
  const size = Math.min(hueco ? 96 : 112, (ancho * lineas * 0.86) / (texto.length * 0.62), ancho / (masLarga * 0.66), caja.height / (lineas * 1.12));
  return (
    <div style={{
      position: "absolute", ...caja, zIndex: 9, opacity, transform: `translateY(${(1 - aparece) * -28}px)`, boxSizing: "border-box", padding: hueco ? 0 : "0 80px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 22, pointerEvents: "none",
      background: hueco ? undefined : `linear-gradient(160deg, ${navy} 0%, #0E1116 100%)`,
    }}>
      <div style={{ width: 150, height: 14, borderRadius: 7, background: `linear-gradient(90deg, ${primaryDark}, ${primary})` }} />
      <div style={{
        fontSize: size, lineHeight: 1.06, fontWeight: 900, letterSpacing: -2, color: BRAND.colors.white, textWrap: "balance",
        ...(hueco ? { WebkitTextStroke: "14px rgba(8,10,14,0.92)", paintOrder: "stroke fill", textShadow: "0 8px 30px rgba(0,0,0,0.6)" } : {}),
      }}>{texto}</div>
    </div>
  );
}

// ─── Hook: efectos activos en este frame, FILTRADOS por form.effects ─────────
// Esto fija el bug de "marco BW pero no aparece": ahora el render solo aplica
// los efectos que el usuario tiene tildados en el form.

function useActiveEffects(analysis: VideoAnalysis, form: VideoForm) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const enabled = new Set(form.effects ?? []);

  const active = analysis.effects.filter(
    (e) => enabled.has(e.type) && currentSec >= e.startSec && currentSec <= e.endSec
  );

  const hasBW = active.some((e) => e.type === "bw");

  // Acercamiento suave: entra, se queda y sale. Antes latía una vez por segundo
  // (frame % 30) y mareaba.
  const zoomScale = active.filter((e) => e.type === "zoom").reduce((max, e) => {
    const r = Math.min(0.5, (e.endSec - e.startSec) / 2);
    if (r <= 0) return max;
    const t = Math.max(0, Math.min(1, (currentSec - e.startSec) / r, (e.endSec - currentSec) / r));
    return Math.max(max, 1 + 0.08 * t * t * (3 - 2 * t));
  }, 1);

  return { hasBW, zoomScale };
}

// ─── Highlight flash ──────────────────────────────────────────────────────────

function HighlightLayer({ analysis, form, fps }: { analysis: VideoAnalysis; form: VideoForm; fps: number }) {
  const frame = useCurrentFrame();
  const currentSec = frame / fps;

  const enabled = new Set(form.effects ?? []);
  if (!enabled.has("highlight")) return null;

  const isHighlight = analysis.effects.some(
    (e) => e.type === "highlight" && currentSec >= e.startSec && currentSec <= e.startSec + 0.3
  );
  if (!isHighlight) return null;

  const flashOpacity = interpolate(
    (currentSec % 0.3) / 0.3,
    [0, 0.1, 0.5, 1],
    [0, 0.4, 0.2, 0]
  );

  return (
    <AbsoluteFill style={{
      background: `rgba(255, 147, 30, ${flashOpacity})`,
      pointerEvents: "none",
      zIndex: 9,
    }} />
  );
}

// ─── Lower third / chyron ─────────────────────────────────────────────────────
// Aparece a los 0.5s, se queda 4s, luego se desliza hacia la izquierda y desaparece.

function LowerThirdLayer({
  name,
  handle,
  accentColor,
}: {
  name: string;
  handle?: string;
  accentColor: string;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const DELAY = Math.round(fps * 0.5);
  const HOLD  = Math.round(fps * 4);
  const ANIM  = Math.round(fps * 0.4);

  const slideIn = interpolate(
    frame,
    [DELAY, DELAY + ANIM],
    [-420, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const slideOut = interpolate(
    frame,
    [DELAY + HOLD, DELAY + HOLD + ANIM],
    [0, -420],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const translateX = frame < DELAY + HOLD ? slideIn : slideOut;

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 12 }}>
      <div style={{ position: "absolute", bottom: 160, left: 0, transform: `translateX(${translateX}px)` }}>
        <div style={{ display: "flex", alignItems: "stretch" }}>
          <div style={{ width: 6, background: accentColor }} />
          <div style={{
            background: "rgba(0,0,0,0.75)",
            backdropFilter: "blur(8px)",
            padding: "12px 24px 12px 18px",
            borderRadius: "0 8px 8px 0",
          }}>
            <div style={{
              fontSize: 36, fontWeight: 900, color: BRAND.colors.white,
              letterSpacing: -0.5, lineHeight: 1.1,
              textShadow: "0 1px 6px rgba(0,0,0,0.6)",
            }}>
              {name}
            </div>
            {handle && (
              <div style={{ fontSize: 26, fontWeight: 600, color: accentColor, letterSpacing: 0.5, marginTop: 4 }}>
                {handle}
              </div>
            )}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// ─── Intro / Outro All Aideas ──────────────────────────────────────────────────
// Intro: 1.5s overlay con logo animado que se desvanece para revelar el video.
// Outro: 1.5s overlay que aparece al final con logo y URL.
// Animación pura con spring/interpolate (sin Lottie ni archivos externos).

// Logo compartido entre intro y outro: imagen si viene logoUrl, sino rombo de marca.
function BrandLogo({ primary, primaryDark, logoUrl, size = 72 }: { primary: string; primaryDark: string; logoUrl?: string; size?: number }) {
  if (logoUrl) {
    return (
      <Img
        src={logoUrl}
        style={{ width: size, height: size, objectFit: "contain", filter: "drop-shadow(0 0 16px rgba(0,0,0,0.5))" }}
      />
    );
  }
  return (
    <div style={{
      width: size, height: size,
      background: `linear-gradient(135deg, ${primaryDark}, ${primary})`,
      borderRadius: size * 0.25, transform: "rotate(45deg)",
      boxShadow: `0 0 40px ${primary}60`,
    }} />
  );
}

function IntroLayer({ primary, primaryDark, navy, logoUrl }: { primary: string; primaryDark: string; navy: string; logoUrl?: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const HOLD  = Math.round(fps * 0.8);
  const TOTAL = Math.round(fps * 1.5);

  const logoScale = spring({ frame, fps, config: { damping: 14, stiffness: 180 } });
  const logoY     = interpolate(spring({ frame, fps, config: { damping: 12, stiffness: 140 } }), [0, 1], [40, 0]);
  const overlayOpacity = interpolate(frame, [HOLD, TOTAL], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ zIndex: 20, pointerEvents: "none", opacity: overlayOpacity }}>
      <div style={{
        width: "100%", height: "100%",
        background: `linear-gradient(160deg, ${navy} 0%, #0a0c10 100%)`,
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16,
      }}>
        <div style={{ transform: `scale(${logoScale}) translateY(${logoY}px)`, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <BrandLogo primary={primary} primaryDark={primaryDark} logoUrl={logoUrl} size={96} />
          {!logoUrl && (
            <>
              <div style={{ fontSize: 52, fontWeight: 900, letterSpacing: 6, color: BRAND.colors.white, marginTop: 24, textShadow: "0 2px 12px rgba(0,0,0,0.5)" }}>
                ALL AIDEAS
              </div>
              <div style={{ fontSize: 22, fontWeight: 500, letterSpacing: 3, color: primary, opacity: 0.9 }}>
                CONTENT STUDIO CON IA
              </div>
            </>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
}

function OutroLayer({ primary, primaryDark, navy, logoUrl }: { primary: string; primaryDark: string; navy: string; logoUrl?: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const FADE_IN = Math.round(fps * 0.4);

  const overlayOpacity = interpolate(frame, [0, FADE_IN], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const logoScale = spring({ frame: frame - FADE_IN, fps, config: { damping: 14, stiffness: 180 } });

  return (
    <AbsoluteFill style={{ zIndex: 20, pointerEvents: "none", opacity: overlayOpacity }}>
      <div style={{
        width: "100%", height: "100%",
        background: `linear-gradient(160deg, ${navy} 0%, #0a0c10 100%)`,
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16,
      }}>
        <div style={{ transform: `scale(${Math.max(0, logoScale)})`, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <BrandLogo primary={primary} primaryDark={primaryDark} logoUrl={logoUrl} size={80} />
          {!logoUrl && (
            <>
              <div style={{ fontSize: 44, fontWeight: 900, letterSpacing: 6, color: BRAND.colors.white, marginTop: 20 }}>
                ALL AIDEAS
              </div>
              <div style={{ fontSize: 20, fontWeight: 500, letterSpacing: 2, color: primary }}>
                allaideas.com
              </div>
            </>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
}

// ─── Branding overlay ─────────────────────────────────────────────────────────

function BrandingLayer({ showWatermark, primary, primaryDark }: { showWatermark: boolean; primary: string; primaryDark: string }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 20], [0, 1], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 11 }}>
      {/* Barra superior — siempre visible (es estética, no marca registrada) */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, height: 6,
        background: `linear-gradient(90deg, ${primaryDark}, ${primary})`,
        opacity,
      }} />
      {/* Texto de marca — opcional via form.showWatermark */}
      {showWatermark && (
        <div style={{
          position: "absolute", top: 24, right: 24,
          fontSize: 20, fontWeight: 900, color: BRAND.colors.white,
          opacity: opacity * 0.6, letterSpacing: 3,
          textShadow: "0 1px 6px rgba(0,0,0,0.6)",
        }}>
          ALL AIDEAS
        </div>
      )}
    </AbsoluteFill>
  );
}

// ─── Kinetic typography (fallback / opción C) ────────────────────────────────
// Animación de palabras del segmento entrando con spring + stagger.

function KineticTypography({
  text, localFrame: frameReal, primary, primaryDark, navy, importancia = "media", arrancaLleno = false,
}: {
  text: string; localFrame: number; primary: string; primaryDark: string; navy: string;
  importancia?: "alta" | "media" | "baja";
  arrancaLleno?: boolean;
}) {
  const { fps, width } = useVideoConfig();
  // Si abre el video, las palabras ya están puestas en el cuadro 0 (la portada).
  const localFrame = arrancaLleno ? frameReal + fps * 2 : frameReal;
  const words = text.split(/\s+/).filter(Boolean).slice(0, 8); // máx 8 palabras visibles

  // El orquestador marca cuánto pesa el momento y la tipografía lo refleja: la
  // idea central entra grande, el conector pasa discreto. Antes todo iba al
  // mismo tamaño y el video quedaba plano.
  const ideal = importancia === "alta" ? 128 : importancia === "baja" ? 72 : 96;
  // La palabra más larga tiene que entrar entera: "comportamiento" a 128 px se salía del cuadro.
  const masLarga = Math.max(1, ...words.map((w) => w.length));
  const fontSize = Math.min(ideal, Math.floor((width - 96) / (masLarga * 0.72)));

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: `linear-gradient(135deg, ${navy} 0%, #0E1116 100%)`,
        display: "flex",
        flexWrap: "wrap",
        alignContent: "center",
        alignItems: "center",
        justifyContent: "center",
        padding: "32px 48px",
        gap: 16,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Barra decorativa — usa el primary de la paleta */}
      <div style={{
        position: "absolute", left: 0, right: 0, top: 0, height: 6,
        background: `linear-gradient(90deg, ${primaryDark}, ${primary})`,
      }} />
      {words.map((w, i) => {
        const delay = i * 4;
        const s = spring({ frame: localFrame - delay, fps, config: { damping: 12, stiffness: 180 } });
        return (
          <span
            key={`${i}-${w}`}
            style={{
              display: "inline-block",
              fontSize,
              fontWeight: 900,
              letterSpacing: -1,
              color: i % 3 === 0 ? primary : BRAND.colors.white,
              transform: `scale(${interpolate(s, [0, 1], [0.4, 1])}) translateY(${interpolate(s, [0, 1], [40, 0])}px)`,
              opacity: interpolate(s, [0, 1], [0, 1]),
              textShadow: "0 4px 16px rgba(0,0,0,0.6)",
              lineHeight: 1.1,
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

// ─── Ken Burns helper ────────────────────────────────────────────────────────
// Calcula transform CSS para zoom suave animado en una imagen estática.
// 4 direcciones rotativas: in (zoom in), out (zoom out), left (pan), right (pan).
// El zoom es leve (1.0 → 1.08) y el pan ±3% para no marear.

// ─── Filtros de color ─────────────────────────────────────────────────────────
// Traduce un ColorFilter a su cadena CSS `filter`. "none" → null (sin filtro).

function colorFilterCss(filter?: ColorFilter): string | null {
  switch (filter) {
    case "bw":      return "grayscale(100%) contrast(1.1)";
    case "sepia":   return "sepia(0.6) contrast(1.05) brightness(1.05) saturate(1.1)";
    case "vintage": return "sepia(0.3) contrast(0.92) saturate(0.85) brightness(1.05)";
    case "cool":    return "saturate(1.1) contrast(1.05) hue-rotate(-12deg)";
    case "warm":    return "saturate(1.15) contrast(1.05) brightness(1.03) sepia(0.15)";
    case "vivid":   return "saturate(1.5) contrast(1.15)";
    case "muted":   return "saturate(0.6) contrast(0.95) brightness(1.02)";
    case "noir":    return "grayscale(100%) contrast(1.4) brightness(0.95)";
    case "none":
    default:        return null;
  }
}

// Combina varios filtros (efecto temporal bw + filtro de panel persistente).
// Devuelve undefined si no hay ninguno, para no setear `filter: ""`.
function combineFilters(...parts: Array<string | null | undefined>): string | undefined {
  const real = parts.filter((p): p is string => Boolean(p));
  return real.length ? real.join(" ") : undefined;
}

// ─── Top panel: render del visual activo según TopVisual ──────────────────────

/** Crédito de la fuente. Las licencias de Wikimedia exigen que se pueda leer. */
function Credito({ texto, wiki }: { texto: string; wiki?: boolean }) {
  return (
    <div style={{ position: "absolute", top: wiki ? 40 : 16, left: 24, fontSize: wiki ? 20 : 15, color: "rgba(255,255,255,0.85)", background: "rgba(0,0,0,0.5)", padding: "4px 12px", borderRadius: 8 }}>
      {texto}
    </div>
  );
}

/** Tonos ACES, resplandor y corrección de color para lo filmado. Un filtro SVG para todo el panel. */
function FiltroCine({ acabado }: { acabado: VideoForm["acabado"] }) {
  const n = nivelesDe(acabado);
  if (n.aces === 0 && n.resplandor === 0 && n.color === 0) return null;
  const curva = tablaAces(n.aces).join(" ");
  const [r, g, b] = (["r", "g", "b"] as const).map((c) => tablaColor(n.color, c).join(" "));
  const correccion = n.color > 0 && (
    <>
      <feComponentTransfer><feFuncR type="table" tableValues={r} /><feFuncG type="table" tableValues={g} /><feFuncB type="table" tableValues={b} /></feComponentTransfer>
      <feColorMatrix type="saturate" values={String(1 + 0.1 * n.color)} />
    </>
  );
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <filter id="te-cine" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feComponentTransfer result="tonos"><feFuncR type="table" tableValues={curva} /><feFuncG type="table" tableValues={curva} /><feFuncB type="table" tableValues={curva} /></feComponentTransfer>
        {n.resplandor > 0 && (
          <>
            <feComponentTransfer in="tonos">{[0, 1, 2].map((k) => { const F = (["feFuncR", "feFuncG", "feFuncB"] as const)[k]; return <F key={F} type="linear" slope={4} intercept={-3.5} />; })}</feComponentTransfer>
            <feGaussianBlur stdDeviation="22" />
            <feColorMatrix values={[0, 1, 2].map((k) => [0, 1, 2].map((j) => (j === k ? 0.2 * n.resplandor : 0)).join(" ") + " 0 0").join(" ") + " 0 0 0 1 0"} result="luz" />
            <feBlend in="luz" in2="tonos" mode="screen" />
          </>
        )}
        {correccion}
      </filter>
      {/* El 3D ya trae tonos y resplandor propios: sólo le falta el color. */}
      {n.color > 0 && <filter id="te-color" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">{correccion}</filter>}
    </svg>
  );
}

interface PanelProps {
  /** Alto real del panel en px. Sin valor, el cuadro completo (audio en off). */
  altoPanel?: number;
  analysis: VideoAnalysis;
  extraAssets: Record<string, { url: string; kind: AssetKind; durationSec?: number }>;
  hasBW: boolean;
  primary: string;
  primaryDark: string;
  navy: string;
  // Si los subtítulos globales están activos, no mostramos el caption interno
  // del top panel (sería un subtítulo duplicado encima de la foto).
  showCaption: boolean;
  posX?: number;
  posY?: number;
  colorFilter?: ColorFilter;
  kenBurns?: boolean;
  kenBurnsIntensity?: number;
  transiciones?: VideoForm["transiciones"];
  acabado?: VideoForm["acabado"];
}

/**
 * Panel de arriba. Durante una transición hay DOS visuales a la vez: el que se
 * va y el que llega (así se puede entrar por una imagen y salir en la otra).
 * Cada uno lleva su `key` fija para que un video no se vuelva a cargar cuando
 * pasa de "activo" a "saliente".
 */
function TopPanelDynamic(props: PanelProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const visuals = props.analysis.topVisuals ?? [];
  // El último que ya arrancó y sigue en pantalla: en el borde exacto gana el nuevo.
  let idx = -1;
  for (let i = 0; i < visuals.length; i++) {
    const ini = Math.round(visuals[i].atSec * fps);
    if (frame >= ini && frame < Math.max(ini + 1, Math.round((visuals[i].atSec + visuals[i].durationSec) * fps))) idx = i;
  }
  // Sin visual en este tramo → el título, animado.
  if (idx < 0) return <KineticTypography text={props.analysis.title} arrancaLleno localFrame={frame} primary={props.primary} primaryDark={props.primaryDark} navy={props.navy} />;

  const v = visuals[idx];
  const tr = transicionDe(visuals, idx, { transiciones: props.transiciones });
  const largo = Math.max(1, Math.round(Math.min(TRANSICION_SEC, v.durationSec * 0.4) * fps));
  const p = tr === "corte" ? 1 : (frame - Math.round(v.atSec * fps) + 1) / largo;
  const capas = p < 1 ? capasTransicion(tr, p, visuals[idx - 1]?.foco) : null;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#05070B" }}>
      <FiltroCine acabado={props.acabado} />
      {(capas ? [idx - 1, idx] : [idx]).map((i) => {
        const capa = capas ? (i === idx ? capas.entra : capas.sale) : null;
        return (
          <div key={visuals[i].id ?? i} style={{ position: "absolute", inset: 0, ...(capa ?? {}) }}>
            <VisualDelPanel {...props} visual={visuals[i]} indice={i} colaFrames={Math.round(TRANSICION_SEC * fps) + 2} />
          </div>
        );
      })}
    </div>
  );
}

function VisualDelPanel({
  visual: active,
  indice: activeIdx,
  colaFrames,
  extraAssets,
  hasBW,
  primary,
  primaryDark,
  navy,
  showCaption,
  posX = 50,
  posY = 50,
  colorFilter = "none",
  kenBurns = true,
  kenBurnsIntensity = 1.18,
  altoPanel,
  acabado,
}: PanelProps & { visual: TopVisual; indice: number; /** Cuadros de más que sigue vivo mientras sale. */ colaFrames: number }) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const alto = altoPanel ?? height;
  // Un esquema o un GIF científico usa el color como dato: no se le toca.
  const esFilmado = !["wiki", "escena3d", "explicador", "kinetic"].includes(active.kind) && extraAssets[active.assetId ?? ""]?.kind !== "gif";
  const niveles = nivelesDe(acabado);
  const filterStyle = combineFilters(esFilmado && (niveles.aces > 0 || niveles.resplandor > 0 || niveles.color > 0) ? "url(#te-cine)" : null, hasBW ? "grayscale(100%) contrast(1.1)" : null, colorFilterCss(colorFilter));
  const objectPosition = `${posX}% ${posY}%`;
  const fromFrame = Math.round(active.atSec * fps);
  const localFrame = frame - fromFrame;
  const durationFrames = Math.max(15, Math.round(active.durationSec * fps));
  const abreVideo = active.atSec < 0.05;
  // Elegir un zoom a mano manda aunque el zoom automático esté apagado.
  const movimiento = kenBurns || active.camara
    ? camaraImagen(camaraDe(active, activeIdx), localFrame / durationFrames, kenBurnsIntensity, active.foco)
    : undefined;

  // Un GIF, un video o un esquema de Wikimedia se muestra ENTERO: recortarlo le
  // saca justo lo que explica. Los esquemas vienen con fondo transparente.
  const urlMedia = active.videoUrl ?? active.imageUrl ?? "";
  const entero = active.kind === "wiki" && !/\.jpe?g(\?|$)/i.test(urlMedia);
  const ajuste = entero ? "contain" as const : "cover" as const;
  const fondoMedia = entero && /\.(png|svg)(\?|$)/i.test(urlMedia) ? "#F5F7FA" : entero ? "#0B0E13" : "#000";

  // ─── kind: escena3d ─────────────────────────────────────────────────────────
  if (active.kind === "escena3d" && active.escena) {
    return (
      <Escena3DVista
        acabado={acabado} escena={active.escena} localFrame={localFrame} durationFrames={durationFrames} width={width} height={alto} arrancaLleno={abreVideo}
        primary={primary} primaryDark={primaryDark} navy={navy}
        respaldo={<KineticTypography text={active.escena.etiqueta ?? active.text} arrancaLleno={abreVideo} localFrame={localFrame} primary={primary} primaryDark={primaryDark} navy={navy} importancia={active.importancia} />}
      />
    );
  }

  // ─── kind: explicador (dibujado por código) ─────────────────────────────────
  if (active.kind === "explicador" && active.explicador) {
    return (
      <ExplicadorVista
        data={active.explicador} localFrame={localFrame} durationFrames={durationFrames}
        width={width} height={alto} variante="panel" arrancaLleno={abreVideo}
        primary={primary} primaryDark={primaryDark} navy={navy}
      />
    );
  }

  // ─── kind: kinetic ─────────────────────────────────────────────────────────
  if (active.kind === "kinetic") {
    return <KineticTypography text={active.text} arrancaLleno={abreVideo} localFrame={localFrame} primary={primary} primaryDark={primaryDark} navy={navy} importancia={active.importancia} />
  }

  // ─── kind: asset (subido por el usuario) ───────────────────────────────────
  if (active.kind === "asset" && active.assetId) {
    const asset = extraAssets[active.assetId];
    if (asset) {
      return (
        <div
          style={{
            width: "100%", height: "100%", overflow: "hidden", background: "#000",
            position: "relative",
          }}
        >
          {asset.kind === "image" ? (
            // Ken Burns wrapper: solo en imágenes fijas (en video o gif queda mareador)
            <div
              style={{
                width: "100%", height: "100%",
                ...movimiento,
                willChange: "transform",
              }}
            >
              <Img src={asset.url} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition, filter: filterStyle }} />
            </div>
          ) : asset.kind === "gif" ? (
            // <Gif> de @remotion/gif reproduce todos los frames y los sincroniza
            // con el timeline. Un <Img> con .gif congelaría el primer frame.
            <Gif
              src={asset.url}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition, filter: filterStyle }}
            />
          ) : (
            <ClipConLoop
              src={asset.url}
              fromFrame={fromFrame}
              slotFrames={durationFrames + colaFrames}
              clipDurationSec={asset.durationSec}
              startFromFrames={Math.round((active.clipOffsetSec ?? 0) * fps)}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition, filter: filterStyle }}
            />
          )}
        </div>
      );
    }
    // asset declarado pero no en mapa → fallback kinetic
    return <KineticTypography text={active.text} arrancaLleno={abreVideo} localFrame={localFrame} primary={primary} primaryDark={primaryDark} navy={navy} importancia={active.importancia} />
  }

  // ─── kind: stock (clip de Pexels por URL remota) ───────────────────────────
  // No se descarga previamente: Remotion baja el mp4 durante el render.
  // "oficial" con video se ve igual que un clip de stock; con imagen, igual
  // que una foto (más abajo). En los dos casos lleva el crédito de la fuente.
  if ((active.kind === "stock" || active.kind === "oficial" || active.kind === "wiki") && active.videoUrl) {
    return (
      <div
        style={{
          width: "100%", height: "100%", overflow: "hidden", background: fondoMedia,
          position: "relative",
        }}
      >
        <ClipConLoop
          src={active.videoUrl}
          fromFrame={fromFrame}
          slotFrames={durationFrames + colaFrames}
          clipDurationSec={active.clipDurationSec}
          startFromFrames={Math.round((active.clipOffsetSec ?? 0) * fps)}
          style={{ width: "100%", height: "100%", objectFit: ajuste, objectPosition, filter: filterStyle }}
        />
        {active.credit && !showCaption && (
          <Credito texto={active.credit} wiki={active.kind === "wiki"} />
        )}
      </div>
    );
  }

  // ─── kind: unsplash o imagen ───────────────────────────────────────────────
  if ((active.kind === "unsplash" || active.kind === "imagen" || active.kind === "oficial" || active.kind === "wiki") && active.imageUrl) {
    return (
      <div
        style={{
          width: "100%", height: "100%", overflow: "hidden", background: fondoMedia,
          position: "relative",
        }}
      >
        {/* Ken Burns wrapper sobre la imagen. Los GIFs van con <Gif> y sin Ken
            Burns: ya tienen movimiento propio y sumarle zoom marea. */}
        {isGifUrl(active.imageUrl) ? (
          <Gif
            src={active.imageUrl}
            style={{ width: "100%", height: "100%", objectFit: ajuste, objectPosition, filter: filterStyle }}
          />
        ) : (
          <div
            style={{
              width: "100%", height: "100%",
              ...movimiento,
              willChange: "transform",
            }}
          >
            <Img src={active.imageUrl} style={{ width: "100%", height: "100%", objectFit: ajuste, objectPosition, filter: filterStyle }} />
          </div>
        )}
        {/* Caption con la frase del segmento — sólo si los subtítulos globales
            están apagados (sino se ve duplicado: uno acá y otro al centro/abajo). */}
        {showCaption && (
          <div
            style={{
              position: "absolute",
              bottom: 16,
              left: 16,
              right: 16,
              background: "rgba(0,0,0,0.55)",
              color: BRAND.colors.white,
              padding: "8px 16px",
              borderRadius: 8,
              fontSize: 22,
              fontWeight: 700,
              textAlign: "center",
              lineHeight: 1.2,
            }}
          >
            {active.text.length > 80 ? active.text.slice(0, 78) + "…" : active.text}
          </div>
        )}
        {active.kind !== "imagen" && active.credit && !showCaption && (
          <Credito texto={active.credit} wiki={active.kind === "wiki"} />
        )}
      </div>
    );
  }

  // Default
  return <KineticTypography text={active.text} arrancaLleno={abreVideo} localFrame={localFrame} primary={primary} primaryDark={primaryDark} navy={navy} importancia={active.importancia} />;
}

// ─── Bottom panel: video original SIN crop, fitted a la mitad inferior ──────

function BottomPanelSpeaker({
  videoUrl,
  videoStartFrom = 0,
  hasBW,
  zoomScale,
  posX = 50,
  posY = 30,
  colorFilter = "none",
  tramos,
}: {
  videoUrl: string;
  videoStartFrom?: number;
  hasBW: boolean;
  zoomScale: number;
  posX?: number;
  posY?: number;
  colorFilter?: ColorFilter;
  tramos?: Tramo[];
}) {
  const filterStyle = combineFilters(hasBW ? "grayscale(100%) contrast(1.1)" : null, colorFilterCss(colorFilter));

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        overflow: "hidden",
        background: "#000",
        position: "relative",
      }}
    >
      {/* OffthreadVideo: Remotion decodifica server-side con ffmpeg, evita el
          MEDIA_ELEMENT_ERROR Format error de Chromium con codecs no soportados. */}
      {/* muted: la voz la aporta el <Audio> del componente principal. */}
      <PorTramos tramos={tramos} videoStartFrom={videoStartFrom}>
        {(startFrom) => (
          <OffthreadVideo
            src={videoUrl}
            startFrom={startFrom}
            muted
            volume={0}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: `${posX}% ${posY}%`,
              transform: `scale(${zoomScale})`,
              transformOrigin: `${posX}% ${posY}%`,
              filter: filterStyle,
            }}
          />
        )}
      </PorTramos>
    </div>
  );
}

// ─── Split layout: 50/50 vertical PERMANENTE ─────────────────────────────────

function SplitLayout({
  videoUrl,
  videoStartFrom = 0,
  analysis,
  form,
  extraAssets,
  primary,
  primaryDark,
  navy,
  fsProgress = 0,
  visualProgress = 0,
  tramos,
}: {
  videoUrl: string;
  videoStartFrom?: number;
  analysis: VideoAnalysis;
  form: VideoForm;
  extraAssets: Record<string, { url: string; kind: AssetKind; durationSec?: number }>;
  primary: string;
  primaryDark: string;
  navy: string;
  // 0 = split 50/50 normal · 1 = speaker a pantalla completa (efecto splitscreen
  // o segmento con pantalla "cara")
  fsProgress?: number;
  // 0 = split 50/50 normal · 1 = visual de arriba a pantalla completa (segmento
  // con pantalla "visual"). El speaker se achica hacia abajo hasta desaparecer.
  visualProgress?: number;
  tramos?: Tramo[];
}) {
  const { hasBW, zoomScale } = useActiveEffects(analysis, form);
  const { width, height } = useVideoConfig();

  // Efecto splitscreen: el panel inferior (speaker) crece de la mitad inferior
  // hasta ocupar el 100% de la pantalla. El divider y el top se desvanecen.
  const speakerTop = 50 - fsProgress * 50;     // 50% → 0%
  const speakerHeight = 50 + fsProgress * 50;  // 50% → 100%

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {/* TOP 50% — animaciones / b-roll / imágenes según contexto. Con un
          segmento en pantalla "visual" crece hasta el 100%. */}
      <div
        style={{
          position: "absolute",
          top: 0, left: 0, right: 0,
          height: `${50 + visualProgress * 50}%`,
          overflow: "hidden",
        }}
      >
        <TopPanelDynamic
          altoPanel={Math.round(height * (0.5 + visualProgress * 0.5))}
          analysis={analysis}
          extraAssets={extraAssets}
          hasBW={hasBW}
          primary={primary}
          primaryDark={primaryDark}
          navy={navy}
          showCaption={form.subtitleStyle === "none"}
          posX={form.topPosX}
          posY={form.topPosY}
          colorFilter={form.topFilter}
          kenBurns={form.kenBurns}
          kenBurnsIntensity={form.kenBurnsIntensity}
          transiciones={form.transiciones}
          acabado={form.acabado}
        />
      </div>

      {/* BOTTOM — speaker (video original sin crop). Crece a fullscreen con el
          efecto splitscreen. zIndex alto para cubrir el top panel y el divider. */}
      <div
        style={{
          position: "absolute",
          top: `${speakerTop + visualProgress * 50}%`, left: 0, right: 0,
          height: `${Math.max(0, speakerHeight - visualProgress * 50)}%`,
          overflow: "hidden",
          zIndex: 6,
        }}
      >
        <BottomPanelSpeaker videoUrl={videoUrl} videoStartFrom={videoStartFrom} hasBW={hasBW} zoomScale={zoomScale} posX={form.videoPosX} posY={form.videoPosY ?? encuadreAuto(analysis.rostro, width, height / 2) ?? undefined} colorFilter={form.bottomFilter} tramos={tramos} />
      </div>

      {/* Línea divisoria — usa el primary de la paleta activa. Se desvanece en fullscreen. */}
      <div
        style={{
          position: "absolute",
          top: "50%", left: 0, right: 0,
          height: 4,
          transform: "translateY(-50%)",
          background: `linear-gradient(90deg, ${primaryDark}, ${primary})`,
          boxShadow: `0 0 12px ${primary}99`,
          opacity: 1 - Math.max(fsProgress, visualProgress),
          zIndex: 5,
        }}
      />
    </AbsoluteFill>
  );
}

// ─── Voice-over layout: visuales a pantalla completa, del video sólo el audio ─
//
// Para videos narrados donde no hay nadie en cámara. El video original no se
// muestra: se monta con <Audio>, que Remotion sabe extraer de un archivo de
// video. Todo el cuadro queda para los visuales del panel superior.
//
// Ventaja secundaria: al no decodificar frames del video original, el render es
// bastante más liviano que en split.

function VoiceOverLayout({
  analysis,
  form,
  extraAssets,
  primary,
  primaryDark,
  navy,
}: {
  analysis: VideoAnalysis;
  form: VideoForm;
  extraAssets: Record<string, { url: string; kind: AssetKind; durationSec?: number }>;
  primary: string;
  primaryDark: string;
  navy: string;
}) {
  const { hasBW } = useActiveEffects(analysis, form);

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {/* La voz la aporta el <Audio> del componente principal, que vive fuera de
          los layouts justamente para que no se corte al alternar entre ellos. */}
      <TopPanelDynamic
        analysis={analysis}
        extraAssets={extraAssets}
        hasBW={hasBW}
        primary={primary}
        primaryDark={primaryDark}
        navy={navy}
        showCaption={form.subtitleStyle === "none"}
        posX={form.topPosX}
        posY={form.topPosY}
        colorFilter={form.topFilter}
        kenBurns={form.kenBurns}
        kenBurnsIntensity={form.kenBurnsIntensity}
        transiciones={form.transiciones}
        acabado={form.acabado}
      />
    </AbsoluteFill>
  );
}

// ─── Single layout: video full-frame con efectos en el Video real ────────────

function SingleLayout({
  videoUrl,
  videoStartFrom = 0,
  analysis,
  form,
  extraAssets,
  primary,
  tramos,
}: {
  videoUrl: string;
  videoStartFrom?: number;
  analysis: VideoAnalysis;
  form: VideoForm;
  extraAssets: Record<string, { url: string; kind: AssetKind }>;
  primary: string;
  tramos?: Tramo[];
}) {
  const { hasBW, zoomScale } = useActiveEffects(analysis, form);
  const { fps } = useVideoConfig();
  const filterStyle = combineFilters(hasBW ? "grayscale(100%) contrast(1.1)" : null, colorFilterCss(form.bottomFilter));

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {/* muted: la voz la aporta el <Audio> del componente principal. */}
      <PorTramos tramos={tramos} videoStartFrom={videoStartFrom}>
        {(startFrom) => (
          <OffthreadVideo
            src={videoUrl}
            startFrom={startFrom}
            muted
            volume={0}
            style={{
              width: "100%", height: "100%",
              objectFit: "cover",
              transform: `scale(${zoomScale})`,
              transformOrigin: "center center",
              filter: filterStyle,
            }}
          />
        )}
      </PorTramos>

      {(analysis.assetPlacements ?? []).map((p, idx) => {
        const asset = extraAssets[p.assetId];
        if (!asset) return null;
        const fromFrame = Math.round(p.atSec * fps);
        const durFrames = Math.max(15, Math.round(p.durationSec * fps));
        const isFullscreen = p.mode === "fullscreen";
        const wrapperStyle: React.CSSProperties = isFullscreen
          ? { width: "100%", height: "100%" }
          : {
              position: "absolute",
              right: 32, bottom: 220,
              width: "32%", aspectRatio: "1 / 1",
              border: `4px solid ${primary}`,
              borderRadius: 12,
              boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
              overflow: "hidden", background: "#000",
            };

        return (
          <Sequence key={`${p.assetId}-${idx}`} from={fromFrame} durationInFrames={durFrames} layout="none">
            <AbsoluteFill style={{ pointerEvents: "none" }}>
              <div style={wrapperStyle}>
                {asset.kind === "image" ? (
                  <Img src={asset.url} style={{ width: "100%", height: "100%", objectFit: "cover", filter: filterStyle }} />
                ) : asset.kind === "gif" ? (
                  <Gif src={asset.url} style={{ width: "100%", height: "100%", objectFit: "cover", filter: filterStyle }} />
                ) : (
                  <OffthreadVideo src={asset.url} muted volume={0} style={{ width: "100%", height: "100%", objectFit: "cover", filter: filterStyle }} />
                )}
              </div>
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}

// ─── Main composition ─────────────────────────────────────────────────────────

export function VideoComposition({
  videoUrl,
  transcription: rawTranscription,
  analysis: rawAnalysis,
  form,
  extraAssets,
  musicUrl,
}: VideoCompositionProps) {
  useFuente();
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const assets = extraAssets ?? {};
  const showWatermark = form.showWatermark ?? true;
  const { primary, primaryDark, navy } = getPaletteColors(form.palette, form.customPalette);

  // ─── Trim (in / out) ────────────────────────────────────────────────────────
  // Corre toda la línea de tiempo al nuevo cero. Se hace acá adentro y no en el
  // caller para que preview y export usen exactamente la misma lógica.
  const recortado = applyTrim(rawTranscription, rawAnalysis, form);
  const win = recortado.win;
  // El video original tiene que arrancar en el segundo elegido, no en el 0.
  const videoStartFrom = Math.round(win.startSec * fps);

  // ─── Quitar silencios y muletillas ─────────────────────────────────────────
  // Segunda pasada, sobre la línea de tiempo ya recortada. Sin la opción
  // activada no hay cortes y todo queda idéntico a lo de arriba.
  const cortes = cortesEnVentana(calcularCortes(rawTranscription, form), win);
  const { transcription, analysis: analisisCortado, form: formTrimmed, tramos } = aplicarCortes(
    recortado.transcription,
    recortado.analysis,
    recortado.form,
    cortes,
  );

  // ─── Diseño "aire": cara completa con tarjetas arriba de la cabeza ──────────
  const esAire = form.layout === "aire" && height > width;
  const posYCara = form.videoPosY ?? 30;
  const analysis = esAire
    ? { ...analisisCortado, topVisuals: dirigirAire(analisisCortado.topVisuals, analisisCortado.rostro, width, height, posYCara) }
    : analisisCortado;

  // ─── Audio en off ───────────────────────────────────────────────────────────
  // Se evalúa POR FRAME: el video puede alternar entre pantalla dividida y
  // audio en off a lo largo del timeline (ej. split de 0 a 20s, off de 20 a 50s,
  // y split otra vez hasta el final).
  const currentSecRaw = frame / fps;
  // Pantalla completa por segmento: si el segmento activo pidió "visual",
  // "cara" o "dividida", eso manda sobre el layout general y los tramos en off.
  const layout = layoutEn(currentSecRaw, analysis.topVisuals, formTrimmed);
  const enVoiceOver = layout === "voiceover";
  // En pantalla dividida, "cara" y "visual" se animan dentro del split.
  const caraSeg = layout === "split" ? progresoPantalla(currentSecRaw, analysis.topVisuals, "cara") : 0;
  const visualSeg = layout === "split" ? progresoPantalla(currentSecRaw, analysis.topVisuals, "visual") : 0;

  // En split el default es "middle" porque ahí cae justo sobre la línea de unión
  // de los dos paneles. Pero en audio en off el visual ocupa todo el cuadro y su
  // texto también va centrado: dejarlo al medio los encima. Por eso, mientras
  // dura el tramo en off, los subtítulos bajan — salvo que el usuario haya
  // elegido una posición a mano, que siempre manda.
  const subtitlePosition =
    form.subtitlePosition ??
    (enVoiceOver ? "bottom" : layout === "split" ? "middle" : "bottom");

  // Auto-ducking
  const MUSIC_BASE = 0.45;
  const MUSIC_DUCK = 0.08;
  const currentSec = frame / fps;
  const isSpeaking = transcription.words.some(
    (w) => currentSec >= w.start - 0.1 && currentSec <= w.end + 0.1
  );
  const musicVolume = isSpeaking ? MUSIC_DUCK : MUSIC_BASE;

  // ─── Splitscreen → speaker fullscreen ───────────────────────────────────────
  // Cuando el efecto "splitscreen" está tildado en el form, el panel inferior
  // (speaker) crece de 50%→100% de la pantalla con un fade de ~0.3s. fsProgress
  // (0→1) maneja la animación. Solo aplica en layout split.
  // Las ventanas se derivan de dos fuentes: effects[type=splitscreen] (start/end)
  // y splitScreenAt[] (timestamps puntuales → ventana de FS_WINDOW seg c/u).
  const splitEnabled = (form.effects ?? []).includes("splitscreen");
  const FS_WINDOW = 2.5; // duración (seg) del fullscreen por cada timestamp puntual
  const splitWindows: Array<{ startSec: number; endSec: number }> =
    splitEnabled && layout === "split"
      ? [
          ...analysis.effects
            .filter((e) => e.type === "splitscreen")
            .map((e) => ({ startSec: e.startSec, endSec: e.endSec })),
          ...(analysis.splitScreenAt ?? []).map((t) => ({
            startSec: t,
            endSec: t + FS_WINDOW,
          })),
        ]
      : [];
  const fsEfecto = splitWindows.reduce((max, w) => {
    const RAMP = 0.3;
    const inP = interpolate(currentSec, [w.startSec - RAMP, w.startSec], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const outP = interpolate(currentSec, [w.endSec, w.endSec + RAMP], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    return Math.max(max, Math.min(inP, outP));
  }, 0);
  const fsProgress = Math.max(fsEfecto, caraSeg);

  // Subtítulos suben en proporción cuando el speaker pasa a pantalla completa.
  // baseY = posición vertical (%) del subtítulo en split normal; el panel speaker
  // ocupa 50%→100% de la pantalla, así que la posición relativa dentro del panel
  // es (baseY-50)/50. En fullscreen (0%→100%) el mismo relativo da (baseY-50)*2.
  const baseSubY =
    subtitlePosition === "top"
      ? 12
      : subtitlePosition === "middle"
      ? 50
      : subtitlePosition === "custom"
      ? form.subtitleYPercent ?? 80
      : 88; // bottom
  const fsTargetY = Math.max(0, Math.min(100, (baseSubY - 50) * 2));
  // Con la posición automática, la proporción de arriba manda el subtítulo
  // "middle" al borde superior (0%). Para un segmento "cara" eso le tapa la
  // frente al speaker: ahí va abajo, como en pantalla completa normal.
  const posAuto = form.subtitlePosition === undefined;
  const targetY = posAuto && caraSeg >= fsEfecto ? 78 : fsTargetY;
  let effectiveSubY = baseSubY + (targetY - baseSubY) * fsProgress;
  // Visual a pantalla completa: los subtítulos bajan para no taparlo, igual
  // que en los tramos de audio en off.
  if (posAuto && visualSeg > 0) effectiveSubY += (80 - effectiveSubY) * visualSeg;
  const moviendoSub = fsProgress > 0 || (posAuto && visualSeg > 0);
  const subPositionEff = moviendoSub ? "custom" : subtitlePosition;
  const subYPercentEff = moviendoSub ? effectiveSubY : form.subtitleYPercent;

  // Tarjeta flotante: el segmento es un explicador y la cara está completa.
  const activo = visualActivoEn(currentSecRaw, analysis.topVisuals);
  const tarjeta = activo?.kind === "explicador" && activo.explicador && activo.pantalla === "cara" && layout !== "voiceover"
    ? { v: activo, hueco: huecoArriba(analysis.rostro, activo.atSec, activo.atSec + activo.durationSec, width, height, posYCara) }
    : null;

  // Subtítulos por frases: en pantalla dividida van al pie del panel de arriba
  // (antes caían en la costura, sobre la frente); con la cara completa, abajo.
  const yDividida = height * 0.5 - 100;
  const yCompleta = visualSeg > 0 || enVoiceOver ? height - SEGURO.abajo - 40 : ySubtituloCara(analysis.rostro, width, height, posYCara);
  const mezcla = layout === "split" ? Math.max(fsProgress, visualSeg) : 1;
  const yFrases = !posAuto
    ? subtitlePosition === "top" ? 220 : subtitlePosition === "middle" ? height / 2 : subtitlePosition === "custom" ? subtituloYpx(form.subtitleYPercent, height) : height - SEGURO.abajo - 20
    : height > width ? yDividida + (yCompleta - yDividida) * mezcla : height - 150;

  const hayIntro = form.introOutroMode === "intro" || form.introOutroMode === "both";
  const gancho = (form.gancho?.trim() || analysis.title || "").trim();
  const conPortada = (form.portada ?? true) && !hayIntro && gancho.length > 0;
  const huecoPortada = height > width && (fsProgress > 0.5 || layout === "single")
    ? huecoArriba(analysis.rostro, 0, PORTADA_SEC, width, height, posYCara) : null;

  const introFrames = Math.round(fps * 1.5);
  const outroFrames = Math.round(fps * 1.5);
  const outroStart  = durationInFrames - outroFrames;

  return (
    <AbsoluteFill style={{ background: "#000", overflow: "hidden", fontFamily: FUENTE }}>
      {/* Voz del video original, montada UNA sola vez para todo el timeline.
          Los <OffthreadVideo> van muteados: si cada layout aportara su propio
          audio, al alternar entre split y audio en off la pista se cortaría en
          cada cambio. Así la voz corre continua sin importar qué se ve. */}
      {videoUrl && (
        <PorTramos tramos={tramos} videoStartFrom={videoStartFrom}>
          {(startFrom, dur) => (
            <Audio
              src={videoUrl}
              startFrom={startFrom}
              volume={dur ? (f) => fundidoDeTramo(f, dur) : 1}
            />
          )}
        </PorTramos>
      )}

      {musicUrl && (
        <Audio src={musicUrl} volume={musicVolume} loop />
      )}

      {layout === "voiceover" ? (
        <VoiceOverLayout
          analysis={analysis}
          form={form}
          extraAssets={assets}
          primary={primary}
          primaryDark={primaryDark}
          navy={navy}
        />
      ) : layout === "split" ? (
        <SplitLayout
          videoUrl={videoUrl}
          videoStartFrom={videoStartFrom}
          analysis={analysis}
          form={form}
          extraAssets={assets}
          primary={primary}
          primaryDark={primaryDark}
          navy={navy}
          fsProgress={fsProgress}
          visualProgress={visualSeg}
          tramos={tramos}
        />
      ) : (
        <SingleLayout
          videoUrl={videoUrl}
          videoStartFrom={videoStartFrom}
          tramos={tramos}
          analysis={analysis}
          form={form}
          extraAssets={assets}
          primary={primary}
        />
      )}

      <HighlightLayer analysis={analysis} form={form} fps={fps} />

      {tarjeta?.hueco && tarjeta.v.explicador && (
        <div style={{ position: "absolute", left: SEGURO.izquierda, top: tarjeta.hueco.top, zIndex: 8 }}>
          <ExplicadorVista
            data={tarjeta.v.explicador}
            localFrame={frame - Math.round(tarjeta.v.atSec * fps)}
            durationFrames={Math.max(15, Math.round(tarjeta.v.durationSec * fps))}
            width={width - SEGURO.izquierda * 2} height={Math.min(480, tarjeta.hueco.height)}
            variante="tarjeta" arrancaLleno={tarjeta.v.atSec < 0.05}
            primary={primary} primaryDark={primaryDark} navy={navy}
          />
        </div>
      )}

      {/* Sin cara detectada en pantalla completa no se tapa a la persona: la
          portada va sólo donde hay lugar o sobre el panel de arriba. */}
      {conPortada && (huecoPortada || (layout === "split" && fsProgress < 0.5) || layout === "voiceover") && (
        <PortadaLayer texto={gancho} hueco={huecoPortada} primary={primary} primaryDark={primaryDark} navy={navy} />
      )}

      {/* Momento clave sin nada para dibujar: la frase, arriba de la cabeza. */}
      {esAire && activo?.kind === "kinetic" && activo.importancia === "alta" && activo.pantalla === "cara" && activo.atSec >= (conPortada ? PORTADA_SEC : 0) && (() => {
        const h = huecoArriba(analysis.rostro, activo.atSec, activo.atSec + activo.durationSec, width, height, posYCara);
        return h && <PortadaLayer texto={activo.text} hueco={{ ...h, height: Math.min(h.height, 380) }} desdeSec={activo.atSec} durSec={activo.durationSec} entra primary={primary} primaryDark={primaryDark} navy={navy} />;
      })()}

      {form.subtitleStyle === "frases" ? (
        <FrasesSubtitulos transcription={transcription} centroY={yFrases} accentColor={primary} />
      ) : form.subtitleStyle === "highlighted" ? (
        <HighlightedSubtitlesLayer
          transcription={transcription}
          position={subPositionEff}
          yPercent={subYPercentEff}
          accentColor={primary}
        />
      ) : form.subtitleStyle !== "none" ? (
        <SubtitlesLayer
          transcription={transcription}
          position={subPositionEff}
          yPercent={subYPercentEff}
          accentColor={primary}
        />
      ) : null}

      {form.showLowerThird && form.speakerName && (
        <LowerThirdLayer
          name={form.speakerName}
          handle={form.speakerHandle}
          accentColor={primary}
        />
      )}

      <BrandingLayer showWatermark={showWatermark} primary={primary} primaryDark={primaryDark} />

      {(form.introOutroMode === "intro" || form.introOutroMode === "both") && (
        <Sequence from={0} durationInFrames={introFrames}>
          <IntroLayer primary={primary} primaryDark={primaryDark} navy={navy} logoUrl={form.brandLogoUrl ?? form.introLogoUrl} />
        </Sequence>
      )}
      {(form.introOutroMode === "outro" || form.introOutroMode === "both") && (
        <Sequence from={outroStart} durationInFrames={outroFrames}>
          <OutroLayer primary={primary} primaryDark={primaryDark} navy={navy} logoUrl={form.brandLogoUrl ?? form.introLogoUrl} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
}
