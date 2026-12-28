"use client";

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import { Player, type PlayerRef } from "@remotion/player";
import { VideoComposition } from "@/remotion/video/VideoComposition";
import { BRAND } from "@/lib/brand";
import { AsistentePanel } from "@/components/AsistentePanel";
import { EditorExplicador } from "@/components/EditorExplicador";
import { BuscadorSegmento, EditorEscena, MovimientoSegmento } from "@/components/HerramientasSegmento";
import { AJUSTES, aplicarOps, conIds, limpiarVisual, nuevoId, ponerHallazgo, queMuestra, type Op } from "@/lib/asistente";
import type { Hallazgo } from "@/lib/busqueda";
import { PLANTILLAS_3D, plantillaPara } from "@/lib/escena3d";
import { AcabadoPanel } from "@/components/AcabadoPanel";
import { useHistorial } from "@/lib/historial";
import { limitarExplicadores } from "@/lib/mezcla";
import { aplicarExplicadores, contextoDe, detectarExplicadores, resumenExplicador } from "@/lib/explicadores";
import { revisarEdicion, sugerirVersiones } from "@/lib/edicion";
import { detectarRostro } from "@/lib/rostro";
import type { VideoProject, VideoForm, EffectType, VideoStage, ExtraAssetMeta, AssetKind, TranscriptionResult, VideoAnalysis, TopStrategy, TopVisual, SegmentDiagnostic, ColorPalette, CustomPaletteColors, PantallaSegmento, Explicador } from "@/lib/video-types";
import { formatSec, getDuracionFinal, getTrimWindow, insertTopVisual, mapearTiempo, SILENCIO_MIN_DEFAULT_SEC, normalizeVoiceOverRanges, parseTime, reflowTopVisuals, suggestNewSegmentSlot, suggestVoiceOverSlot, tiempoOriginal, tramosConservados } from "@/lib/video-trim";

// ─── Extra assets (b-roll / imágenes intercaladas) ────────────────────────────
// Estructura local en el cliente: además del meta, guardamos el File y un objectURL
// para previsualizar. Cuando llamamos /analyze mandamos el meta; cuando llamamos
// /export adjuntamos los Files como FormData.
interface ExtraAssetLocal extends ExtraAssetMeta {
  file: File;
  previewUrl: string;
}

function detectAssetKind(file: File): AssetKind {
  if (file.type.startsWith("video/")) return "video";
  // Los GIF necesitan <Gif> de @remotion/gif para animarse. En el preview los
  // assets son blob: URLs sin extensión, así que el kind hay que decidirlo acá.
  if (file.type === "image/gif" || file.name.toLowerCase().endsWith(".gif")) return "gif";
  return "image";
}

// Lo que deja el botón "Edición recomendada", y también con lo que arranca cada
// video nuevo. Todo gratis: quedan afuera "imagen" (Google cobra) y "oficial"
// (usa saldo de Claude); se pueden prender a mano.
const EDICION_RECOMENDADA: Partial<VideoForm> = {
  // Dividida: él habla abajo y arriba SIEMPRE pasa algo. "aire" queda para elegir.
  layout: "split",
  subtitleStyle: "frases",
  subtitlePosition: undefined,
  subtitleYPercent: undefined,
  effects: ["zoom"],
  topStrategies: ["asset", "stock", "wiki", "unsplash", "escena3d", "explicador", "kinetic"],
  transiciones: "mezcla",
  portada: true,
  quitarSilencios: true,
  kenBurns: true,
  topFilter: "none",
  bottomFilter: "none",
  videoPosX: undefined,
  videoPosY: undefined,
};

const defaultForm: VideoForm = {
  objective: "virality",
  tone: "conversational",
  format: "9:16",
  subtitleStyle: "frases",
  effects: ["zoom"],
  showWatermark: true,
  palette: "allAideas",
  showLowerThird: false,
  introOutroMode: "none",
  ...EDICION_RECOMENDADA,
};

const estiloVersion = (activa: boolean): React.CSSProperties => ({
  padding: "8px 14px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer",
  border: `2px solid ${activa ? BRAND.colors.primary : BRAND.colors.lightGray}`,
  background: activa ? BRAND.colors.primary : BRAND.colors.white,
  color: activa ? BRAND.colors.white : BRAND.colors.dark,
});

// Un paso del pipeline. `funcion` y `endpoint` existen para que, cuando algo
// falle, se sepa exactamente qué llamada revisar sin tener que leer el código.
interface PasoTraza {
  paso: string;                          // qué se intentó, en castellano
  estado: "ok" | "aviso" | "error";
  detalle?: string;                      // resultado o mensaje crudo
  funcion?: string;                      // función del front que lo ejecutó
  endpoint?: string;                     // ruta del backend involucrada
  hint?: string;                         // qué hacer al respecto
  ts: number;
}

/**
 * Último recurso para que el panel superior NUNCA quede vacío.
 *
 * Si ninguna estrategia pudo traer contenido —sin keys, sin quota, sin
 * resultados, o la API cayó— igual se arma una secuencia de texto animado con
 * lo que dijo el usuario. Un video con tipografía cinética es peor que uno con
 * fotos, pero infinitamente mejor que una pantalla en negro.
 */
function fallbackKinetic(transcription: TranscriptionResult, titulo?: string): TopVisual[] {
  const total = transcription.duration || 0;
  if (total <= 0) return [];

  const palabras = (transcription.text ?? "").split(/\s+/).filter(Boolean);

  // Sin texto no hay frases que mostrar: al menos el título, a lo largo de todo.
  if (palabras.length === 0) {
    return [{ atSec: 0, durationSec: total, kind: "kinetic", text: titulo || "Total Edit" }];
  }

  const DURACION = 5;
  const cantidad = Math.max(1, Math.min(12, Math.round(total / DURACION)));
  const porBloque = Math.ceil(palabras.length / cantidad) || 1;
  const dur = total / cantidad;

  return Array.from({ length: cantidad }, (_, i) => ({
    atSec: +(i * dur).toFixed(2),
    durationSec: +dur.toFixed(2),
    kind: "kinetic" as const,
    text: palabras.slice(i * porBloque, (i + 1) * porBloque).join(" ") || titulo || "",
  }));
}

// Pantalla por segmento. El orden es el de la fila de botones del editor.
const OPCIONES_PANTALLA: { valor: PantallaSegmento; label: string; ayuda: string }[] = [
  { valor: "dividida", label: "◧ dividida", ayuda: "Arriba el visual, abajo vos (50/50), aunque el resto del video sea otra cosa." },
  { valor: "visual", label: "🖼 visual completo", ayuda: "El visual de este segmento ocupa toda la pantalla. Tu voz sigue sonando." },
  { valor: "cara", label: "🙂 mi cara completa", ayuda: "Vos a pantalla completa durante este segmento; el visual se esconde." },
];

const STRATEGY_LABEL: Record<TopStrategy, string> = {
  asset: "📎 Material extra (foto que vos subiste)",
  unsplash: "🌄 Unsplash (foto real buscada en internet)",
  imagen: "🤖 Gemini Imagen (imagen generada por IA)",
  stock: "🎬 Videos de stock (Pexels + Pixabay, gratis)",
  oficial: "🏢 Material oficial (lo que publicó quien lo hizo)",
  wiki: "🔬 Ciencia y técnica (GIF, videos y esquemas de Wikimedia, gratis)",
  escena3d: "🧊 Animaciones 3D (se dibujan en tu compu)",
  explicador: "🧩 Explicadores (dibujos animados de lo que contás)",
  kinetic: "✨ Texto animado (frase con tipografía cinética)",
};

// Texto que se muestra al pasar el mouse por cada estrategia del panel superior.
// Pensado para alguien que NO es diseñador.
const STRATEGY_HELP: Record<TopStrategy, string> = {
  asset: "Usa las fotos o videos cortos que subiste manualmente en 'Material extra'. La IA elige cuál poner en cada momento del video.",
  unsplash: "La IA busca en Unsplash (banco de fotos gratis) una imagen real relacionada con lo que estás diciendo en ese segmento.",
  imagen: "La IA (Gemini Imagen) genera una imagen original a partir del texto del segmento. Útil cuando no hay foto stock buena.",
  stock: "Busca en Pexels un VIDEO corto relacionado con lo que estás diciendo y lo recorta al largo del segmento. Si Pexels no encuentra nada, prueba en Pixabay antes de caer a foto. Es gratis y no consume créditos de IA. Necesita PEXELS_API_KEY y/o PIXABAY_API_KEY en .env.local.",
  oficial: "Cuando nombrás algo concreto (\"salió el modelo Astra de Google\", una app, un producto, un evento), la IA busca en la web la página OFICIAL y usa el video, GIF o imagen que publicó quien lo hizo. Si no encuentra, genera una imagen. Usa saldo de Claude: necesita ANTHROPIC_API_KEY en .env.local.",
  wiki: "Para lo técnico y lo que tiene nombre propio: busca en Wikimedia Commons el GIF, la simulación, el video o el esquema real (por ejemplo, el modelo de Kuramoto). No necesita clave. El crédito aparece solo, porque la licencia lo pide.",
  escena3d: "Redes neuronales, datos que fluyen, plantas industriales, moléculas, crecimiento… en 3D y en movimiento. Podés cambiar colores, movimiento y velocidad, o pedirle al bot una escena nueva.",
  explicador: "Cuando das un dato, comparás, enumerás pasos, definís algo o contás cómo se sincroniza, aparece dibujado y animado. Se dibuja en tu compu: no usa imágenes, ni IA paga, ni internet. Si no está seguro de haber entendido, no pone nada.",
  kinetic: "Muestra la frase que estás diciendo con letras grandes animadas (tipografía cinética). Si las otras estrategias fallan, esta es el fallback seguro.",
};

const DEFAULT_CUSTOM_PALETTE: CustomPaletteColors = {
  primary: "#FF6B35",
  primaryDark: "#C0392B",
  navy: "#1A1A2E",
};

// Paletas de color disponibles para el render. allAideas mantiene el brand.
const PALETTE_LABEL: Record<ColorPalette, string> = {
  allAideas: "🎨 All Aideas (naranja + slate)",
  bw: "⬛ Blanco y negro",
  vibrant: "🌈 Vibrante (magenta + violeta)",
  pastel: "🌸 Pastel (coral + lavanda)",
  custom: "✏️ Mi paleta",
};

// Swatches de cada paleta para el preview en los botones (primary, primaryDark, navy)
const PALETTE_SWATCHES: Record<ColorPalette, [string, string, string]> = {
  allAideas: ["#FFA800", "#FF6F00", "#425066"],
  bw: ["#FFFFFF", "#A0A0A0", "#0E0E0E"],
  vibrant: ["#FF3D71", "#9C27B0", "#1A237E"],
  pastel: ["#F4978E", "#F08080", "#7A8FB1"],
  custom: ["#FF6B35", "#C0392B", "#1A1A2E"],
};

// Texto de ayuda por paleta — explica el uso recomendado para no-diseñadores.
const PALETTE_HELP: Record<ColorPalette, string> = {
  allAideas: "Naranja + slate. Identidad de la marca All Aideas. Usá esta para contenido institucional o de la agencia.",
  bw: "Blanco y negro. Look minimal y moderno. Funciona bien para contenido serio o reflexivo donde el color distrae.",
  vibrant: "Magenta + violeta. Look energético tipo Gen-Z / TikTok. Ideal para virales, tendencias y contenido divertido.",
  pastel: "Coral + lavanda. Look suave y aspiracional. Funciona para contenido lifestyle, bienestar o femenino.",
  custom: "Tus propios colores. Elegí los 3 colores de tu marca y el render los usa en subtítulos, divider y branding.",
};

const STAGE_LABELS: Record<VideoStage, string> = {
  idle:        "Listo para empezar",
  uploading:   "Cargando video...",
  transcribing:"🎙️ Transcribiendo con Whisper...",
  analyzing:   "🤖 Analizando con Gemini...",
  ready:       "✅ Video listo para exportar",
  exporting:   "⏳ Exportando...",
  error:       "❌ Error",
};

export default function NewVideoPage() {
  const [project, setProject] = useState<Partial<VideoProject>>({ form: defaultForm });
  const [stage, setStage] = useState<VideoStage>("idle");
  const [error, setError] = useState<string | undefined>();

  // Auto-abrir panel de guía si se llega con #guia-uso
  useEffect(() => {
    if (typeof window === "undefined") return;
    const open = () => {
      const d = document.getElementById("guia-uso") as HTMLDetailsElement | null;
      if (d) {
        d.open = true;
        d.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    if (window.location.hash === "#guia-uso") {
      // pequeño delay para asegurar que el DOM esté pintado
      setTimeout(open, 100);
    }
    const onHash = () => {
      if (window.location.hash === "#guia-uso") open();
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Cargar logo y paleta custom desde localStorage al montar
  useEffect(() => {
    try {
      const savedLogo = localStorage.getItem("te_brand_logo");
      const savedPalette = localStorage.getItem("te_custom_palette");
      const patch: Partial<VideoForm> = {};
      if (savedLogo) patch.brandLogoUrl = savedLogo;
      if (savedPalette) {
        try { patch.customPalette = JSON.parse(savedPalette); } catch { /* ignore */ }
      }
      if (Object.keys(patch).length > 0) {
        setProject((p) => ({ ...p, form: { ...(p.form ?? defaultForm), ...patch } }));
      }
    } catch { /* localStorage no disponible en SSR */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Thumbnail IA
  const [thumbnail, setThumbnail] = useState<{
    headline: string; subheadline: string; imagePrompt: string;
    colorScheme: string; keyMoment: string; style: string; imageUrl: string | null;
  } | null>(null);
  const [thumbnailLoading, setThumbnailLoading] = useState(false);
  const [thumbnailError, setThumbnailError] = useState<string | null>(null);

  // Frame picker — captura un frame del video para usarlo como fondo del thumbnail
  const [capturedFrameUrl, setCapturedFrameUrl] = useState<string | null>(null);
  const [frameSeekSec, setFrameSeekSec] = useState(0);
  const hiddenVideoRef = useRef<HTMLVideoElement>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement>(null);

  const fileRef = useRef<HTMLInputElement>(null);

  // Material extra (imágenes / b-roll). Se intercala en el video según Gemini.
  const [extraAssets, setExtraAssets] = useState<ExtraAssetLocal[]>([]);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [topVisualsLoading, setTopVisualsLoading] = useState(false);
  const [topVisualsError, setTopVisualsError] = useState<string | null>(null);
  const extraFileRef = useRef<HTMLInputElement>(null);

  // Diagnóstico de la última generación de visuales: qué estrategia le tocaba a
  // cada segmento, con qué terminó y por qué. Sin esto, un segmento degradado a
  // texto es indistinguible de uno que la IA quiso que fuera texto.
  const [visualsReport, setVisualsReport] = useState<{
    diagnostics: SegmentDiagnostic[];
    estrategiasDescartadas: string[];
    materialPropio?: { subidos: number; usados: number; reubicados: string[]; sinLugar: string[] };
    resumen: { segmentos: number; conImagen: number; conVideo: number; soloTexto: number; degradados: number };
  } | null>(null);

  // Estado del "pegar URL": por índice de segmento, o "extra" para material extra.
  const [urlInputFor, setUrlInputFor] = useState<number | "extra" | null>(null);
  const [urlDraft, setUrlDraft] = useState("");
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // Aviso cuando el usuario suelta varios archivos: le decimos cuál quedó como
  // video principal y qué pasó con el resto, en vez de descartarlos callados.
  const [avisoUpload, setAvisoUpload] = useState<string | null>(null);

  // ─── Traza del pipeline ───────────────────────────────────────────────────
  // Regla del proyecto: nunca dejar al usuario sin saber hasta dónde llegó el
  // proceso y qué función falló. Cada paso se registra acá y se muestra en un
  // panel plegable, con el nombre del endpoint para poder debuggearlo.
  const [traza, setTraza] = useState<PasoTraza[]>([]);

  const resetTraza = useCallback(() => setTraza([]), []);

  const logPaso = useCallback((p: Omit<PasoTraza, "ts">) => {
    setTraza((prev) => [...prev, { ...p, ts: Date.now() }]);
  }, []);

  // Música de fondo opcional. Se sube como FormData y el server la sirve junto
  // con el video; Remotion la mete en un <Audio> con auto-ducking sobre las
  // palabras del speaker (volumen baja cuando hay habla).
  const [musicFile, setMusicFile] = useState<File | null>(null);
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [transcriptDraft, setTranscriptDraft] = useState("");
  const musicFileRef = useRef<HTMLInputElement>(null);

  const addExtraAssets = useCallback((files: File[]) => {
    const fresh: ExtraAssetLocal[] = files.map((file, i) => ({
      id: `asset-${Date.now()}-${i}`,
      kind: detectAssetKind(file),
      filename: file.name,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setExtraAssets((prev) => [...prev, ...fresh]);
  }, []);

  const removeExtraAsset = useCallback((id: string) => {
    setExtraAssets((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  const updateExtraAsset = useCallback((id: string, patch: Partial<Pick<ExtraAssetLocal, "preferredDurationSec" | "preferredMode" | "entradaSec" | "salidaSec">>) => {
    setExtraAssets((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  }, []);

  // ─── Editor por-visual del top panel ────────────────────────────────────
  // El usuario puede corregir cada visual elegido por la IA: reemplazarlo con
  // su propia foto (se suma a extraAssets como kind=asset) o sacar la foto y
  // dejar solo texto animado (kind=kinetic). Mantiene atSec/durationSec/text.

  // ─── Traer un archivo desde una URL ──────────────────────────────────────
  // El browser no puede leer los bytes de un mp4 de otro dominio (CORS), así que
  // pasa por /api/media/fetch. Una vez que vuelve, lo convertimos en File y sigue
  // por el mismo camino que un archivo subido a mano.

  const fetchMediaFromUrl = useCallback(async (url: string): Promise<File> => {
    const res = await fetch("/api/media/fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });

    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const err = await res.json();
        msg = err.hint ? `${err.error} — ${err.hint}` : (err.error ?? msg);
      } catch { /* la respuesta no era JSON */ }
      throw new Error(msg);
    }

    const blob = await res.blob();
    const nombre = decodeURIComponent(res.headers.get("X-Filename") ?? "descarga.mp4");
    return new File([blob], nombre, { type: blob.type });
  }, []);

  const replaceTopVisualWithUpload = useCallback(async (visualIdx: number, file: File) => {
    const id = `asset-replace-${Date.now()}-${visualIdx}`;
    const kind = detectAssetKind(file);
    const previewUrl = URL.createObjectURL(file);
    // Para videos, detectamos la duración real antes de guardar
    let durationSec: number | undefined;
    if (kind === "video") {
      durationSec = await new Promise<number>((resolve) => {
        const v = document.createElement("video");
        v.preload = "metadata";
        v.onloadedmetadata = () => resolve(v.duration);
        v.onerror = () => resolve(0);
        v.src = previewUrl;
      });
    }
    const newAsset: ExtraAssetLocal = { id, kind, filename: file.name, file, previewUrl, durationSec };
    setExtraAssets((prev) => [...prev, newAsset]);
    setProject((p) => {
      if (!p.analysis?.topVisuals) return p;
      const visuals = p.analysis.topVisuals.map((v, i) =>
        i === visualIdx
          ? { ...v, kind: "asset" as const, assetId: id, imageUrl: undefined, query: undefined, credit: undefined, clipOffsetSec: 0 }
          : v
      );
      return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
    });
  }, []);

  const removeTopVisualImage = useCallback((visualIdx: number) => {
    setProject((p) => {
      if (!p.analysis?.topVisuals) return p;
      const visuals = p.analysis.topVisuals.map((v, i) =>
        i === visualIdx ? { ...v, kind: "kinetic" as const, assetId: undefined, imageUrl: undefined, query: undefined, credit: undefined } : v
      );
      return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
    });
  }, []);

  const setVisualClipOffset = useCallback((visualIdx: number, offsetSec: number) => {
    setProject((p) => {
      if (!p.analysis?.topVisuals) return p;
      const visuals = p.analysis.topVisuals.map((v, i) =>
        i === visualIdx ? { ...v, clipOffsetSec: offsetSec } : v
      );
      return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
    });
  }, []);

  /** Baja la URL pegada y la aplica a un segmento del panel superior. */
  const applyUrlToVisual = useCallback(async (visualIdx: number) => {
    const url = urlDraft.trim();
    if (!url) return;
    setUrlLoading(true);
    setUrlError(null);
    try {
      const file = await fetchMediaFromUrl(url);
      await replaceTopVisualWithUpload(visualIdx, file);
      setUrlInputFor(null);
      setUrlDraft("");
    } catch (e) {
      setUrlError(e instanceof Error ? e.message : String(e));
    } finally {
      setUrlLoading(false);
    }
  }, [urlDraft, fetchMediaFromUrl, replaceTopVisualWithUpload]);

  /** Baja la URL pegada y la suma como material extra. */
  const applyUrlToExtraAssets = useCallback(async () => {
    const url = urlDraft.trim();
    if (!url) return;
    setUrlLoading(true);
    setUrlError(null);
    try {
      const file = await fetchMediaFromUrl(url);
      addExtraAssets([file]);
      setUrlInputFor(null);
      setUrlDraft("");
    } catch (e) {
      setUrlError(e instanceof Error ? e.message : String(e));
    } finally {
      setUrlLoading(false);
    }
  }, [urlDraft, fetchMediaFromUrl, addExtraAssets]);

  // ─── Tramos de audio en off ──────────────────────────────────────────────
  // El usuario marca en qué partes del video no se ve al hablante. Fuera de
  // esos tramos vuelve el layout normal.

  const addVoiceOverRange = useCallback(() => {
    setProject((p) => {
      const f = p.form ?? defaultForm;
      const total = p.transcription?.duration ?? 0;
      if (total <= 0) return p;
      const nuevo = suggestVoiceOverSlot(f.voiceOverRanges ?? [], total);
      return {
        ...p,
        form: {
          ...f,
          voiceOverRanges: normalizeVoiceOverRanges([...(f.voiceOverRanges ?? []), nuevo], total),
        },
      };
    });
  }, []);

  const updateVoiceOverRange = useCallback((idx: number, patch: { startSec?: number; endSec?: number }) => {
    setProject((p) => {
      const f = p.form ?? defaultForm;
      const total = p.transcription?.duration ?? 0;
      const actuales = f.voiceOverRanges ?? [];
      // Sin normalizar acá: si el usuario está tipeando "0:5" camino a "0:50",
      // fusionar o descartar el tramo a mitad de la edición se siente roto.
      const editados = actuales.map((r, i) =>
        i === idx
          ? {
              ...r,
              startSec: Math.max(0, Math.min(patch.startSec ?? r.startSec, total)),
              endSec: Math.max(0, Math.min(patch.endSec ?? r.endSec, total)),
            }
          : r
      );
      return { ...p, form: { ...f, voiceOverRanges: editados } };
    });
  }, []);

  /** Al soltar el foco sí ordenamos y fusionamos solapados. */
  const commitVoiceOverRanges = useCallback(() => {
    setProject((p) => {
      const f = p.form ?? defaultForm;
      const total = p.transcription?.duration ?? 0;
      if (!f.voiceOverRanges || total <= 0) return p;
      return { ...p, form: { ...f, voiceOverRanges: normalizeVoiceOverRanges(f.voiceOverRanges, total) } };
    });
  }, []);

  const deleteVoiceOverRange = useCallback((idx: number) => {
    setProject((p) => {
      const f = p.form ?? defaultForm;
      return { ...p, form: { ...f, voiceOverRanges: (f.voiceOverRanges ?? []).filter((_, i) => i !== idx) } };
    });
  }, []);

  // ─── Agregar / borrar / reubicar segmentos del top panel ─────────────────
  // La IA propone una secuencia de segmentos, pero el usuario tiene que poder
  // sumar uno propio: un momento donde quiere mostrar algo puntual que la IA no
  // detectó. El slot sugerido cae en el hueco más grande de la línea de tiempo.

  // ➕ Agregar inserta un segmento nuevo SIN BLOQUEAR, y reflowea todo: si hay
  // segmentos bloqueados (🔒), quedan quietos y el resto se achica para hacerle
  // lugar al nuevo. Sin locks, el reflow simplemente redistribuye todo el
  // tiempo disponible entre todos los segmentos libres.
  const addTopVisual = useCallback(() => {
    setProject((p) => {
      if (!p.analysis || !p.transcription) return p;
      const actuales = p.analysis.topVisuals ?? [];
      const total = p.transcription.duration;
      const slot = suggestNewSegmentSlot(actuales, total);
      const nuevo: TopVisual = {
        atSec: slot.atSec,
        durationSec: slot.durationSec,
        id: nuevoId(),
        kind: "kinetic",
        text: "Segmento nuevo",
      };
      const insertado = insertTopVisual(actuales, nuevo);
      const reflowed = reflowTopVisuals(insertado, total);
      return { ...p, analysis: { ...p.analysis, topVisuals: reflowed } };
    });
  }, []);

  const deleteTopVisual = useCallback((visualIdx: number) => {
    setProject((p) => {
      if (!p.analysis?.topVisuals || !p.transcription) return p;
      const visuals = p.analysis.topVisuals.filter((_, i) => i !== visualIdx);
      // Reflow después de borrar: si el borrado dejó un hueco, los segmentos
      // libres vecinos se estiran para cubrirlo en vez de dejar el cartel del
      // título asomando en medio del video.
      const reflowed = reflowTopVisuals(visuals, p.transcription.duration);
      return { ...p, analysis: { ...p.analysis, topVisuals: reflowed } };
    });
  }, []);

  // 🔒 Bloquear fija el segmento en su lugar: ni agregar otro, ni borrar uno
  // vecino, ni "Regenerar visuales" (client-side) lo van a mover. Es lo que
  // pediste con "subo 2 videos, los dejo en lock, y el resto se reorganiza".
  const toggleLockTopVisual = useCallback((visualIdx: number) => {
    setProject((p) => {
      if (!p.analysis?.topVisuals || !p.transcription) return p;
      const visuals = p.analysis.topVisuals.map((v, i) => (i === visualIdx ? { ...v, locked: !v.locked } : v));
      const reflowed = reflowTopVisuals(visuals, p.transcription.duration);
      return { ...p, analysis: { ...p.analysis, topVisuals: reflowed } };
    });
  }, []);

  /** Edita los textos o la plantilla de un explicador. */
  const setExplicador = useCallback((visualIdx: number, explicador: Explicador) => {
    setProject((p) => {
      if (!p.analysis?.topVisuals) return p;
      const visuals = p.analysis.topVisuals.map((v, i) => (i === visualIdx ? { ...v, explicador, text: resumenExplicador(explicador) } : v));
      return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
    });
  }, []);

  /** Cómo se ve la pantalla en este segmento. undefined = como el resto del video. */
  const setPantallaSegmento = useCallback((visualIdx: number, pantalla: PantallaSegmento | undefined) => {
    setProject((p) => {
      if (!p.analysis?.topVisuals) return p;
      const visuals = p.analysis.topVisuals.map((v, i) => (i === visualIdx ? { ...v, pantalla } : v));
      return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
    });
  }, []);

  /** Edita atSec o durationSec de un segmento y reordena si hizo falta. */
  const setVisualTiming = useCallback((visualIdx: number, patch: { atSec?: number; durationSec?: number }) => {
    setProject((p) => {
      if (!p.analysis?.topVisuals || !p.transcription) return p;
      const total = p.transcription.duration;
      if (!Number.isFinite(total) || total <= 0) return p;
      // Si el segmento que se edita está bloqueado, mover su horario a mano es
      // justamente "reubicar el lock": el resto se reacomoda alrededor del
      // nuevo lugar. Si no está bloqueado, el ajuste queda local — no todos los
      // vecinos tienen por qué saltar cada vez que se afina un segmento suelto.
      const eraLocked = p.analysis.topVisuals[visualIdx]?.locked === true;
      const visuals = p.analysis.topVisuals
        .map((v, i) => {
          if (i !== visualIdx) return v;
          // Si el campo queda vacío, parseFloat("") devuelve NaN. `??` no lo
          // atrapa (NaN no es null), así que se colaba hasta el value del input
          // y React tiraba "Received NaN for the value attribute". Cualquier
          // número inválido se ignora y se conserva el valor anterior.
          const num = (nuevo: number | undefined, previo: number) =>
            typeof nuevo === "number" && Number.isFinite(nuevo) ? nuevo : previo;

          const atSec = Math.max(0, Math.min(num(patch.atSec, v.atSec), Math.max(0, total - 0.5)));
          // El mínimo de 0.5 también cubre el caso de poner un inicio más allá
          // del final: el segmento se acorta en vez de quedar en negativo.
          const durationSec = Math.max(0.5, Math.min(num(patch.durationSec, v.durationSec), Math.max(0.5, total - atSec)));
          return { ...v, atSec: +atSec.toFixed(2), durationSec: +durationSec.toFixed(2) };
        })
        .sort((a, b) => a.atSec - b.atSec);
      const final = eraLocked ? reflowTopVisuals(visuals, total) : visuals;
      return { ...p, analysis: { ...p.analysis, topVisuals: final } };
    });
  }, []);

  // ─── Rehacer UN solo segmento ────────────────────────────────────────────
  // Antes, para cambiar el tipo de un segmento había que regenerar todo y
  // perder el resto de los ajustes. Esto pide sólo ese tramo al backend y
  // reemplaza únicamente ese elemento de la lista.
  const [buscandoEn, setBuscandoEn] = useState<string | null>(null);
  const [rehaciendoIdx, setRehaciendoIdx] = useState<number | null>(null);

  const actualizarVisual = useCallback((visualIdx: number, g: (v: TopVisual) => TopVisual) => {
    setProject((p) => (p.analysis?.topVisuals ? { ...p, analysis: { ...p.analysis, topVisuals: p.analysis.topVisuals.map((v, i) => (i === visualIdx ? g(v) : v)) } } : p));
  }, []);

  const cambiarTipoDeSegmento = useCallback(async (visualIdx: number, nuevo: TopStrategy) => {
    const v = project.analysis?.topVisuals?.[visualIdx];
    if (!v || !project.transcription) return;

    // El explicador se arma acá mismo, sin backend: si en este tramo hay algo
    // dibujable lo completa solo; si no, queda una definición para editar.
    if (nuevo === "explicador") {
      const fin = v.atSec + v.durationSec;
      const words = project.transcription.words ?? [];
      const hallado = detectarExplicadores({ words, duration: project.transcription.duration }).find((d) => d.atSec < fin && d.atSec + d.durationSec > v.atSec);
      const dicho = contextoDe(words, v.atSec, fin, 0) || v.text;
      const explicador: Explicador = hallado?.explicador ?? { tipo: "definicion", concepto: v.text.split(" ").slice(0, 2).join(" ").slice(0, 28), texto: dicho.slice(0, 90) };
      setProject((p) => {
        if (!p.analysis?.topVisuals) return p;
        const visuals = p.analysis.topVisuals.map((x, i) =>
          i === visualIdx
            ? { ...x, kind: "explicador" as const, explicador, text: resumenExplicador(explicador), assetId: undefined, imageUrl: undefined, videoUrl: undefined, credit: undefined, razon: hallado?.motivo ?? "Lo pasaste a explicador vos: completá los textos." }
            : x
        );
        return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
      });
      return;
    }

    // La animación 3D sale de lo que se dice en ese tramo, sin backend.
    if (nuevo === "escena3d") {
      const dicho = contextoDe(project.transcription.words ?? [], v.atSec, v.atSec + v.durationSec, 0) || v.text;
      const id = plantillaPara(`${dicho} ${v.text}`) ?? "datos";
      actualizarVisual(visualIdx, (x) => ({ ...limpiarVisual(x), kind: "escena3d", escena: PLANTILLAS_3D[id].escena, razon: `La pasaste a 3D: ${PLANTILLAS_3D[id].nombre}.` }));
      return;
    }

    // A texto animado no hace falta pedirle nada al backend.
    if (nuevo === "kinetic") {
      setProject((p) => {
        if (!p.analysis?.topVisuals) return p;
        const visuals = p.analysis.topVisuals.map((x, i) =>
          i === visualIdx
            ? { ...x, kind: "kinetic" as const, assetId: undefined, imageUrl: undefined, videoUrl: undefined, credit: undefined, razon: "Lo pasaste a texto animado vos." }
            : x
        );
        return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
      });
      return;
    }

    setRehaciendoIdx(visualIdx);
    try {
      const meta: ExtraAssetMeta[] = nuevo === "asset"
        ? extraAssets.map(({ id, kind, filename, durationSec, preferredDurationSec, preferredMode }) => ({
            id, kind, filename, durationSec, preferredDurationSec, preferredMode,
          }))
        : [];
      // Le mandamos SOLO este segmento como si fuera todo el video, forzando la
      // estrategia elegida. Si es stock/unsplash/imagen, no mandamos extraAssets
      // para que Gemini no fuerce usar el video/foto subido por el usuario.
      const res = await fetch("/api/video/segment-visuals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcription: { text: contextoDe(project.transcription.words ?? [], v.atSec, v.atSec + v.durationSec, 0) || v.text || project.transcription.text.slice(0, 200), duration: Math.max(2, v.durationSec), language: "es", words: [] },
          extraAssets: meta,
          strategies: [nuevo],
          objective: (project.form ?? defaultForm).objective,
        }),
      });
      const { ok, data } = await safeJson(res);
      const nuevos = ok ? ((data as unknown as { topVisuals?: TopVisual[] }).topVisuals ?? []) : [];
      const elegido = nuevos.find((n) => n.kind === nuevo) ?? nuevos[0];

      if (!elegido) {
        logPaso({
          paso: `Cambiar el segmento ${visualIdx + 1} a ${nuevo}`, estado: "error",
          funcion: "cambiarTipoDeSegmento", endpoint: "POST /api/video/segment-visuals",
          detalle: ok ? "la API no devolvió ningún visual de ese tipo" : String(data.detail ?? data.error),
          hint: "Probá con otro tipo, o revisá que la key de esa fuente esté cargada.",
        });
        return;
      }

      setProject((p) => {
        if (!p.analysis?.topVisuals) return p;
        const visuals = p.analysis.topVisuals.map((x, i) =>
          i === visualIdx
            ? {
                // Se conservan los tiempos y el texto del segmento original:
                // el usuario cambió QUÉ se ve, no CUÁNDO.
                ...x,
                kind: elegido.kind,
                assetId: elegido.assetId,
                imageUrl: elegido.imageUrl,
                videoUrl: elegido.videoUrl,
                credit: elegido.credit,
                query: elegido.query,
                clipOffsetSec: elegido.clipOffsetSec,
                clipDurationSec: elegido.clipDurationSec,
                razon: `Lo cambiaste vos a ${nuevo}.`,
              }
            : x
        );
        return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
      });

      logPaso({
        paso: `Cambiar el segmento ${visualIdx + 1} a ${nuevo}`, estado: "ok",
        funcion: "cambiarTipoDeSegmento", endpoint: "POST /api/video/segment-visuals",
        detalle: `quedó como ${elegido.kind}`,
      });
    } catch (e) {
      logPaso({
        paso: `Cambiar el segmento ${visualIdx + 1} a ${nuevo}`, estado: "error",
        funcion: "cambiarTipoDeSegmento", detalle: String(e),
      });
    } finally {
      setRehaciendoIdx(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.analysis, project.transcription, project.form, extraAssets, logPaso]);

  /**
   * Mueve un segmento a otra posición de la secuencia.
   *
   * Los segmentos viven en la línea de tiempo, así que "moverlo al final" es
   * intercambiar su TRAMO con el del vecino: el contenido viaja, los tiempos se
   * quedan donde estaban. Así la línea de tiempo nunca queda con huecos.
   */
  const moverSegmento = useCallback((visualIdx: number, direccion: -1 | 1) => {
    setProject((p) => {
      const vs = p.analysis?.topVisuals;
      if (!p.analysis || !vs) return p;
      const destino = visualIdx + direccion;
      if (destino < 0 || destino >= vs.length) return p;

      const a = vs[visualIdx];
      const b = vs[destino];
      const copia = [...vs];
      // Intercambiamos el contenido, no los tiempos.
      copia[visualIdx] = { ...b, atSec: a.atSec, durationSec: a.durationSec };
      copia[destino] = { ...a, atSec: b.atSec, durationSec: b.durationSec };
      return { ...p, analysis: { ...p.analysis, topVisuals: copia } };
    });
  }, []);

  /**
   * Salta el contenido de un segmento directo a otra posición de la
   * secuencia (no necesariamente la de al lado) — sin esto, mover algo del
   * segmento 43 al 5 significaba clickear ↑ treinta y ocho veces. Mismo
   * criterio que moverSegmento: viaja el contenido, los horarios de cada
   * casillero de la línea de tiempo se quedan donde estaban.
   */
  const moverSegmentoA = useCallback((desde: number, hastaCrudo: number) => {
    setProject((p) => {
      const vs = p.analysis?.topVisuals;
      if (!p.analysis || !vs) return p;
      const hasta = Math.max(0, Math.min(vs.length - 1, hastaCrudo));
      if (hasta === desde) return p;

      const horarios = vs.map((v) => ({ atSec: v.atSec, durationSec: v.durationSec }));
      const contenidos = [...vs];
      const [movido] = contenidos.splice(desde, 1);
      contenidos.splice(hasta, 0, movido);
      const copia = contenidos.map((v, i) => ({ ...v, atSec: horarios[i].atSec, durationSec: horarios[i].durationSec }));
      return { ...p, analysis: { ...p.analysis, topVisuals: copia } };
    });
  }, []);

  /** Cambia el texto del segmento — es lo que se ve si queda en modo kinetic. */
  const setVisualText = useCallback((visualIdx: number, text: string) => {
    setProject((p) => {
      if (!p.analysis?.topVisuals) return p;
      const visuals = p.analysis.topVisuals.map((v, i) => (i === visualIdx ? { ...v, text } : v));
      return { ...p, analysis: { ...p.analysis, topVisuals: visuals } };
    });
  }, []);

  // Cleanup de los object URLs al desmontar
  useEffect(() => {
    return () => {
      extraAssets.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const FPS = 30;
  // La duración del preview sale de la ventana de trim, igual que en el export
  // (Root.tsx usa getTrimWindow), para que el Player muestre exactamente el clip
  // que se va a renderizar.
  const trimWin = getTrimWindow(
    { duration: project.transcription?.duration ?? 10 },
    project.form ?? defaultForm,
  );
  // Duración final = recorte menos silencios/muletillas cortados. Misma función
  // que usa Root.tsx en el export, así preview y MP4 duran lo mismo.
  const duracionFinal = getDuracionFinal(
    { duration: project.transcription?.duration ?? 10, words: project.transcription?.words ?? [], silencios: project.transcription?.silencios },
    project.form ?? defaultForm,
  );
  const totalFrames = project.transcription
    ? Math.max(30, Math.ceil(duracionFinal.durationSec * FPS))
    : 300;

  // ─── Upload + transcribe ──────────────────────────────────────────────────

  // Parsea la respuesta de forma segura. Si el server devuelve HTML (error Next.js)
  // en vez de JSON, devuelve el texto crudo como `detail` para que sea debuggeable.
  async function safeJson(res: Response): Promise<{ ok: boolean; data: Record<string, unknown> }> {
    const text = await res.text();
    try {
      return { ok: res.ok, data: JSON.parse(text) };
    } catch {
      return {
        ok: false,
        data: { error: `HTTP ${res.status} — respuesta no es JSON`, detail: text.slice(0, 300) },
      };
    }
  }

  const handleFile = useCallback(async (file: File) => {
    setStage("uploading");
    setError(undefined);
    resetTraza();

    const videoUrl = URL.createObjectURL(file);
    setProject((p) => ({ ...p, videoFile: file, videoUrl }));
    logPaso({
      paso: "Cargar el video", estado: "ok", funcion: "handleFile",
      detalle: `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB`,
    });

    // En paralelo con la transcripción: dónde está la cara, para no taparla.
    // Corre en esta compu; si falla, las tarjetas van en pantalla dividida.
    setProject((p) => (p.analysis?.rostro ? { ...p, analysis: { ...p.analysis, rostro: undefined } } : p));
    const rostroListo = detectarRostro(videoUrl).then(
      (rostro) => {
        logPaso({ paso: "Ubicar tu cara", estado: "ok", funcion: "handleFile → detectarRostro", detalle: `vista en ${rostro.muestras.length} momentos` });
        return rostro;
      },
      (e) => {
        logPaso({
          paso: "Ubicar tu cara", estado: "aviso", funcion: "handleFile → detectarRostro",
          detalle: e instanceof Error ? e.message : String(e),
          hint: "No frena nada: las tarjetas salen en pantalla dividida en vez de arriba de tu cabeza.",
        });
        return undefined;
      },
    );

    setStage("transcribing");

    const fd = new FormData();
    fd.append("file", file);

    try {
      // PASO 1 — Transcripción
      const res = await fetch("/api/video/transcribe", { method: "POST", body: fd });
      const { ok: ok1, data } = await safeJson(res);
      if (!ok1) {
        logPaso({
          paso: "Transcribir el audio", estado: "error",
          // El backend dice en qué etapa se cortó (guardar_tmp, extraer_audio,
          // groq_whisper...) — va al frente del detalle para verlo de un vistazo.
          funcion: `handleFile → ${typeof data.funcion === "string" ? data.funcion : "transcribe"}${typeof data.paso === "string" ? ` [paso: ${data.paso}]` : ""}`,
          endpoint: "POST /api/video/transcribe",
          detalle: String(data.detail ?? data.error),
          hint: typeof data.hint === "string" ? data.hint : "Mirá la terminal donde corre npm run dev para el stack completo.",
        });
        setError(`✅ Video subido · ❌ Transcripción falló: ${data.detail ?? data.error}`);
        setStage("error");
        return;
      }

      const trans = data as unknown as TranscriptionResult;
      const cantPalabras = Array.isArray(trans.words) ? trans.words.length : 0;
      logPaso({
        paso: "Transcribir el audio",
        estado: cantPalabras === 0 ? "aviso" : "ok",
        funcion: "handleFile", endpoint: "POST /api/video/transcribe",
        detalle: `${cantPalabras} palabras · ${(trans.duration ?? 0).toFixed(1)}s`,
        hint: cantPalabras === 0
          ? "Whisper no detectó habla. El video se puede editar igual, pero sin subtítulos ni segmentos automáticos: los visuales van a ser texto animado."
          : undefined,
      });
      if (trans.silenciosError) {
        logPaso({
          paso: "Medir silencios del audio", estado: "aviso",
          funcion: "transcribe/POST → detectarSilencios", endpoint: "POST /api/video/transcribe",
          detalle: trans.silenciosError,
          hint: "No frena nada: \"Quitar silencios\" va a cortar sólo por los huecos entre palabras, que es menos preciso.",
        });
      }

      setProject((p) => ({ ...p, transcription: trans }));
      setStage("analyzing");

      // PASO 2 — Análisis con Gemini
      const extraAssetsMeta: ExtraAssetMeta[] = extraAssets.map(({ id, kind, filename, durationSec, preferredDurationSec, preferredMode, entradaSec, salidaSec }) => ({
        id, kind, filename, durationSec, preferredDurationSec, preferredMode, entradaSec, salidaSec,
      }));
      // Los visuales no dependen del análisis: salen a la vez y se ahorra esa espera.
      const visualesListos = generateTopVisualsFor(trans, extraAssetsMeta, (project.form ?? defaultForm).topStrategies);
      const res2 = await fetch("/api/video/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcription: data, form: project.form ?? defaultForm, extraAssets: extraAssetsMeta }),
      });
      const { ok: ok2, data: analysis } = await safeJson(res2);

      // Si el análisis falla NO abortamos: sin él se pierden caption y efectos,
      // pero el video se puede armar igual con los visuales del panel superior.
      // Antes cortaba acá y el usuario se quedaba sin nada.
      let analysisTyped: VideoAnalysis;
      if (!ok2) {
        logPaso({
          paso: "Analizar con IA (título, caption, efectos)", estado: "error",
          funcion: "handleFile", endpoint: "POST /api/video/analyze",
          detalle: String(analysis.detail ?? analysis.error),
          hint: "Sigo igual con lo que se pueda: vas a tener el video y los visuales, pero sin caption ni efectos automáticos. Probá 'Regenerar visuales' más tarde.",
        });
        analysisTyped = {
          title: file.name.replace(/\.[^.]+$/, ""),
          caption: "", hashtags: [], effects: [],
        };
      } else {
        analysisTyped = analysis as unknown as VideoAnalysis;
        logPaso({
          paso: "Analizar con IA (título, caption, efectos)", estado: "ok",
          funcion: "handleFile", endpoint: "POST /api/video/analyze",
          detalle: `“${analysisTyped.title}” · ${analysisTyped.effects?.length ?? 0} efectos`,
        });
      }
      setProject((p) => ({ ...p, analysis: analysisTyped }));

      // PASO 3 — Generar top visuals (Unsplash/Imagen/Stock/Kinetic alternados)
      const visuals = await visualesListos;

      // Nunca dejar el panel en blanco: si no vinieron visuales, se arma una
      // secuencia de texto animado con la transcripción para que el video
      // igual tenga algo arriba.
      const finales = conExplicadores(
        visuals && visuals.length > 0 ? visuals : fallbackKinetic(trans, analysisTyped.title),
        trans, (project.form ?? defaultForm).topStrategies,
      );
      const rostro = await rostroListo;
      if (!visuals || visuals.length === 0) {
        logPaso({
          paso: "Aplicar visuales al proyecto", estado: "aviso",
          funcion: "handleFile → fallbackKinetic",
          detalle: `Sin visuales de las estrategias; generé ${finales.length} segmentos de texto animado`,
          hint: "Abrí el panel amarillo de arriba para ver por qué falló cada estrategia.",
        });
      } else {
        logPaso({
          paso: "Aplicar visuales al proyecto", estado: "ok",
          funcion: "handleFile", detalle: `${finales.length} segmentos aplicados`,
        });
      }

      setProject((p) => ({
        ...p,
        analysis: { ...(p.analysis ?? analysisTyped), topVisuals: conIds(finales), rostro },
      }));

      setStage("ready");
    } catch (e) {
      logPaso({
        paso: "Procesar el video", estado: "error",
        funcion: "handleFile", detalle: String(e),
        hint: "Error inesperado antes de terminar. El detalle de arriba dice en qué paso se cortó.",
      });
      setError(`❌ Error de red inesperado: ${String(e)}`);
      setStage("error");
    }
  }, [project.form, extraAssets, logPaso, resetTraza]);

  // Explicadores del motor local: se suman arriba de lo que haya elegido la IA (o
  // del texto de respaldo si no hubo IA). Gratis y sin internet.
  function conExplicadores(visuals: TopVisual[], trans: TranscriptionResult, strategies?: TopStrategy[]): TopVisual[] {
    if (!(strategies ?? []).includes("explicador")) return visuals;
    try {
      const out = aplicarExplicadores(visuals, limitarExplicadores(detectarExplicadores(trans), visuals));
      const n = out.filter((v) => v.kind === "explicador").length;
      logPaso({
        paso: "Dibujar lo que explicás", estado: "ok", funcion: "conExplicadores → detectarExplicadores",
        detalle: n > 0 ? `${n} explicador(es)` : "no encontré datos, pasos, comparaciones ni definiciones claras",
        hint: n > 0 ? undefined : "Podés pasar cualquier segmento a 🧩 Explicador y completarlo a mano.",
      });
      return out;
    } catch (e) {
      logPaso({ paso: "Dibujar lo que explicás", estado: "error", funcion: "conExplicadores → detectarExplicadores", detalle: String(e), hint: "Sigo con los visuales de siempre." });
      return visuals;
    }
  }

  // ─── Generar topVisuals (alternando estrategias) ─────────────────────────
  // Llamado tras transcribe+analyze, y opcionalmente cuando el usuario re-analiza
  // o cambia las estrategias activas.
  async function generateTopVisualsFor(
    transcription: TranscriptionResult,
    extraAssetsMeta: ExtraAssetMeta[],
    strategies?: TopStrategy[],
    lockedVisuals?: TopVisual[],
  ): Promise<TopVisual[] | null> {
    setTopVisualsLoading(true);
    setTopVisualsError(null);
    try {
      const res = await fetch("/api/video/segment-visuals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcription,
          extraAssets: extraAssetsMeta,
          strategies,
          // Sin esto el orquestador no sabe si armar algo viral o educativo.
          objective: (project.form ?? defaultForm).objective,
          // Segmentos que el usuario bloqueó (🔒): "Regenerar" no los toca.
          lockedVisuals: lockedVisuals?.filter((v) => v.locked),
        }),
      });
      const { ok, data } = await safeJson(res);
      if (!ok) {
        logPaso({
          paso: "Buscar visuales para el panel superior", estado: "error",
          funcion: "generateTopVisualsFor", endpoint: "POST /api/video/segment-visuals",
          detalle: String(data.detail ?? data.error),
          hint: typeof data.hint === "string"
            ? data.hint
            : "La API no devolvió visuales. Se va a usar texto animado como respaldo.",
        });
        setTopVisualsError(`✅ Analizado · ❌ Visuales top falló: ${data.detail ?? data.error}`);
        setVisualsReport(null);
        return null;
      }
      const parsed = data as unknown as {
        topVisuals: TopVisual[];
        diagnostics?: SegmentDiagnostic[];
        estrategiasDescartadas?: string[];
        materialPropio?: { subidos: number; usados: number; reubicados: string[]; sinLugar: string[] };
        resumen?: { segmentos: number; conImagen: number; conVideo: number; soloTexto: number; degradados: number };
      };
      setVisualsReport(
        parsed.resumen
          ? {
              diagnostics: parsed.diagnostics ?? [],
              estrategiasDescartadas: parsed.estrategiasDescartadas ?? [],
              materialPropio: parsed.materialPropio,
              resumen: parsed.resumen,
            }
          : null
      );

      // Qué pasó con lo que subió el usuario. Antes esto era invisible: subías
      // un video, no aparecía, y no había forma de saber por qué.
      const mp = parsed.materialPropio;
      if (mp && mp.subidos > 0) {
        logPaso({
          paso: "Ubicar tu material propio",
          estado: mp.sinLugar.length > 0 ? "aviso" : "ok",
          funcion: "orquestar", endpoint: "POST /api/video/segment-visuals",
          detalle: `${mp.usados} de ${mp.subidos} archivo(s) colocados` +
            (mp.reubicados.length > 0 ? ` · reubiqué a mano: ${mp.reubicados.join(", ")}` : "") +
            (mp.sinLugar.length > 0 ? ` · sin lugar: ${mp.sinLugar.join(", ")}` : ""),
          hint: mp.sinLugar.length > 0
            ? "No hay suficientes segmentos para todos tus archivos. Agregá segmentos con ➕ o subí menos material."
            : undefined,
        });
      }
      const r = parsed.resumen;
      logPaso({
        paso: "Buscar visuales para el panel superior",
        estado: !r || r.segmentos === 0 ? "aviso" : r.degradados > 0 ? "aviso" : "ok",
        funcion: "generateTopVisualsFor", endpoint: "POST /api/video/segment-visuals",
        detalle: r
          ? `${r.segmentos} segmentos · ${r.conVideo} video · ${r.conImagen} imagen · ${r.soloTexto} texto · ${r.degradados} degradados`
          : `${(parsed.topVisuals ?? []).length} segmentos`,
        hint: r && r.degradados > 0
          ? "Algún segmento no pudo usar su estrategia. El panel amarillo dice cuál y por qué."
          : (!r || r.segmentos === 0)
          ? "La API respondió sin segmentos. Se usa texto animado de respaldo."
          : undefined,
      });
      return parsed.topVisuals;
    } catch (e) {
      logPaso({
        paso: "Buscar visuales para el panel superior", estado: "error",
        funcion: "generateTopVisualsFor", endpoint: "POST /api/video/segment-visuals",
        detalle: String(e),
        hint: "No se pudo llegar al backend. ¿Sigue corriendo npm run dev?",
      });
      setTopVisualsError(`❌ Visuales top error de red: ${String(e)}`);
      return null;
    } finally {
      setTopVisualsLoading(false);
    }
  }

  // Botón para regenerar SOLO los visuales del top (sin re-transcribir ni re-analizar).
  // Útil cuando el usuario tilda/destilda estrategias.
  const regenerateTopVisuals = useCallback(async () => {
    if (!project.transcription) {
      logPaso({
        paso: "Regenerar visuales", estado: "error",
        funcion: "regenerateTopVisuals",
        detalle: "No hay transcripción cargada",
        hint: "Subí y procesá un video primero.",
      });
      return;
    }
    const meta: ExtraAssetMeta[] = extraAssets.map(({ id, kind, filename, durationSec, preferredDurationSec, preferredMode, entradaSec, salidaSec }) => ({
      id, kind, filename, durationSec, preferredDurationSec, preferredMode, entradaSec, salidaSec,
    }));
    // Lo que esté bloqueado en el editor ahora mismo viaja tal cual: "Regenerar"
    // no puede pisar un segmento que el usuario ya fijó a mano.
    const locked = (project.analysis?.topVisuals ?? []).filter((v) => v.locked);
    const visuals = await generateTopVisualsFor(project.transcription, meta, (project.form ?? defaultForm).topStrategies, locked);

    // Antes esto era `p.analysis ? {...} : p.analysis`: si el análisis había
    // fallado, los visuales recién traídos se descartaban EN SILENCIO y parecía
    // que el botón no hacía nada. Ahora, si no hay análisis, se crea uno mínimo.
    const finales = conExplicadores(
      visuals && visuals.length > 0 ? visuals : fallbackKinetic(project.transcription, project.analysis?.title),
      project.transcription, (project.form ?? defaultForm).topStrategies,
    );

    setProject((p) => {
      const base: VideoAnalysis = p.analysis ?? {
        title: "Video", caption: "", hashtags: [], effects: [],
      };
      return { ...p, analysis: { ...base, topVisuals: conIds(finales) } };
    });

    logPaso({
      paso: "Regenerar visuales",
      estado: visuals && visuals.length > 0 ? "ok" : "aviso",
      funcion: "regenerateTopVisuals", endpoint: "POST /api/video/segment-visuals",
      detalle: `${finales.length} segmentos aplicados${visuals && visuals.length > 0 ? "" : " (texto animado de respaldo)"}`,
      hint: visuals && visuals.length > 0 ? undefined : "Ninguna estrategia devolvió contenido. El panel amarillo dice el motivo de cada una.",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.transcription, project.form, project.analysis, extraAssets, logPaso]);

  // Re-analyze cuando cambian los assets extra después de la transcripción inicial
  const reanalyzeWithAssets = useCallback(async () => {
    if (!project.transcription) return;
    setReanalyzing(true);
    try {
      const extraAssetsMeta: ExtraAssetMeta[] = extraAssets.map(({ id, kind, filename, durationSec, preferredDurationSec, preferredMode, entradaSec, salidaSec }) => ({
        id, kind, filename, durationSec, preferredDurationSec, preferredMode, entradaSec, salidaSec,
      }));
      const res = await fetch("/api/video/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcription: project.transcription, form: project.form ?? defaultForm, extraAssets: extraAssetsMeta }),
      });
      const { ok, data: analysis } = await safeJson(res);
      if (ok) setProject((p) => ({ ...p, analysis: { ...(analysis as unknown as VideoAnalysis), topVisuals: p.analysis?.topVisuals, rostro: p.analysis?.rostro } }));
      else setError(`✅ Transcripto · ❌ Re-análisis falló: ${analysis.detail ?? analysis.error}`);
    } finally {
      setReanalyzing(false);
    }
  }, [project.transcription, project.form, extraAssets]);

  // Soltar varios archivos en la zona del video principal era una trampa: se
  // quedaba con el primero y descartaba el resto SIN DECIR NADA. El usuario
  // creía haber subido dos videos y solo entraba uno.
  //
  // Total Edit trabaja sobre UN video principal (es el que se transcribe y
  // marca el ritmo). Los demás tienen sentido como material extra, así que en
  // vez de tirarlos los mandamos ahí y lo avisamos.
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const todos = Array.from(e.dataTransfer.files);
    if (todos.length === 0) return;

    const videos = todos.filter((f) => f.type.startsWith("video/"));
    const otros = todos.filter((f) => f.type.startsWith("image/"));

    if (videos.length === 0) {
      setError(
        otros.length > 0
          ? `❌ Eso no es un video. Soltaste ${otros.length} imagen(es) — van en “Material extra”, más abajo.`
          : "❌ El archivo no es un video. Aceptamos MP4, MOV o WebM."
      );
      setStage("error");
      return;
    }

    const [principal, ...resto] = videos;
    const extras = [...resto, ...otros];

    if (extras.length > 0) {
      // El resto entra como b-roll en lugar de perderse.
      addExtraAssets(extras);
      setAvisoUpload(
        `Soltaste ${todos.length} archivos. Tomé “${principal.name}” como video principal ` +
        `(es el que se transcribe) y sumé ${extras.length} como material extra para el panel superior. ` +
        `Si querías otro como principal, reiniciá y soltalo solo.`
      );
    } else {
      setAvisoUpload(null);
    }

    handleFile(principal);
  }, [handleFile, addExtraAssets]);

  const form = project.form ?? defaultForm;
  const setForm = (f: Partial<VideoForm>) => {
    setProject((p) => ({ ...p, form: { ...form, ...f } }));
    try {
      if (f.brandLogoUrl !== undefined) {
        if (f.brandLogoUrl) localStorage.setItem("te_brand_logo", f.brandLogoUrl);
        else localStorage.removeItem("te_brand_logo");
      }
      if (f.customPalette !== undefined) {
        if (f.customPalette) localStorage.setItem("te_custom_palette", JSON.stringify(f.customPalette));
        else localStorage.removeItem("te_custom_palette");
      }
    } catch { /* ignore */ }
  };

  const esRecomendada = (["layout", "subtitleStyle", "subtitlePosition", "quitarSilencios"] as const).every((k) => form[k] === EDICION_RECOMENDADA[k])
    && (form.portada ?? true) && (["stock", "unsplash", "wiki", "escena3d"] as const).every((k) => (form.topStrategies ?? []).includes(k));
  const versiones = useMemo(
    () => (project.transcription ? sugerirVersiones(project.transcription, project.analysis?.topVisuals) : []),
    [project.transcription, project.analysis?.topVisuals],
  );
  const avisos = useMemo(
    () => (project.transcription && project.analysis ? revisarEdicion(project.transcription, project.analysis, project.form ?? defaultForm) : []),
    [project.transcription, project.analysis, project.form],
  );

  const toggleEffect = (effect: EffectType) => {
    const current = form.effects ?? [];
    setForm({
      effects: current.includes(effect)
        ? current.filter((e) => e !== effect)
        : [...current, effect],
    });
  };

  // ─── Bot, deshacer y cabezal ───────────────────────────────────────────────
  const playerRef = useRef<PlayerRef>(null);
  const visualesActuales = project.analysis?.topVisuals;
  const foto = useMemo(() => (stage === "ready" && visualesActuales ? { visuals: visualesActuales, form: project.form ?? defaultForm } : null), [stage, visualesActuales, project.form]);
  const historial = useHistorial(
    foto,
    (a, b) => a.visuals === b.visuals && a.form === b.form,
    useCallback((f: { visuals: TopVisual[]; form: VideoForm }) => setProject((p) => (p.analysis ? { ...p, form: f.form, analysis: { ...p.analysis, topVisuals: f.visuals } } : p)), []),
  );
  const tramosFinales = useMemo(
    () => tramosConservados(duracionFinal.cortes, trimWin.durationSec), // los cortes ya vienen en tiempo de la ventana
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [duracionFinal.durationSec, trimWin.startSec, trimWin.durationSec],
  );
  /** Segundo del video ORIGINAL donde está parado el preview (los segmentos usan ese tiempo). */
  const cabezal = useCallback(() => trimWin.startSec + tiempoOriginal((playerRef.current?.getCurrentFrame() ?? 0) / FPS, tramosFinales), [trimWin.startSec, tramosFinales]);
  const verEn = useCallback((sec: number, reproducir = false) => {
    playerRef.current?.seekTo(Math.max(0, Math.round((mapearTiempo(sec - trimWin.startSec, tramosFinales) + 0.02) * FPS)));
    if (reproducir) playerRef.current?.play();
  }, [trimWin.startSec, tramosFinales]);

  const armarPedido = useCallback((orden: string, seg: number) => {
    const words = project.transcription?.words ?? [];
    return {
      orden, cabezal: seg, total: project.transcription?.duration ?? 0,
      segmentos: (visualesActuales ?? []).map((v, i) => ({
        n: i + 1, de: v.atSec, a: v.atSec + v.durationSec, dice: contextoDe(words, v.atSec, v.atSec + v.durationSec, 0),
        muestra: queMuestra(v, extraAssets.find((a) => a.id === v.assetId)?.filename), escena: v.kind === "escena3d" ? v.escena : undefined, explicador: v.kind === "explicador" ? v.explicador : undefined, fijo: v.locked, pantalla: v.pantalla,
      })),
      ajustes: { ...Object.fromEntries((Object.keys(AJUSTES) as (keyof typeof AJUSTES)[]).map((k) => [k, form[k]]).filter(([, v]) => v !== undefined)), ...(form.acabado ? { acabado: form.acabado } : {}) },
    };
  }, [project.transcription, visualesActuales, extraAssets, form]);

  const aplicarDelBot = async (ops: Op[], ids: string[]) => {
    const total = project.transcription?.duration ?? 0;
    if (ops.some((o) => o.op === "regenerar")) { historial.separar(); await regenerateTopVisuals(); return { hechos: ["armé de nuevo los visuales"], fallas: [] }; }
    // Se calcula afuera de setProject: React puede correr esa función dos veces.
    const r = aplicarOps(visualesActuales ?? [], form, ops, ids, total);
    if (r.hechos.length > 0) {
      historial.separar();
      setProject((p) => (p.analysis ? { ...p, form: r.form, analysis: { ...p.analysis, topVisuals: r.visuals } } : p));
      const n = ops.find((o): o is Op & { n: number } => "n" in o && typeof o.n === "number")?.n;
      const tocado = n ? r.visuals.find((v) => v.id === ids[n - 1]) : undefined;
      if (tocado) setTimeout(() => verEn(Math.max(0, tocado.atSec - 0.3), true), 120);
    }
    logPaso({ paso: "Orden al bot", estado: r.fallas.length ? "aviso" : "ok", funcion: "aplicarDelBot → aplicarOps", detalle: [...r.hechos, ...r.fallas].join(" · ") || "sin cambios" });
    return { hechos: r.hechos, fallas: r.fallas };
  };
  const ponerOpcion = useCallback((id: string, h: Hallazgo) => {
    historial.separar();
    setProject((p) => (p.analysis?.topVisuals ? { ...p, analysis: { ...p.analysis, topVisuals: p.analysis.topVisuals.map((v) => (v.id === id ? ponerHallazgo(v, h) : v)) } } : p));
    const v = visualesActuales?.find((x) => x.id === id);
    if (v) setTimeout(() => verEn(v.atSec + 0.5), 120);
  }, [historial, visualesActuales, verEn]);

  const isReady = stage === "ready" && project.transcription && project.analysis && project.videoUrl;

  // ─── Export MP4 (job async + polling) ────────────────────────────────────
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  // Progreso 0-1 + mensaje legible. Se actualiza con polling a /status.
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportMessage, setExportMessage] = useState<string>("");

  async function handleExport() {
    if (!project.videoFile || !project.transcription || !project.analysis) return;
    setExportLoading(true);
    setExportError(null);
    setExportProgress(0);
    setExportMessage("Subiendo video...");
    try {
      const fd = new FormData();
      fd.append("file", project.videoFile);
      const extraAssetsMeta: ExtraAssetMeta[] = extraAssets.map(({ id, kind, filename, durationSec, preferredDurationSec, preferredMode, entradaSec, salidaSec }) => ({
        id, kind, filename, durationSec, preferredDurationSec, preferredMode, entradaSec, salidaSec,
      }));
      fd.append("payload", JSON.stringify({
        transcription: project.transcription,
        analysis: project.analysis,
        form: project.form ?? defaultForm,
        extraAssetsMeta,
      }));
      for (const a of extraAssets) {
        fd.append(`extra_${a.id}`, a.file, a.filename);
      }
      if (musicFile) {
        fd.append("music", musicFile, musicFile.name);
      }

      // PASO 1 — Encolar job (devuelve { jobId } inmediatamente)
      const res = await fetch("/api/video/export", { method: "POST", body: fd });
      if (!res.ok) {
        const { data: err } = await safeJson(res);
        setExportError(`✅ Transcripto · ✅ Analizado · ❌ Render falló: ${err.detail ?? err.error ?? "error desconocido"}`);
        return;
      }
      const { data } = await safeJson(res);
      const jobId = (data as { jobId?: string }).jobId;
      const filename = (data as { filename?: string }).filename ?? `total-edit-${Date.now()}.mp4`;
      if (!jobId) {
        setExportError("❌ Server no devolvió jobId — refrescá y reintentá");
        return;
      }

      // PASO 2 — Polling cada 800ms hasta done|error
      setExportMessage("Render encolado...");
      const POLL_MS = 800;
      // Timeout máximo: 30 minutos. Renders largos con OffthreadVideo + ffmpeg
      // pueden pasar de 10 min en videos de >2 min con muchos efectos.
      const MAX_POLLS = (30 * 60 * 1000) / POLL_MS;
      let polls = 0;
      while (true) {
        if (polls++ > MAX_POLLS) {
          setExportError("❌ Render tardó más de 10 minutos — abortando polling");
          return;
        }
        await new Promise((r) => setTimeout(r, POLL_MS));
        const sRes = await fetch(`/api/video/export/status?jobId=${encodeURIComponent(jobId)}`);
        const { ok, data: sData } = await safeJson(sRes);
        if (!ok) {
          setExportError(`❌ Polling falló: ${sData.error ?? "estado desconocido"}`);
          return;
        }
        const status = (sData as { status?: string }).status;
        if (status === "done") {
          setExportProgress(1);
          setExportMessage("✅ Listo, descargando...");
          break;
        }
        if (status === "error") {
          const e = sData as { step?: string; error?: string; hint?: string };
          setExportError(`❌ Render falló en paso "${e.step}": ${e.error ?? "error desconocido"}${e.hint ? ` — ${e.hint}` : ""}`);
          return;
        }
        // running / queued
        const p = typeof (sData as { progress?: unknown }).progress === "number"
          ? (sData as { progress: number }).progress
          : 0;
        const msg = (sData as { message?: string }).message ?? "Procesando...";
        setExportProgress(p);
        setExportMessage(msg);
      }

      // PASO 3 — Descargar el MP4 final
      const dRes = await fetch(`/api/video/export/download?jobId=${encodeURIComponent(jobId)}`);
      if (!dRes.ok) {
        const { data: err } = await safeJson(dRes);
        setExportError(`✅ Render OK · ❌ Descarga falló: ${err.detail ?? err.error ?? "error desconocido"}`);
        return;
      }
      const finalBlob = await dRes.blob();
      const url = URL.createObjectURL(finalBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(`Error de red: ${String(e)}`);
    } finally {
      setExportLoading(false);
    }
  }

  function captureFrame() {
    const video = hiddenVideoRef.current;
    const canvas = captureCanvasRef.current;
    if (!video || !canvas) return;
    // Sincronizar tiempo con el slider
    video.currentTime = frameSeekSec;
    const doCapture = () => {
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      setCapturedFrameUrl(canvas.toDataURL("image/jpeg", 0.85));
    };
    if (Math.abs(video.currentTime - frameSeekSec) < 0.1) {
      doCapture();
    } else {
      video.addEventListener("seeked", doCapture, { once: true });
    }
  }

  async function handleGenerateThumbnail() {
    if (!project.transcription?.text) return;
    setThumbnailLoading(true);
    setThumbnailError(null);
    setThumbnail(null);
    try {
      const res = await fetch("/api/video/thumbnail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcriptionText: project.transcription.text,
          title: project.analysis?.title,
          objective: project.form?.objective,
          platform: "instagram",
          frameUrl: capturedFrameUrl ?? undefined,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setThumbnailError(`Error ${res.status}: ${err.error ?? "no se pudo generar"}`);
        return;
      }
      const data = await res.json();
      setThumbnail(data);
    } catch (e) {
      setThumbnailError(`Error de red: ${String(e)}`);
    } finally {
      setThumbnailLoading(false);
    }
  }

  return (
    <div className="min-h-screen" style={{ background: BRAND.colors.lightGray, fontFamily: `${BRAND.fonts.body}, sans-serif` }}>

      {/* Elementos ocultos para captura de frames */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        ref={hiddenVideoRef}
        src={project.videoUrl ?? undefined}
        style={{ display: "none" }}
        preload="metadata"
        muted
      />
      <canvas ref={captureCanvasRef} style={{ display: "none" }} />

      {/* Header */}
      <header style={{ background: BRAND.colors.white, borderBottom: `3px solid ${BRAND.colors.primary}`, padding: "16px 32px", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 8, height: 32, background: `linear-gradient(180deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`, borderRadius: 4 }} />
        <span style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy }}>All Aideas</span>
        <span style={{ color: BRAND.colors.gray, margin: "0 8px" }}>·</span>
        <span style={{ fontSize: 16, color: BRAND.colors.dark }}>Editor de Video IA</span>
        <button
          onClick={() => {
            const d = document.getElementById("guia-uso") as HTMLDetailsElement | null;
            if (d) {
              d.open = true;
              d.scrollIntoView({ behavior: "smooth", block: "start" });
            }
          }}
          style={{
            marginLeft: "auto",
            background: BRAND.colors.primary,
            color: BRAND.colors.white,
            fontSize: 13,
            fontWeight: 700,
            border: "none",
            borderRadius: 8,
            padding: "8px 14px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 6,
            boxShadow: "0 2px 8px rgba(255,147,30,0.3)",
          }}
        >
          <span>📖</span> Guía de uso
        </button>
        <Link href="/" style={{ fontSize: 13, color: BRAND.colors.gray, textDecoration: "none", marginLeft: 16 }}>← Inicio</Link>
      </header>

      {/* ── PANEL DE AYUDA INTERACTIVO ── */}
      <div className="max-w-6xl mx-auto px-8 pt-6">
        <details id="guia-uso" style={{ background: BRAND.colors.white, borderRadius: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: `1px solid ${BRAND.colors.lightGray}`, overflow: "hidden" }}>
          <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 700, color: BRAND.colors.white, listStyle: "none", display: "flex", alignItems: "center", gap: 8, padding: "14px 20px", background: "linear-gradient(90deg, #FF6F00 0%, #FFA800 100%)" }}>
            <span style={{ fontSize: 18 }}>📖</span>
            <span>Cómo usar el editor de video — paso a paso</span>
            <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 500, opacity: 0.9 }}>(clic para expandir)</span>
          </summary>

          <div style={{ padding: "16px 20px 20px", fontSize: 13, color: BRAND.colors.dark, lineHeight: 1.6 }}>

            {/* Subir video */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                1️⃣ Subí el video y procesá
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Arrastrá el video al área punteada (MP4, MOV o WebM, hasta 500MB).</li>
                <li>Elegí objetivo, formato, subtítulos y efectos.</li>
                <li>Mirá el indicador de estado:</li>
              </ul>
              <table style={{ marginTop: 8, width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
                <tbody>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}`, fontWeight: 600 }}>🎙️ Transcribiendo</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.gray }}>Whisper procesa el audio (muy rápido)</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}`, fontWeight: 600 }}>🤖 Analizando</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.gray }}>Gemini decide zoom, B&W, highlights</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}`, fontWeight: 600 }}>✅ Listo</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.gray }}>Aparece el preview, podés exportar MP4</td></tr>
                </tbody>
              </table>
            </div>

            {/* Recorte in/out */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                ✂️ Recortar: elegí desde y hasta qué segundo
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>El panel <strong>Recorte del video</strong> aparece recién <em>después</em> de subir el video (necesita saber cuánto dura).</li>
                <li>Escribí los tiempos como <code style={{ background: BRAND.colors.lightGray, padding: "1px 6px", borderRadius: 4 }}>1:20</code> o como <code style={{ background: BRAND.colors.lightGray, padding: "1px 6px", borderRadius: 4 }}>80</code> — son lo mismo.</li>
                <li>Ejemplo: <strong>Desde 0:20 · Hasta 0:50</strong> exporta un clip de 30 segundos.</li>
                <li>Los subtítulos, efectos y visuales del panel superior se recortan y se corren solos. No hay que reajustar nada a mano.</li>
                <li>El preview de la derecha ya muestra el tramo recortado: lo que ves es lo que se exporta.</li>
                <li><strong>↺ Video completo</strong> deshace el recorte.</li>
                <li><strong>✂️ Quitar silencios y muletillas</strong> (en el mismo panel): saca las pausas largas y los &ldquo;eh&rdquo;, &ldquo;mmm&rdquo; y pega el resto de corrido. Elegís <strong>Suave</strong> (pausas de 1s o más), <strong>Normal</strong> (más de 0,6s) o <strong>Fuerte</strong> (casi todo el aire). Te dice cuántos segundos ahorra. Si el video tiene música o partes sin voz, esas partes también cuentan como silencio: si se lleva más de la mitad, aparece un aviso.</li>
              </ul>
            </div>

            {/* Audio en off */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                🎙️ Audio en off (voz sin cámara)
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Sigue sonando <strong>tu voz</strong>, pero en pantalla se ve el <strong>visual que vos elegís</strong> a cuadro completo en vez de tu cara.</li>
                <li><strong>Todo el video en off</strong> — el check de arriba, para narraciones enteras sin cámara.</li>
                <li><strong>Solo en ciertos tramos</strong> — <strong>➕ Agregar tramo</strong> y ponés desde/hasta. Es el caso típico: arrancás en cámara, en el medio va un video lindo que conseguiste, y al final volvés.</li>
                <li>Ejemplo: sin tramos de 0 a 0:20 → tramo en off de <code>0:20</code> a <code>0:50</code> → sin tramos de 0:50 al final. Da: pantalla dividida, después pantalla completa, después dividida otra vez.</li>
                <li>Si cargás tramos, <strong>ellos mandan</strong> y el check de “todo el video” se ignora.</li>
                <li>Los tramos que se pisan <strong>se fusionan solos</strong>, así el layout no parpadea en el borde.</li>
                <li>Tu voz <strong>no se corta</strong> en los cambios de tramo: la pista de audio corre continua de punta a punta.</li>
                <li>Dentro de un tramo en off los subtítulos bajan solos, para no taparse con el texto del visual.</li>
              </ul>
            </div>

            {/* Segmentos del panel superior */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                ➕ Agregar y editar segmentos
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Va <strong>un solo video principal</strong> — es el que se transcribe. Si soltás varios, el primero queda como principal y el resto se suman como material extra, con un cartel que te lo avisa.</li>
                <li>En <strong>Material extra</strong>, cada archivo tiene <strong>entra</strong> y <strong>sale</strong>: escribís en qué segundo del video principal aparece y en cuál se va (<code>0:20</code> o <code>20</code>, da igual). <strong>Eso manda sobre la IA.</strong> Si los dejás vacíos, ella elige el momento. Si tu clip dura menos que el tramo, se repite en loop.</li>
                <li>Arriba de la lista hay un <strong>resumen</strong>: cuánto va a durar tu video, cuántos segmentos tiene, cuántos con video / imagen / texto, y qué porcentaje del tiempo cubren.</li>
                <li><strong>La IA decide qué va en cada momento</strong>, no lo reparte al azar. Lee toda la transcripción, mira los nombres de los archivos que subiste, y ubica cada uno en el segmento donde se habla de eso. Los conectores (“y bueno”, “lo que quiero decirte”) los manda a texto animado, porque meterles una foto genérica es ruido.</li>
                <li>También decide <strong>cuánto pesa cada momento</strong>: los marcados <strong>CLAVE</strong> van con tipografía más grande y el mejor material; los de paso pasan discretos.</li>
                <li>El <strong>Objetivo</strong> que elegís arriba cambia el criterio: un video viral prioriza impacto y ritmo, uno educativo prioriza que se entienda el concepto.</li>
                <li>Cada segmento muestra <strong>🧠 por qué</strong> la IA eligió eso. Si no estás de acuerdo, lo cambiás a mano con los botones de abajo.</li>
                <li>El desplegable <strong>“cambiar a”</strong> rehace <strong>solo ese segmento</strong>. Distingue si querés que <strong>busque en internet</strong> (🎬 video de Pexels — o de Pixabay si Pexels no encuentra — o 🌄 foto de Unsplash), que <strong>genere</strong> una imagen con IA, que ponga <strong>texto</strong>, o que use <strong>tu propio archivo</strong>. No perdés nada del resto del video.</li>
                <li>Los botones <strong>↑ ↓</strong> mueven el contenido de un segmento a otra posición. Viaja lo que se ve, los tiempos se quedan quietos.</li>
                <li>Para moverlo lejos (del segmento 43 al 5, por ejemplo) no hace falta clickear ↑ decenas de veces: <strong>escribí el número de posición</strong> en el cuadrito de al lado y Enter — salta directo ahí.</li>
                <li>La IA parte tu audio en segmentos y le pone una imagen a cada uno. Los ves en <strong>Corregir visuales</strong>. Apunta a que <strong>algo cambie en pantalla cada 3-4 segundos</strong> — es el ritmo que mejor retiene atención en video corto — y se ajusta solo según cuánto dure tu video: uno de 20s da unos 5 segmentos, uno de 3 minutos da unos 40-45.</li>
                <li><strong>➕ Agregar segmento</strong> suma uno propio. Cae solo en el hueco más grande de la línea de tiempo, y el resto se reacomoda para hacerle lugar (ver 🔒 abajo).</li>
                <li>En cada segmento podés cambiar <strong>cuándo entra</strong> y <strong>cuánto dura</strong>, y el texto que se muestra.</li>
                <li><strong>📎 Foto, GIF o video</strong> reemplaza lo que eligió la IA con un archivo tuyo. Los <strong>GIF se reproducen animados</strong>.</li>
                <li><strong>🗑 Borrar segmento</strong> lo elimina; el hueco que deja se lo reparten los vecinos.</li>
                <li>Los segmentos se reordenan solos por tiempo, no importa en qué orden los agregues.</li>
              </ul>
            </div>

            {/* Bloquear segmentos (lock + reflow) */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                🔒 Bloquear un segmento en su lugar
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Cada segmento tiene un botón <strong>🔓 / 🔒 fijo</strong>. Bloqueado, ese segmento <strong>no se mueve ni cambia de duración</strong> pase lo que pase con el resto.</li>
                <li>El resto de los segmentos (los que no bloqueaste) se <strong>estiran o se achican</strong> para seguir llenando exactamente el tiempo libre alrededor de los que bloqueaste — sin superponerse nunca con ellos.</li>
                <li><strong>Caso típico:</strong> subís 2 videos propios, les ponés <em>entra/sale</em> exactos en Material extra, y los bloqueás. Si después agregás más segmentos (a mano, o volviendo a generar), esos 2 quedan clavados donde los pusiste y todo lo demás se acomoda alrededor.</li>
                <li>Editar <strong>Entra</strong> o <strong>Dura</strong> de un segmento bloqueado reubica el lock — el resto se reacomoda a partir de la nueva posición.</li>
                <li><strong>🔒 fijo también sobrevive a &ldquo;Regenerar visuales del top&rdquo;:</strong> ese botón vuelve a pedirle todo a la IA desde cero, pero los segmentos bloqueados NO se re-piden — quedan con el mismo video, imagen o foto que ya tenían, exactamente en su lugar. Es la forma de decir &ldquo;esto me gustó, no lo toques más&rdquo; antes de reintentar el resto.</li>
              </ul>
            </div>

            {/* Material oficial */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                🏢 Material oficial (lo que publicó quien lo hizo)
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Si en el video nombrás algo concreto —&ldquo;salió el modelo Astra de Google&rdquo;, una app, un producto, un evento— la IA busca en la web su <strong>página oficial</strong> y usa el <strong>video, GIF o imagen</strong> que publicó la propia empresa.</li>
                <li>Prioriza video, después GIF, después la imagen oficial del anuncio. Arriba a la derecha aparece la fuente (ej. &ldquo;Fuente: deepmind.google&rdquo;).</li>
                <li>Si no encuentra nada descargable, genera una imagen del tema; nunca pone una foto de stock que no tenga que ver.</li>
                <li>Se activa con la estrategia <strong>🏢 Material oficial</strong> o, en un segmento puntual, con &ldquo;cambiar a → Buscar material OFICIAL&rdquo;.</li>
                <li>Usa saldo de Claude (<code>ANTHROPIC_API_KEY</code>): como máximo 6 búsquedas por video.</li>
                <li>Es material de terceros: para reseñar o contar una novedad está bien citarlo con la fuente; para publicidad, revisá los derechos.</li>
              </ul>
            </div>

            {/* Bot, buscador, zoom y 3D */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                🎤 El bot, la búsqueda y el 3D
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li><strong>Bot:</strong> al lado del video, escribile o hablale: &ldquo;poneme un video de camiones acá&rdquo;, &ldquo;la segunda&rdquo;, &ldquo;inventame un 3D de tanques que se llenan&rdquo;, &ldquo;más zoom en todas&rdquo;, &ldquo;borrá el 7&rdquo;, &ldquo;deshacé&rdquo;. &ldquo;Acá&rdquo; es donde está parado el preview.</li>
                <li><strong>↶ Deshacer</strong> vuelve atrás cualquier cambio, del bot o tuyo.</li>
                <li><strong>🔎 Buscar</strong> (en cada segmento): videos, fotos, GIF o ciencia. Tocás la miniatura que te gusta. <strong>▶ Ver</strong> reproduce desde ese segmento.</li>
                <li><strong>Zoom:</strong> tocá la miniatura de la foto en el punto donde querés que se meta. En &ldquo;entra con&rdquo; elegís cómo pasa de una imagen a la otra.</li>
                <li><strong>🧊 3D:</strong> cambiás plantilla, colores, movimiento y velocidad, o abrís <strong>Ver código</strong> y lo editás a mano.</li>
                <li>Si un video de internet se cae antes de exportar, ese segmento sale en texto y el resto del video sigue.</li>
              </ul>
            </div>

            {/* Edición recomendada, explicadores y aire */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                ✨ Edición recomendada y explicadores
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Todo video nuevo arranca con la <strong>Edición recomendada</strong>. Si cambiaste cosas y querés volver, tocá <strong>Aplicar</strong>.</li>
                <li><strong>Gancho de la portada:</strong> es lo que se lee en el primer cuadro, el que las redes toman como miniatura. Si lo dejás vacío usa el título.</li>
                <li><strong>🧩 Explicadores:</strong> cuando decís un número con su unidad, enumerás pasos (&ldquo;primero… después…&rdquo;), comparás (&ldquo;la diferencia entre A y B&rdquo;), definís (&ldquo;X es un…&rdquo;) o contás cómo algo se sincroniza, aparece dibujado. Si no está seguro, no pone nada.</li>
                <li>Para corregir uno: en la lista de segmentos cambiá la plantilla o los textos. Para crear uno: en el selector del segmento elegí <strong>🧩 Explicador</strong>.</li>
                <li><strong>✨ Aire:</strong> tu cara a pantalla completa y la tarjeta arriba de la cabeza. Tu compu ubica la cara sola, sin mandar el video a ningún lado. <strong>Dejá aire arriba de la cabeza al grabar</strong>; si no hay lugar, usa pantalla dividida.</li>
                <li><strong>Versión corta:</strong> en videos largos propone el mejor tramo de 30, 60 o 90 segundos. Con &ldquo;Completo&rdquo; volvés al original.</li>
                <li><strong>✨ Efectos de imagen:</strong> 16 efectos (sombras, reflejos, agua, niebla, rayos de luz, resplandor, tonos de cine, color…) prendidos de entrada en las animaciones 3D. Con <strong>Fuerte, Normal, Suave</strong> o <strong>Sin efectos</strong> cambiás todos; en &ldquo;Ajustar uno por uno&rdquo;, cada uno. También se lo pedís al bot: &ldquo;sacá la niebla&rdquo;, &ldquo;más reflejo&rdquo;. El 3D tarda más en exportar.</li>
                <li><strong>Antes de exportar</strong> hay una lista que avisa si algo quedó vacío, muy corto o tapado.</li>
              </ul>
            </div>

            {/* Pantalla por segmento */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                🖼 Pantalla completa por segmento
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Cada segmento tiene una fila <strong>pantalla</strong> con tres botones: <strong>◧ dividida</strong>, <strong>🖼 visual completo</strong> y <strong>🙂 mi cara completa</strong>.</li>
                <li><strong>🖼 visual completo:</strong> la animación, foto o video de ese segmento ocupa toda la pantalla y tu voz sigue sonando. <strong>🙂 mi cara completa:</strong> vos a pantalla completa y el visual se esconde.</li>
                <li>En pantalla dividida el cambio es <strong>animado</strong>: el panel crece o se achica en vez de saltar. Dos segmentos seguidos con el mismo modo quedan de corrido, sin volver a 50/50 en el medio.</li>
                <li>Lo que elegís en un segmento <strong>manda</strong> sobre el layout general y sobre los tramos de audio en off. Tocá de nuevo el botón elegido para volver a &ldquo;como el resto&rdquo;.</li>
                <li>Los subtítulos bajan solos cuando la pantalla queda completa, para no taparte la cara ni el visual.</li>
                <li>Si después tocás &ldquo;Regenerar visuales&rdquo;, el modo se pierde en los segmentos que se rehacen: <strong>bloquealos con 🔒</strong> para conservarlo.</li>
              </ul>
            </div>

            {/* Traer material desde una URL */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                🔗 Traer un video o GIF desde una URL
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>En <strong>Material extra</strong> → botón <strong>🔗 Sumar desde una URL</strong>. También hay uno por segmento en <em>Corregir visuales</em>.</li>
                <li>Pegás el link, lo descargo yo en el server y queda como si lo hubieras subido a mano.</li>
                <li>Tiene que ser el <strong>link directo al archivo</strong>: que termine en <code>.mp4</code>, <code>.gif</code>, <code>.webm</code>, <code>.mov</code>, <code>.png</code> o <code>.jpg</code>.</li>
                <li><strong>No sirve</strong> el link de una publicación de YouTube, Instagram o TikTok — ahí el video no es un archivo suelto. Si pegás uno, te lo digo con ese mismo mensaje.</li>
                <li>Máximo 100 MB. Para encontrar el link directo: clic derecho sobre el video → “Copiar dirección del video”.</li>
              </ul>
            </div>

            {/* Videos de stock */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                🎬 Que salga a buscar videos solo (Pexels)
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Es una estrategia más del panel superior, al lado de Unsplash e Imagen IA.</li>
                <li>Por cada segmento busca un <strong>video corto</strong> relacionado con lo que estás diciendo y lo recorta al largo del segmento.</li>
                <li><strong>Para habilitarla</strong>: sacá una API key gratis en <a href="https://www.pexels.com/api/" style={{ color: BRAND.colors.primaryDark, fontWeight: 600 }}>pexels.com/api</a>, pegala en <code>.env.local</code> como <code>PEXELS_API_KEY=</code> y reiniciá <code>npm run dev</code>.</li>
                <li><strong>No hace falta tarjeta ni facturación</strong> — a diferencia de las imágenes de Gemini. Son 200 búsquedas por hora, gratis.</li>
                <li>Si la key falta, el botón 🎬 queda apagado y el aviso te lo dice con ese texto.</li>
              </ul>
            </div>

            {/* Diagnóstico */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                ⚠️ Cuando un segmento no sale como esperabas
              </div>
              <ul style={{ marginLeft: 20, marginTop: 4 }}>
                <li>Debajo de las estrategias aparece un cartel amarillo si algún segmento <strong>no pudo</strong> usar la estrategia que le tocaba.</li>
                <li>Abrilo y te dice, segmento por segmento: qué pedía, con qué terminó y <strong>por qué</strong> (sin quota, falta la key, no hubo resultados…).</li>
                <li>Si no aparece el cartel, salió todo como estaba previsto.</li>
              </ul>
            </div>

            {/* Reiniciar todo */}
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.primaryDark, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                🔄 Cómo reiniciar todo (si quedó trabado)
              </div>
              <ol style={{ marginLeft: 20, marginTop: 4 }}>
                <li><strong>Frená el servidor de Next.js</strong> — en la terminal donde corre <code style={{ background: BRAND.colors.lightGray, padding: "1px 6px", borderRadius: 4 }}>npm run dev</code> apretá <kbd>Ctrl + C</kbd>.</li>
                <li><strong>Cerrá la pestaña</strong> de localhost:3000 en el navegador.</li>
                <li><strong>Abrí una terminal nueva</strong> y ubicate en el proyecto:
                  <pre style={{ background: BRAND.colors.lightGray, padding: 8, borderRadius: 6, fontSize: 12, marginTop: 4 }}>cd C:\Users\riat8\OneDrive\Documents\Totaledit</pre>
                </li>
                <li><strong>Verificá <code>.env.local</code></strong> — debe tener <code>GROQ_API_KEY</code> y <code>ANTHROPIC_API_KEY</code> (o <code>GEMINI_API_KEY</code> de respaldo) seteadas (sin espacios, sin comillas).</li>
                <li><strong>Levantá el server</strong>:
                  <pre style={{ background: BRAND.colors.lightGray, padding: 8, borderRadius: 6, fontSize: 12, marginTop: 4 }}>npm run dev</pre>
                </li>
                <li>Esperá <em>“Ready in Xs”</em> y abrí <a href="http://localhost:3000/video/new" style={{ color: BRAND.colors.primaryDark, fontWeight: 600 }}>http://localhost:3000/video/new</a>.</li>
              </ol>
              <div style={{ marginTop: 6, fontSize: 12, color: BRAND.colors.gray, fontStyle: "italic" }}>
                Si <code>localhost:3000</code> no carga, otro proyecto puede estar usando el puerto. Cerrá las otras terminales con <code>npm run dev</code> abiertas y reintentá.
              </div>
            </div>

            {/* Troubleshooting */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#DC2626", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
                ⚠️ Si algo falla
              </div>
              <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: BRAND.colors.lightGray }}>
                    <th style={{ padding: 6, textAlign: "left" }}>Síntoma</th>
                    <th style={{ padding: 6, textAlign: "left" }}>Solución</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>localhost:3000 no carga</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Otro proyecto está usando el puerto. Cerrá otras terminales con <code>npm run dev</code> y reintentá. O cambiá el puerto: <code>npm run dev -- -p 3001</code>.</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>“GROQ_API_KEY no configurado”</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Faltó setear la key en <code>.env.local</code>. Pegala y reiniciá <code>npm run dev</code>.</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Trabado en “🎙️ Transcribiendo”</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Probablemente Groq tardó o se cortó. Refrescá y reintentá. Si persiste, mirá la consola del navegador (F12).</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>“Error analizando” / “orquestando los visuales”</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Claude sin saldo o <code>ANTHROPIC_API_KEY</code> mal seteada (si no hay key de Claude, cuota de Gemini agotada).</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Imágenes IA con naranjas raros</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Ya forzamos paleta oficial (#FFA800 / #FF6F00) en el prompt. Si insiste, regenerá una vez más; el modelo de imagen es estocástico.</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>El panel de arriba muestra siempre lo mismo</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Los visuales no se generaron y cayó al título animado. Tocá <strong>🔁 Regenerar visuales del top</strong>. Si sigue, corré <code>npm run qa</code> en la terminal.</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Las imágenes IA dan error de cuota</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>La generación de imágenes de Gemini no entra en el plan gratuito. Hay que habilitar facturación en Google Cloud. Mientras tanto usa Unsplash solo.</td></tr>
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>El GIF no se mueve</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Verificá que el archivo sea <code>.gif</code> real y no un <code>.mp4</code> renombrado. En la lista de segmentos tiene que decir GIF.</td></tr>
                  <tr><td style={{ padding: 6 }}>Export MP4 falla / timeout</td><td style={{ padding: 6 }}>Probá con un clip más corto (&lt; 30s), o usá el <strong>Recorte del video</strong> para exportar solo el tramo que te interesa.</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </div>

      <div className="mx-auto p-4 sm:p-8 grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-8" style={{ maxWidth: 1480 }}>

        {/* ── FORM ── */}
        <div style={{ background: BRAND.colors.white, borderRadius: 16, padding: 32, boxShadow: "0 2px 16px rgba(0,0,0,0.06)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
            <h2 style={{ fontSize: 22, fontWeight: 700, color: BRAND.colors.navy, margin: 0 }}>
              🎬 Nuevo video
            </h2>
            {project.videoFile && (
              <button
                onClick={() => {
                  if (!confirm("¿Empezar de cero? Se va a perder el video y los visuales generados.")) return;
                  // Revocar object URLs
                  if (project.videoUrl) URL.revokeObjectURL(project.videoUrl);
                  extraAssets.forEach((a) => URL.revokeObjectURL(a.previewUrl));
                  setProject({ form: defaultForm });
                  setExtraAssets([]);
                  setStage("idle");
                  setError(undefined);
                  setExportError(null);
                  setTopVisualsError(null);
                  setThumbnail(null);
                  setThumbnailError(null);
                  if (fileRef.current) fileRef.current.value = "";
                  if (extraFileRef.current) extraFileRef.current.value = "";
                }}
                style={{
                  background: BRAND.colors.white,
                  color: BRAND.colors.dark,
                  border: `2px solid ${BRAND.colors.lightGray}`,
                  borderRadius: 8,
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
                title="Limpia todo y vuelve al estado inicial"
              >
                🔄 Empezar de cero
              </button>
            )}
          </div>

          {/* Upload area */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
              Video
            </label>
            <div
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
              onClick={() => fileRef.current?.click()}
              style={{
                marginTop: 8, border: `2px dashed ${project.videoFile ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                borderRadius: 12, padding: 32, textAlign: "center", cursor: "pointer",
                background: project.videoFile ? `${BRAND.colors.primary}08` : BRAND.colors.lightGray,
                transition: "all 0.2s",
              }}
            >
              {project.videoFile ? (
                <>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🎥</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: BRAND.colors.navy }}>{project.videoFile.name}</div>
                  <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 4 }}>
                    {(project.videoFile.size / 1024 / 1024).toFixed(1)} MB
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 40, marginBottom: 8 }}>📁</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: BRAND.colors.dark }}>Arrastrá tu video acá</div>
                  <div style={{ fontSize: 13, color: BRAND.colors.gray, marginTop: 4 }}>o hacé click para seleccionar</div>
                  <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 8 }}>MP4, MOV, WebM — hasta 500MB</div>
                  <div style={{ fontSize: 11, color: BRAND.colors.primaryDark, marginTop: 8, fontWeight: 600 }}>
                    Va <strong>un solo</strong> video principal — es el que se transcribe.
                  </div>
                  <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, lineHeight: 1.4 }}>
                    Si soltás varios, el primero queda como principal y el resto se suman
                    como material extra para el panel de arriba.
                  </div>
                </>
              )}
              <input ref={fileRef} type="file" accept="video/*" style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) { setAvisoUpload(null); handleFile(f); } }} />
            </div>

            {/* Traza del pipeline — hasta dónde llegó y qué falló.
                Regla del proyecto: el usuario nunca se queda sin saber. */}
            {traza.length > 0 && (
              <details
                open={traza.some((p) => p.estado === "error")}
                style={{ marginTop: 10, borderRadius: 8, border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, overflow: "hidden" }}
              >
                <summary style={{ cursor: "pointer", padding: "8px 12px", fontSize: 12, fontWeight: 700, color: BRAND.colors.dark }}>
                  🔎 Detalle técnico — {traza.filter((p) => p.estado === "ok").length} ok ·{" "}
                  {traza.filter((p) => p.estado === "aviso").length} avisos ·{" "}
                  {traza.filter((p) => p.estado === "error").length} errores
                </summary>
                <div style={{ padding: "4px 12px 12px" }}>
                  {traza.map((p, i) => {
                    const color = p.estado === "ok" ? "#2E7D32" : p.estado === "aviso" ? "#E65100" : "#c62828";
                    const icono = p.estado === "ok" ? "✓" : p.estado === "aviso" ? "!" : "✗";
                    return (
                      <div key={i} style={{ padding: "6px 0", borderBottom: i < traza.length - 1 ? `1px solid ${BRAND.colors.lightGray}` : "none" }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color }}>
                          {icono} {p.paso}
                        </div>
                        {p.detalle && (
                          <div style={{ fontSize: 11, color: BRAND.colors.dark, marginTop: 2, wordBreak: "break-word" }}>{p.detalle}</div>
                        )}
                        {(p.funcion || p.endpoint) && (
                          <div style={{ fontSize: 10, color: BRAND.colors.gray, marginTop: 2, fontFamily: "monospace" }}>
                            {p.funcion}{p.funcion && p.endpoint ? " → " : ""}{p.endpoint}
                          </div>
                        )}
                        {p.hint && (
                          <div style={{ fontSize: 11, color: BRAND.colors.primaryDark, marginTop: 3 }}>↳ {p.hint}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </details>
            )}

            {/* Qué pasó con los archivos de más */}
            {avisoUpload && (
              <div style={{
                marginTop: 10, padding: "10px 12px", borderRadius: 8,
                background: "#FFF8E1", border: "1px solid #FFCC80",
                fontSize: 12, color: "#5D4037", lineHeight: 1.5,
                display: "flex", gap: 8, alignItems: "flex-start",
              }}>
                <span style={{ fontSize: 15, lineHeight: 1 }}>ℹ️</span>
                <span style={{ flex: 1 }}>{avisoUpload}</span>
                <button
                  onClick={() => setAvisoUpload(null)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "#8D6E63", fontSize: 14, padding: 0 }}
                >
                  ✕
                </button>
              </div>
            )}
          </div>

          {/* Edición recomendada: un botón deja todo listo. */}
          <div data-qa="recomendada" style={{ marginBottom: 24, padding: 16, borderRadius: 12, border: `2px solid ${BRAND.colors.primary}`, background: `${BRAND.colors.primary}10` }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ flex: "1 1 240px" }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: BRAND.colors.navy }}>✨ Edición recomendada</div>
                <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 2, lineHeight: 1.45 }}>
                  Vos abajo y arriba siempre algo: videos y fotos buscados en internet, GIF, animaciones 3D, zoom entre imágenes, subtítulos por frases y sin silencios. Todo gratis.
                </div>
              </div>
              {esRecomendada ? (
                <span style={{ fontSize: 13, fontWeight: 700, color: "#166534", background: "#DCFCE7", borderRadius: 8, padding: "10px 14px" }}>✓ Activada</span>
              ) : (
                <button onClick={() => setForm(EDICION_RECOMENDADA)} style={{ padding: "10px 16px", borderRadius: 8, border: "none", fontSize: 13, fontWeight: 700, cursor: "pointer", color: BRAND.colors.white, background: `linear-gradient(135deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})` }}>
                  Aplicar
                </button>
              )}
            </div>

            <label style={{ display: "block", marginTop: 14, fontSize: 12, fontWeight: 700, color: BRAND.colors.dark }}>
              Gancho de la portada
              <input
                value={form.gancho ?? ""} maxLength={90}
                placeholder={project.analysis?.title || "Se completa solo con el título del video"}
                onChange={(e) => setForm({ gancho: e.target.value })}
                style={{ display: "block", width: "100%", marginTop: 4, padding: "9px 12px", fontSize: 14, fontWeight: 500, borderRadius: 8, border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.dark }}
              />
            </label>
            <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 12, color: BRAND.colors.gray, cursor: "pointer" }}>
              <input type="checkbox" checked={form.portada ?? true} onChange={(e) => setForm({ portada: e.target.checked })} style={{ accentColor: BRAND.colors.primary }} />
              Mostrar el gancho en el primer cuadro (es la miniatura que toman las redes)
            </label>

            {versiones.length > 0 && (
              <div data-qa="versiones" style={{ marginTop: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.dark }}>Versión corta</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                  <button onClick={() => setForm({ trimStartSec: undefined, trimEndSec: undefined })} style={estiloVersion(form.trimStartSec === undefined && form.trimEndSec === undefined)}>Completo</button>
                  {versiones.map((v) => (
                    <button key={v.objetivo} onClick={() => setForm({ trimStartSec: v.startSec, trimEndSec: v.endSec })} title={`Arranca en ${formatSec(v.startSec)}: “${v.arranca}…”`} style={estiloVersion(form.trimStartSec === v.startSec && form.trimEndSec === v.endSec)}>
                      {v.objetivo} s
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 5 }}>Elige el tramo donde más explicás, sin cortar una frase. El original no se toca.</div>
              </div>
            )}
            <AcabadoPanel valor={form.acabado} onChange={(acabado) => setForm({ acabado })} />
          </div>

          {/* Material extra (b-roll / imágenes) */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
              Material extra (opcional)
            </label>
            <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 4, marginBottom: 8 }}>
              Imágenes, GIFs o videos cortos que la IA va a intercalar como b-roll en los momentos relevantes.
              Los GIFs se reproducen animados, no como imagen fija.
            </div>

            <div
              onClick={() => extraFileRef.current?.click()}
              onDrop={(e) => {
                e.preventDefault();
                const files = Array.from(e.dataTransfer.files).filter(
                  (f) => f.type.startsWith("image/") || f.type.startsWith("video/")
                );
                if (files.length > 0) addExtraAssets(files);
              }}
              onDragOver={(e) => e.preventDefault()}
              style={{
                border: `2px dashed ${BRAND.colors.lightGray}`,
                borderRadius: 12, padding: 16, textAlign: "center", cursor: "pointer",
                background: BRAND.colors.lightGray,
              }}
            >
              <div style={{ fontSize: 24 }}>📎</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.dark, marginTop: 4 }}>
                Sumar imágenes, GIFs o videos
              </div>
              <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2 }}>
                JPG, PNG, GIF, MP4, MOV — hasta 50MB c/u
              </div>
              <input
                ref={extraFileRef}
                type="file"
                accept="image/*,image/gif,video/*"
                multiple
                style={{ display: "none" }}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length > 0) addExtraAssets(files);
                  e.target.value = ""; // permitir re-seleccionar el mismo archivo
                }}
              />
            </div>

            {/* Sumar por URL — para material que ya está en internet y no querés
                bajar a mano. El server lo descarga y entra como un archivo más. */}
            <div style={{ marginTop: 8 }}>
              <button
                onClick={() => {
                  setUrlInputFor(urlInputFor === "extra" ? null : "extra");
                  setUrlDraft("");
                  setUrlError(null);
                }}
                title="Pegá el link directo a un video o GIF que ya esté en internet y lo descargo yo. Tiene que terminar en .mp4 / .gif / .webm — el link de una publicación de YouTube o Instagram no sirve."
                style={{
                  padding: "6px 12px", fontSize: 12, fontWeight: 700, borderRadius: 8, cursor: "pointer",
                  background: urlInputFor === "extra" ? BRAND.colors.primary : BRAND.colors.white,
                  color: urlInputFor === "extra" ? BRAND.colors.white : BRAND.colors.primaryDark,
                  border: `2px solid ${BRAND.colors.primary}`,
                }}
              >
                🔗 Sumar desde una URL
              </button>

              {urlInputFor === "extra" && (
                <div style={{ marginTop: 8, padding: 10, background: `${BRAND.colors.primary}10`, borderRadius: 8 }}>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type="url"
                      autoFocus
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") applyUrlToExtraAssets(); }}
                      placeholder="https://…/video.mp4  o  https://…/animacion.gif"
                      style={{ flex: 1, padding: "7px 10px", fontSize: 12, borderRadius: 6, border: `1px solid ${BRAND.colors.lightGray}` }}
                    />
                    <button
                      onClick={applyUrlToExtraAssets}
                      disabled={urlLoading || !urlDraft.trim()}
                      style={{
                        padding: "7px 14px", fontSize: 12, fontWeight: 700, borderRadius: 6,
                        border: "none", cursor: urlLoading ? "wait" : "pointer",
                        background: BRAND.colors.primary, color: BRAND.colors.white,
                        opacity: urlLoading || !urlDraft.trim() ? 0.5 : 1,
                      }}
                    >
                      {urlLoading ? "⏳ Bajando…" : "Traer"}
                    </button>
                  </div>
                  {urlError && (
                    <div style={{ fontSize: 11, color: "#c62828", marginTop: 6, lineHeight: 1.4 }}>{urlError}</div>
                  )}
                  <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 6, lineHeight: 1.4 }}>
                    Tiene que ser el <strong>link directo al archivo</strong> (que termine en .mp4, .gif, .webm…).
                    El link de una publicación de YouTube, Instagram o TikTok no sirve — ahí el video no es un archivo suelto.
                    Máximo 100 MB.
                  </div>
                </div>
              )}
            </div>

            {/* Lista de assets — cada uno con su ubicación manual en la línea de tiempo */}
            {extraAssets.length > 0 && (
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{
                  padding: "8px 10px", borderRadius: 8, fontSize: 11, lineHeight: 1.5,
                  background: `${BRAND.colors.primary}12`, border: `1px solid ${BRAND.colors.primary}44`,
                  color: BRAND.colors.dark,
                }}>
                  <strong>Ubicá cada archivo vos mismo.</strong> Escribí en qué segundo <strong>entra</strong> y
                  en cuál <strong>sale</strong> — podés poner <code>0:20</code> o <code>20</code>, es lo mismo.
                  Lo que escribas <strong>manda sobre la IA</strong>.
                  {project.transcription
                    ? <> Tu video principal dura <strong>{formatSec(project.transcription.duration)}</strong>.</>
                    : <> Los tiempos se cuentan sobre el video principal.</>}
                  {" "}Si dejás los campos vacíos, la IA decide dónde va.
                  Si tu clip dura menos que el tramo, se repite en loop.
                </div>
                {extraAssets.map((a) => (
                  <div key={a.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: 8, borderRadius: 8, border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white }}>
                    {/* Thumb */}
                    <div style={{ position: "relative", flexShrink: 0, width: 64, height: 64, borderRadius: 6, overflow: "hidden", background: "#000" }}>
                      {a.kind === "image" ? (
                        <img src={a.previewUrl} alt={a.filename} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <video src={a.previewUrl} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      )}
                    </div>

                    {/* Controles */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: BRAND.colors.dark, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {a.kind === "image" ? "🖼" : "🎞"} {a.filename}
                      </div>

                      {/* Entra / Sale — la ubicación manual en la línea de
                          tiempo del video principal. Si los completás, mandan
                          sobre lo que decida la IA. */}
                      <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center", flexWrap: "wrap" }}>
                        <span style={{ fontSize: 10, color: BRAND.colors.gray }}>entra</span>
                        <input
                          type="text"
                          defaultValue={a.entradaSec !== undefined ? formatSec(a.entradaSec) : ""}
                          key={`ent-${a.id}-${a.entradaSec ?? "x"}`}
                          placeholder="auto"
                          title="En qué segundo del video principal aparece este archivo. Podés escribir 0:20 o 20. Dejalo vacío para que lo decida la IA."
                          // Enter además de salir del campo: escribir y apretar
                          // Enter sin que pase nada se siente roto.
                          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                          onBlur={(e) => {
                            const v = e.target.value.trim() === "" ? undefined : parseTime(e.target.value);
                            if (v === null) { e.target.value = a.entradaSec !== undefined ? formatSec(a.entradaSec) : ""; return; }
                            updateExtraAsset(a.id, { entradaSec: v });
                          }}
                          style={{ width: 58, padding: "2px 6px", fontSize: 11, borderRadius: 4, border: `1px solid ${BRAND.colors.lightGray}`, fontFamily: "monospace" }}
                        />
                        <span style={{ fontSize: 10, color: BRAND.colors.gray }}>sale</span>
                        <input
                          type="text"
                          defaultValue={a.salidaSec !== undefined ? formatSec(a.salidaSec) : ""}
                          key={`sal-${a.id}-${a.salidaSec ?? "x"}`}
                          placeholder="auto"
                          title="En qué segundo sale. Si el clip dura menos que ese tramo, se repite en loop para llenarlo."
                          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                          onBlur={(e) => {
                            const v = e.target.value.trim() === "" ? undefined : parseTime(e.target.value);
                            if (v === null) { e.target.value = a.salidaSec !== undefined ? formatSec(a.salidaSec) : ""; return; }
                            updateExtraAsset(a.id, { salidaSec: v });
                          }}
                          style={{ width: 58, padding: "2px 6px", fontSize: 11, borderRadius: 4, border: `1px solid ${BRAND.colors.lightGray}`, fontFamily: "monospace" }}
                        />
                        {(() => {
                          const e0 = a.entradaSec, s0 = a.salidaSec;
                          if (e0 === undefined || s0 === undefined) {
                            return <span style={{ fontSize: 10, color: BRAND.colors.gray, fontStyle: "italic" }}>lo ubica la IA</span>;
                          }
                          if (s0 <= e0) {
                            return <span style={{ fontSize: 10, color: "#c62828", fontWeight: 700 }}>⚠ la salida tiene que ser mayor</span>;
                          }
                          const slot = s0 - e0;
                          const repite = a.kind !== "image" && a.durationSec !== undefined && a.durationSec > 0 && a.durationSec < slot;
                          return (
                            <span style={{ fontSize: 10, color: BRAND.colors.primaryDark, fontWeight: 700 }}>
                              {slot.toFixed(1)}s{repite && <span title={`Tu clip dura ${a.durationSec!.toFixed(1)}s, así que se repite para llenar los ${slot.toFixed(1)}s`}> 🔁 en loop</span>}
                            </span>
                          );
                        })()}
                      </div>

                      <div style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center", flexWrap: "wrap" }}>
                        {/* Modo */}
                        <div style={{ display: "flex", gap: 2, padding: 2, background: BRAND.colors.lightGray, borderRadius: 6 }}>
                          {(["auto", "fullscreen", "overlay"] as const).map((m) => {
                            const value = m === "auto" ? undefined : m;
                            const active = (a.preferredMode ?? "auto") === m;
                            return (
                              <button
                                key={m}
                                onClick={(e) => { e.stopPropagation(); updateExtraAsset(a.id, { preferredMode: value }); }}
                                title={m === "auto" ? "Gemini decide" : m === "fullscreen" ? "Cubre todo" : "Picture in picture esquina"}
                                style={{
                                  padding: "2px 8px", fontSize: 10, fontWeight: 600, cursor: "pointer", border: "none",
                                  borderRadius: 4,
                                  background: active ? BRAND.colors.primary : "transparent",
                                  color: active ? BRAND.colors.white : BRAND.colors.dark,
                                }}
                              >
                                {m === "auto" ? "auto" : m === "fullscreen" ? "🟧 full" : "📐 PiP"}
                              </button>
                            );
                          })}
                        </div>

                        {/* Quitar */}
                        <button
                          onClick={(e) => { e.stopPropagation(); removeExtraAsset(a.id); }}
                          title="Quitar"
                          style={{
                            marginLeft: "auto", padding: "2px 8px", fontSize: 11, fontWeight: 600, cursor: "pointer",
                            border: `1px solid ${BRAND.colors.lightGray}`, borderRadius: 4,
                            background: BRAND.colors.white, color: "#DC2626",
                          }}
                        >× quitar</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Botón re-analyze cuando ya hay analysis previo */}
            {extraAssets.length > 0 && project.transcription && project.analysis && (
              <button
                onClick={reanalyzeWithAssets}
                disabled={reanalyzing}
                style={{
                  marginTop: 10, padding: "6px 12px", fontSize: 12, fontWeight: 600,
                  borderRadius: 6, border: `1px solid ${BRAND.colors.primary}`,
                  background: reanalyzing ? BRAND.colors.lightGray : BRAND.colors.white,
                  color: BRAND.colors.primaryDark, cursor: reanalyzing ? "wait" : "pointer",
                }}
              >
                {reanalyzing ? "↻ Re-analizando..." : "↻ Re-analizar con estos extras"}
              </button>
            )}
          </div>

          {/* Objective */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Objetivo</label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 4, marginBottom: 6 }}>
              Le dice a la IA con qué intención escribir el caption y los hashtags. Pasá el mouse por cada botón para ver para qué sirve.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {([
                { v: "virality" as const,    l: "🚀 Viralidad",    title: "Caption + hashtags pensados para llegar a la mayor cantidad posible de gente. Tono enganchador, hooks fuertes, palabras clave de tendencia." },
                { v: "educational" as const, l: "📚 Educativo",    title: "Caption explicativo, paso-a-paso. Hashtags de nicho. Útil cuando enseñás algo (cómo hacer X, qué es Y)." },
                { v: "promotional" as const, l: "💡 Promocional",  title: "Caption con call-to-action (visitá, escribime, agendá). Pensado para vender un servicio o producto." },
              ]).map(({ v, l, title }) => (
                <button key={v} onClick={() => setForm({ objective: v })} title={title}
                  style={{ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                    border: `2px solid ${form.objective === v ? BRAND.colors.navy : BRAND.colors.lightGray}`,
                    background: form.objective === v ? BRAND.colors.navy : BRAND.colors.white,
                    color: form.objective === v ? BRAND.colors.white : BRAND.colors.dark }}>
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Format */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Formato de export</label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 4, marginBottom: 6 }}>
              Define la forma del video final. Vertical para Reels/TikTok, horizontal para YouTube/LinkedIn.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {([
                { v: "9:16" as const, l: "📱 9:16 Vertical",   title: "Para Instagram Reels, TikTok, YouTube Shorts. Es el formato más usado en mobile." },
                { v: "16:9" as const, l: "🖥️ 16:9 Horizontal", title: "Para YouTube tradicional, LinkedIn, presentaciones. Pantalla apaisada de toda la vida." },
                { v: "both" as const, l: "✨ Ambos",            title: "Renderiza dos archivos (uno vertical y uno horizontal). Tarda el doble pero te ahorra reeditar." },
              ]).map(({ v, l, title }) => (
                <button key={v} onClick={() => setForm({ format: v })} title={title}
                  style={{ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                    border: `2px solid ${form.format === v ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                    background: form.format === v ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                    color: form.format === v ? BRAND.colors.primaryDark : BRAND.colors.dark }}>
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Layout — propuesta de valor: split permanente */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Layout</label>
            <div className="flex flex-wrap gap-2 mt-2">
              {([
                { v: "aire"   as const, l: "✨ Aire (tu cara + tarjetas arriba)", title: "Tu cara a pantalla completa y, cuando explicás algo, la tarjeta aparece en el espacio libre arriba de tu cabeza. Si toca mostrar una foto o un video, pasa solo a pantalla dividida." },
                { v: "split"  as const, l: "🔀 Split (top dinámico + speaker abajo)", title: "El video queda dividido en dos mitades: arriba aparecen imágenes/animaciones generadas por IA según lo que estés diciendo; abajo se ve tu cara hablando. Es nuestra propuesta de valor — engancha más en Reels que un talking-head simple." },
                { v: "single" as const, l: "📱 Pantalla completa",                     title: "Video clásico: tu cara ocupa toda la pantalla. Sin panel superior ni visuales de IA. Útil si querés un look minimalista." },
              ]).map(({ v, l, title }) => {
                const active = (form.layout ?? "split") === v;
                return (
                  <button key={v} onClick={() => setForm({ layout: v })} title={title}
                    style={{ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                      border: `2px solid ${active ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                      background: active ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                      color: active ? BRAND.colors.primaryDark : BRAND.colors.dark }}>
                    {l}
                  </button>
                );
              })}
            </div>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 6 }}>
              Split divide vertical 50/50: arriba aparecen imágenes/animaciones generadas a partir del texto que decís (Whisper); abajo se ve el speaker.
            </p>

            {/* Audio en off — suena tu voz pero en pantalla va el visual */}
            {(() => {
              const rangos = form.voiceOverRanges ?? [];
              const porTramos = rangos.length > 0;
              const total = project.transcription?.duration ?? 0;
              const activo = porTramos || form.voiceOver;
              return (
                <div style={{
                  marginTop: 12, padding: "10px 12px", borderRadius: 8,
                  border: `2px solid ${activo ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                  background: activo ? `${BRAND.colors.primary}15` : BRAND.colors.white,
                }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: activo ? BRAND.colors.primaryDark : BRAND.colors.dark }}>
                    🎙️ Audio en off
                  </div>
                  <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, lineHeight: 1.4 }}>
                    Sigue sonando <strong>tu voz</strong>, pero en pantalla se ve el <strong>visual que vos elijas</strong>
                    {" "}a cuadro completo en vez de tu cara.
                  </div>

                  <label
                    title="Aplica el audio en off a todo el video, de punta a punta. Si cargás tramos abajo, ellos mandan y esta opción se ignora."
                    style={{
                      display: "flex", alignItems: "center", gap: 8, marginTop: 10,
                      cursor: porTramos ? "not-allowed" : "pointer", opacity: porTramos ? 0.45 : 1,
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={porTramos}
                      checked={(form.voiceOver ?? false) && !porTramos}
                      onChange={(e) => setForm({ voiceOver: e.target.checked })}
                      style={{ accentColor: BRAND.colors.primary }}
                    />
                    <span style={{ fontSize: 12, fontWeight: 600, color: BRAND.colors.dark }}>
                      Todo el video en off
                    </span>
                  </label>

                  {/* Tramos — el caso real: parte del video con cara, parte sin */}
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${BRAND.colors.lightGray}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.dark }}>
                        …o solo en ciertos tramos
                      </span>
                      <button
                        onClick={addVoiceOverRange}
                        disabled={total <= 0}
                        title={total <= 0
                          ? "Primero subí el video: hace falta saber cuánto dura."
                          : "Agrega un tramo donde no se te va a ver en cámara. Cae solo en el hueco más grande; después ajustás desde y hasta."}
                        style={{
                          padding: "5px 10px", fontSize: 11, fontWeight: 700, borderRadius: 6,
                          border: "none", cursor: total <= 0 ? "not-allowed" : "pointer",
                          background: BRAND.colors.primary, color: BRAND.colors.white,
                          opacity: total <= 0 ? 0.4 : 1,
                        }}
                      >
                        ➕ Agregar tramo
                      </button>
                    </div>

                    {total <= 0 && (
                      <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 6 }}>
                        Disponible después de subir el video.
                      </div>
                    )}

                    {rangos.map((r, i) => (
                      <div key={i} style={{
                        display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap",
                        marginTop: 6, padding: "6px 8px", background: BRAND.colors.white, borderRadius: 6,
                      }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.primaryDark }}>
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <span style={{ fontSize: 10, color: BRAND.colors.gray }}>desde</span>
                        <input
                          type="text"
                          defaultValue={formatSec(r.startSec)}
                          key={`vo-start-${i}-${r.startSec}`}
                          onBlur={(e) => {
                            const v = parseTime(e.target.value);
                            if (v === null) { e.target.value = formatSec(r.startSec); return; }
                            updateVoiceOverRange(i, { startSec: v });
                            commitVoiceOverRanges();
                          }}
                          style={{ width: 62, padding: "3px 6px", fontSize: 11, borderRadius: 5, border: `1px solid ${BRAND.colors.lightGray}`, fontFamily: "monospace" }}
                        />
                        <span style={{ fontSize: 10, color: BRAND.colors.gray }}>hasta</span>
                        <input
                          type="text"
                          defaultValue={formatSec(r.endSec)}
                          key={`vo-end-${i}-${r.endSec}`}
                          onBlur={(e) => {
                            const v = parseTime(e.target.value);
                            if (v === null) { e.target.value = formatSec(r.endSec); return; }
                            updateVoiceOverRange(i, { endSec: v });
                            commitVoiceOverRanges();
                          }}
                          style={{ width: 62, padding: "3px 6px", fontSize: 11, borderRadius: 5, border: `1px solid ${BRAND.colors.lightGray}`, fontFamily: "monospace" }}
                        />
                        <span style={{ fontSize: 10, color: BRAND.colors.gray }}>
                          ({formatSec(Math.max(0, r.endSec - r.startSec))})
                        </span>
                        <button
                          onClick={() => deleteVoiceOverRange(i)}
                          title="Quita este tramo. Ese pedazo vuelve al layout normal."
                          style={{
                            marginLeft: "auto", padding: "3px 7px", fontSize: 11, fontWeight: 600,
                            background: BRAND.colors.white, color: "#c62828",
                            border: "1px solid #ef9a9a", borderRadius: 5, cursor: "pointer",
                          }}
                        >
                          🗑
                        </button>
                      </div>
                    ))}

                    {porTramos && (
                      <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 8, lineHeight: 1.4 }}>
                        Dentro de estos tramos: pantalla completa con el visual. Fuera: el layout de arriba
                        ({form.layout !== "single" ? "pantalla dividida" : "pantalla completa"}).
                        Los tramos que se pisan se fusionan solos.
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Recorte in/out — qué tramo del video original se exporta */}
          {project.transcription && (
            <div className="mb-6">
              <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
                Recorte del video
              </label>
              <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 4, marginBottom: 8 }}>
                Elegí desde y hasta qué segundo se exporta. Podés escribir <code>1:20</code> o <code>80</code>, es lo mismo.
                Los subtítulos, efectos y visuales se recortan y se corren solos.
              </p>

              <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                {([
                  { key: "trimStartSec" as const, label: "Desde", value: form.trimStartSec ?? 0 },
                  { key: "trimEndSec" as const, label: "Hasta", value: form.trimEndSec ?? project.transcription.duration },
                ]).map(({ key, label, value }) => (
                  <div key={key}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, marginBottom: 3 }}>{label}</div>
                    <input
                      type="text"
                      defaultValue={formatSec(value)}
                      key={`${key}-${value}`}
                      onBlur={(e) => {
                        const parsed = parseTime(e.target.value);
                        if (parsed === null) {
                          e.target.value = formatSec(value);
                          return;
                        }
                        setForm({ [key]: parsed } as Partial<VideoForm>);
                      }}
                      style={{
                        width: 90, padding: "8px 10px", borderRadius: 8, fontSize: 14, fontWeight: 700,
                        border: `2px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.dark,
                        fontFamily: "monospace",
                      }}
                    />
                  </div>
                ))}

                <div style={{
                  padding: "8px 12px", borderRadius: 8,
                  background: `${BRAND.colors.primary}15`,
                  border: `1px solid ${BRAND.colors.primary}`,
                }}>
                  <div style={{ fontSize: 11, color: BRAND.colors.gray }}>Dura</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: BRAND.colors.primaryDark, fontFamily: "monospace" }}>
                    {formatSec(duracionFinal.durationSec)}
                  </div>
                </div>

                {trimWin.isTrimmed && (
                  <button
                    onClick={() => setForm({ trimStartSec: undefined, trimEndSec: undefined })}
                    title="Vuelve a exportar el video completo."
                    style={{
                      padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer",
                      background: BRAND.colors.white, color: BRAND.colors.gray,
                      border: `1px solid ${BRAND.colors.lightGray}`,
                    }}
                  >
                    ↺ Video completo
                  </button>
                )}
              </div>

              <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 8 }}>
                Original: {formatSec(project.transcription.duration)} · el preview de la derecha ya muestra el tramo recortado.
              </p>

              {/* Quitar silencios y muletillas (jump cuts) */}
              {(() => {
                const sinPalabras = (project.transcription.words ?? []).length === 0;
                const activo = form.quitarSilencios === true;
                const cortes = duracionFinal.cortes;
                const pausas = cortes.filter((c) => c.motivo === "silencio").length;
                const muletillas = cortes.filter((c) => c.motivo === "muletilla").length;
                const nivel = form.silencioMinSec ?? SILENCIO_MIN_DEFAULT_SEC;
                const NIVELES = [
                  { sec: 1.0, label: "Suave", title: "Sólo corta pausas de 1 segundo o más. Conserva el ritmo natural." },
                  { sec: SILENCIO_MIN_DEFAULT_SEC, label: "Normal", title: "Corta pausas de más de 0,6s. El ritmo típico de Reels y TikTok." },
                  { sec: 0.35, label: "Fuerte", title: "Corta casi todo el aire entre frases. Muy dinámico; puede sonar apurado." },
                ];
                return (
                  <div style={{
                    marginTop: 12, padding: "10px 12px", borderRadius: 8,
                    border: `1px solid ${activo ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                    background: activo ? `${BRAND.colors.primary}10` : BRAND.colors.white,
                  }}>
                    <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: sinPalabras ? "not-allowed" : "pointer", fontSize: 13, fontWeight: 700, color: BRAND.colors.dark }}>
                      <input
                        type="checkbox"
                        checked={activo}
                        disabled={sinPalabras}
                        onChange={(e) => setForm({ quitarSilencios: e.target.checked })}
                      />
                      ✂️ Quitar silencios y muletillas
                    </label>
                    <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 4, lineHeight: 1.5 }}>
                      {sinPalabras
                        ? "No disponible: la transcripción de este video vino sin tiempos por palabra."
                        : "Saca las pausas largas y los \"eh\", \"mmm\" y pega el resto de corrido (jump cut). Subtítulos, efectos y visuales se acomodan solos."}
                    </div>

                    {activo && !sinPalabras && (
                      <>
                        <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                          {NIVELES.map((n) => {
                            const sel = Math.abs(nivel - n.sec) < 0.01;
                            return (
                              <button
                                key={n.label}
                                title={n.title}
                                onClick={() => setForm({ silencioMinSec: n.sec })}
                                style={{
                                  padding: "5px 12px", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer",
                                  border: `2px solid ${sel ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                                  background: sel ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                                  color: sel ? BRAND.colors.primaryDark : BRAND.colors.dark,
                                }}
                              >
                                {n.label}
                              </button>
                            );
                          })}
                        </div>
                        <div style={{ fontSize: 12, color: BRAND.colors.dark, marginTop: 8, fontWeight: 600 }}>
                          {cortes.length === 0
                            ? "No encontré pausas para cortar con este nivel. Probá con \"Fuerte\"."
                            : `${pausas} pausa${pausas === 1 ? "" : "s"} y ${muletillas} muletilla${muletillas === 1 ? "" : "s"} · ahorra ${duracionFinal.ahorroSec.toFixed(1)}s · el video pasa de ${formatSec(trimWin.durationSec)} a ${formatSec(duracionFinal.durationSec)}`}
                        </div>
                        {/* Pasó de verdad: un video casi todo música (8 palabras en
                            52s) quedó en 1 segundo. Hace lo que se le pidió, pero
                            sin este aviso parece un bug. */}
                        {duracionFinal.ahorroSec > trimWin.durationSec * 0.5 && (
                          <div style={{
                            marginTop: 8, padding: "6px 10px", borderRadius: 6, fontSize: 11, lineHeight: 1.5,
                            background: "#fff3e0", border: "1px solid #ffb74d", color: "#e65100", fontWeight: 600,
                          }}>
                            ⚠️ Esto saca más de la mitad del video. Si tiene música, ambiente o partes sin voz,
                            esas partes cuentan como &ldquo;silencio&rdquo; y se van. Probá con &ldquo;Suave&rdquo; o dejalo apagado.
                          </div>
                        )}
                        <div style={{ fontSize: 10, color: BRAND.colors.gray, marginTop: 4, lineHeight: 1.4 }}>
                          Los tiempos que ves en los segmentos siguen siendo los del video original — el corte se aplica al final, en el preview y en el export.
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* Top strategies — qué generar para el panel superior.
              También aplica en audio en off, donde el visual ocupa todo el cuadro. */}
          {(form.layout !== "single" || form.voiceOver || (form.voiceOverRanges ?? []).length > 0) && (
            <div className="mb-6">
              <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
                Visual del panel superior
              </label>
              <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 4, marginBottom: 6 }}>
                Cada vez que decís una frase distinta, el panel de arriba muestra algo nuevo. Acá decidís de dónde puede sacar ese contenido (podés activar varias y se alternan).
              </p>
              <div className="flex flex-wrap gap-2 mt-2">
                {(["stock", "unsplash", "wiki", "escena3d", "explicador", "asset", "kinetic", "imagen", "oficial"] as const).map((s) => {
                  const active = (form.topStrategies ?? []).includes(s);
                  return (
                    <button
                      key={s}
                      title={STRATEGY_HELP[s]}
                      onClick={() => {
                        const cur = form.topStrategies ?? [];
                        const next = cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s];
                        setForm({ topStrategies: next });
                      }}
                      style={{ padding: "8px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                        border: `2px solid ${active ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                        background: active ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                        color: active ? BRAND.colors.primaryDark : BRAND.colors.dark }}
                    >
                      {STRATEGY_LABEL[s]}
                    </button>
                  );
                })}
              </div>
              <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 6, lineHeight: 1.5 }}>
                Activá las que quieras: <strong>la IA decide cuál usar en cada momento</strong> según lo que estás
                diciendo y el objetivo del video — no las va rotando al azar. Empareja tu material propio con
                el segmento que le corresponde, manda a texto animado los conectores, y agranda la tipografía
                en los momentos clave. En cada segmento vas a ver por qué eligió lo que eligió.
              </p>
              {project.transcription && (
                <button
                  onClick={regenerateTopVisuals}
                  disabled={topVisualsLoading}
                  title="Vuelve a llamar a la IA para que elija de cero qué imagen/animación va en cada segmento del panel superior. Útil si cambiaste las estrategias activas o no te gustaron las que eligió antes."
                  style={{
                    marginTop: 8,
                    background: BRAND.colors.white,
                    color: BRAND.colors.primaryDark,
                    border: `2px solid ${BRAND.colors.primary}`,
                    borderRadius: 8,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: topVisualsLoading ? "wait" : "pointer",
                    opacity: topVisualsLoading ? 0.6 : 1,
                  }}
                >
                  {topVisualsLoading ? "⏳ Generando visuales…" : "🔁 Regenerar visuales del top"}
                </button>
              )}
              {topVisualsLoading && (
                <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: `${BRAND.colors.primary}10`, border: `1px solid ${BRAND.colors.primary}` }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, marginBottom: 6 }}>
                    🎨 Reconfeccionando visuales del top…
                  </div>
                  <div style={{ height: 6, borderRadius: 4, background: `${BRAND.colors.primary}30`, overflow: "hidden", position: "relative" }}>
                    <div style={{
                      position: "absolute", top: 0, left: 0, height: "100%", width: "40%",
                      background: `linear-gradient(90deg, ${BRAND.colors.primary}, ${BRAND.colors.primaryDark})`,
                      borderRadius: 4,
                      animation: "te-indeterminate 1.4s ease-in-out infinite",
                    }} />
                  </div>
                  <div style={{ fontSize: 10, color: BRAND.colors.gray, marginTop: 6 }}>
                    Eligiendo qué va en cada momento y buscando videos, fotos y GIF en internet.
                  </div>
                  <style>{`@keyframes te-indeterminate { 0% { left: -40%; } 100% { left: 100%; } }`}</style>
                </div>
              )}
              {topVisualsError && (
                <div style={{ marginTop: 8, fontSize: 12, color: "#c62828" }}>{topVisualsError}</div>
              )}

              {/* Diagnóstico — qué le pasó a cada segmento y por qué.
                  Sólo aparece si algo degradó: si salió todo bien no molesta. */}
              {visualsReport && (visualsReport.resumen.degradados > 0 || visualsReport.estrategiasDescartadas.some((d) => !d.startsWith("📎"))) && (
                <details style={{ marginTop: 10, borderRadius: 8, border: "1px solid #FFCC80", background: "#FFF8E1", overflow: "hidden" }}>
                  <summary style={{ cursor: "pointer", padding: "8px 12px", fontSize: 12, fontWeight: 700, color: "#E65100" }}>
                    ⚠️ {visualsReport.resumen.degradados > 0 ? `${visualsReport.resumen.degradados} de ${visualsReport.resumen.segmentos} segmentos no salieron como estaba previsto` : "Alguna fuente quedó sin usar"} — ver por qué
                  </summary>
                  <div style={{ padding: "10px 12px", fontSize: 11, color: BRAND.colors.dark, lineHeight: 1.5 }}>
                    <div style={{ marginBottom: 8, color: BRAND.colors.gray }}>
                      {visualsReport.resumen.conImagen} con imagen · {visualsReport.resumen.conVideo} con video · {visualsReport.resumen.soloTexto} solo texto
                    </div>

                    {visualsReport.estrategiasDescartadas.length > 0 && (
                      <div style={{ marginBottom: 8, padding: 8, background: BRAND.colors.white, borderRadius: 6 }}>
                        <div style={{ fontWeight: 700, marginBottom: 4 }}>Estrategias que no se usaron:</div>
                        <ul style={{ marginLeft: 16 }}>
                          {visualsReport.estrategiasDescartadas.map((d, i) => <li key={i}>{d}</li>)}
                        </ul>
                      </div>
                    )}

                    {visualsReport.diagnostics.filter((d) => !d.ok).map((d) => (
                      <div key={d.index} style={{ padding: "4px 0", borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>
                        <strong>{String(d.index + 1).padStart(2, "0")}</strong> ({d.atSec.toFixed(1)}s) ·
                        {" "}pedía <strong>{d.intentado}</strong>, quedó <strong>{d.resultado}</strong>
                        {d.motivo && <div style={{ color: "#c62828", marginTop: 2 }}>↳ {d.motivo}</div>}
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {/* ── Editor por-visual del top panel ─────────────────────────────
                   Lista cada visual elegido por la IA con preview, frase y
                   botones para reemplazar con foto propia o quitar la imagen
                   (cae a texto animado). */}
              {project.analysis?.topVisuals && project.analysis.topVisuals.length > 0 && (
                <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: "#FAFAFA", border: `1px solid ${BRAND.colors.lightGray}` }}>

                  {/* Resumen — qué video vas a obtener, antes de exportar.
                      Responde "cuánto video se puede hacer" sin tener que
                      contar segmentos a mano. */}
                  {(() => {
                    const vs = project.analysis!.topVisuals!;
                    const conVideo = vs.filter((v) => !!v.videoUrl || (v.kind === "asset" && extraAssets.find((a) => a.id === v.assetId)?.kind === "video")).length;
                    const conImagen = vs.filter((v) => v.imageUrl || (v.kind === "asset" && extraAssets.find((a) => a.id === v.assetId)?.kind !== "video")).length;
                    const soloTexto = vs.filter((v) => v.kind === "kinetic").length;
                    const cubierto = vs.reduce((a, v) => a + v.durationSec, 0);
                    const cobertura = trimWin.durationSec > 0 ? Math.min(100, Math.round((cubierto / trimWin.durationSec) * 100)) : 0;
                    return (
                      <div style={{
                        marginBottom: 10, padding: "10px 12px", borderRadius: 8,
                        background: `${BRAND.colors.primary}12`, border: `1px solid ${BRAND.colors.primary}55`,
                      }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, marginBottom: 4 }}>
                          🎬 Tu video va a durar {formatSec(duracionFinal.durationSec)}
                        </div>
                        <div style={{ fontSize: 11, color: BRAND.colors.dark, lineHeight: 1.5 }}>
                          {vs.length} segmentos en el panel de arriba ·{" "}
                          <strong>{conVideo}</strong> con video ·{" "}
                          <strong>{conImagen}</strong> con imagen ·{" "}
                          <strong>{vs.filter((v) => v.kind === "escena3d").length}</strong> en 3D ·{" "}
                          <strong>{vs.filter((v) => v.kind === "explicador").length}</strong> explicadores ·{" "}
                          <strong>{soloTexto}</strong> solo texto
                        </div>
                        <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 3 }}>
                          Cubren el {cobertura}% del tiempo
                          {cobertura < 90 && " — los huecos muestran el título animado"}
                          {extraAssets.length > 0 && ` · ${extraAssets.length} archivo(s) de material extra cargados`}
                        </div>
                      </div>
                    );
                  })()}

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
                      Corregir visuales ({project.analysis.topVisuals.length} segmentos)
                    </div>
                    <button
                      onClick={addTopVisual}
                      title="Agrega un segmento nuevo al panel superior, además de los que eligió la IA. Se ubica solo en el hueco más grande de la línea de tiempo; después le ajustás el inicio, la duración y qué se ve."
                      style={{
                        padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer",
                        background: BRAND.colors.primary, color: BRAND.colors.white, border: "none",
                      }}
                    >
                      ➕ Agregar segmento
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 620, overflowY: "auto" }}>
                    {project.analysis.topVisuals.map((v, i) => {
                      const localAsset = v.assetId ? extraAssets.find((a) => a.id === v.assetId) : undefined;
                      // Un segmento puede traer imagen (unsplash/IA), un clip remoto
                      // (stock de Pexels) o un archivo subido. Los tres se previsualizan.
                      const previewSrc = localAsset?.previewUrl ?? v.imageUrl ?? v.videoUrl;
                      const esVideoSubido = localAsset?.kind === "video";
                      const esGifSubido = localAsset?.kind === "gif";
                      // El preview va en <video> tanto para un archivo subido como
                      // para un clip de stock.
                      const previewEsVideo = esVideoSubido || v.kind === "stock" || ((v.kind === "oficial" || v.kind === "wiki") && !v.imageUrl && !!v.videoUrl);
                      const esImagen = !previewEsVideo && !!previewSrc && !esGifSubido && !/\.gif/i.test(previewSrc);
                      const clipDuration = localAsset?.durationSec ?? 0;
                      const currentOffset = v.clipOffsetSec ?? 0;
                      const kindLabel = v.kind === "asset"
                        ? (esVideoSubido ? "🎞 Video subido" : esGifSubido ? "🎞 GIF subido" : "📎 Foto subida")
                        : v.kind === "unsplash" ? "🌄 Unsplash"
                        : v.kind === "imagen" ? "🤖 IA"
                        : v.kind === "stock" ? "🎬 Video de stock"
                        : v.kind === "wiki" ? (v.videoUrl ? "🔬 Video de Wikimedia" : /\.gif/i.test(v.imageUrl ?? "") ? "🔬 GIF de Wikimedia" : "🔬 Imagen de Wikimedia")
                        : v.kind === "escena3d" ? "🧊 Animación 3D"
                        : v.kind === "explicador" ? "🧩 Explicador"
                        : v.kind === "oficial" ? (v.videoUrl ? "🏢 Video oficial" : "🏢 Imagen oficial")
                        : "✨ Texto";
                      return (
                        <div key={v.id ?? i} data-qa="segmento" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: 8, background: BRAND.colors.white, borderRadius: 8, border: `1px solid ${BRAND.colors.lightGray}` }}>
                          {/* Preview thumbnail */}
                          <div
                            onClick={esImagen ? (e) => { const c = e.currentTarget.getBoundingClientRect(); const foco = { x: Math.round(((e.clientX - c.left) / c.width) * 100), y: Math.round(((e.clientY - c.top) / c.height) * 100) }; actualizarVisual(i, (x) => ({ ...x, foco, camara: x.camara && x.camara !== "quieta" && x.camara !== "recorrer" ? x.camara : "detalle" })); setTimeout(() => verEn(v.atSec, true), 120); } : undefined}
                            title={esImagen ? "Tocá el punto de la imagen hacia donde querés el zoom." : undefined}
                            style={{ position: "relative", cursor: esImagen ? "crosshair" : undefined, width: 96, height: 96, borderRadius: 8, overflow: "hidden", flexShrink: 0, background: BRAND.colors.lightGray, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, color: BRAND.colors.gray }}>
                            {previewSrc ? (
                              previewEsVideo ? (
                                <video src={previewSrc} muted playsInline preload="metadata" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                              ) : (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={previewSrc} alt="preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                              )
                            ) : (
                              <span style={{ fontSize: 30 }}>{v.kind === "escena3d" ? "🧊" : v.kind === "explicador" ? "🧩" : "Aa"}</span>
                            )}
                          {esImagen && v.foco && <span aria-hidden style={{ position: "absolute", left: `${v.foco.x}%`, top: `${v.foco.y}%`, width: 14, height: 14, margin: "-7px 0 0 -7px", borderRadius: "50%", border: "3px solid #fff", boxShadow: "0 0 0 2px #000", pointerEvents: "none" }} />}
                          </div>
                          {/* Info + actions */}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.primaryDark, marginBottom: 4 }}>
                              {String(i + 1).padStart(2, "0")} · {kindLabel}
                              {v.importancia && (
                                <span style={{
                                  marginLeft: 6, padding: "1px 6px", borderRadius: 4, fontSize: 9,
                                  background: v.importancia === "alta" ? `${BRAND.colors.primary}30` : BRAND.colors.lightGray,
                                  color: v.importancia === "alta" ? BRAND.colors.primaryDark : BRAND.colors.gray,
                                }}>
                                  {v.importancia === "alta" ? "CLAVE" : v.importancia === "baja" ? "de paso" : "normal"}
                                </span>
                              )}
                              {v.credit && (
                                <span style={{ fontWeight: 400, color: BRAND.colors.gray }}> · {v.credit}</span>
                              )}
                            </div>

                            {/* Por qué la IA eligió esto — el usuario puede
                                discutirle la decisión en vez de sufrirla. */}
                            {v.razon && (
                              <div style={{ fontSize: 10, color: BRAND.colors.gray, marginBottom: 5, lineHeight: 1.4, fontStyle: "italic" }}>
                                🧠 {v.razon}
                              </div>
                            )}

                            {/* Cambiar QUÉ se ve en este segmento, sin regenerar
                                todo el video ni perder los demás ajustes. */}
                            <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                              <button onClick={() => setBuscandoEn(buscandoEn === (v.id ?? String(i)) ? null : v.id ?? String(i))} aria-expanded={buscandoEn === (v.id ?? String(i))} title="Busca videos, fotos o GIF en internet para este segmento y elegís entre varios." style={{ padding: "4px 10px", fontSize: 12, fontWeight: 700, borderRadius: 6, border: "none", background: BRAND.colors.primaryDark, color: BRAND.colors.white, cursor: "pointer" }}>🔎 Buscar</button>
                              <button onClick={() => verEn(v.atSec, true)} title="Reproduce el preview desde este segmento." style={{ padding: "4px 10px", fontSize: 12, fontWeight: 700, borderRadius: 6, border: `1px solid ${BRAND.colors.primary}`, background: BRAND.colors.white, color: BRAND.colors.primaryDark, cursor: "pointer" }}>▶ Ver</button>
                              <span style={{ fontSize: 10, color: BRAND.colors.gray }}>cambiar a</span>
                              <select
                                value=""
                                disabled={rehaciendoIdx !== null}
                                onChange={(e) => {
                                  const val = e.target.value as TopStrategy | "";
                                  e.target.value = "";
                                  if (val) cambiarTipoDeSegmento(i, val);
                                }}
                                title="Cambia solo este segmento. El resto del video queda como está."
                                style={{
                                  padding: "3px 6px", fontSize: 11, borderRadius: 5,
                                  border: `1px solid ${BRAND.colors.primary}`,
                                  color: BRAND.colors.primaryDark, background: BRAND.colors.white,
                                  cursor: rehaciendoIdx !== null ? "wait" : "pointer",
                                }}
                              >
                                <option value="">{rehaciendoIdx === i ? "⏳ buscando…" : "elegir…"}</option>
                                <option value="stock">🎬 Buscar VIDEO en internet (Pexels)</option>
                                <option value="unsplash">🌄 Buscar FOTO en internet (Unsplash)</option>
                                <option value="oficial">🏢 Buscar material OFICIAL (web)</option>
                                <option value="imagen">🤖 Generar imagen con IA</option>
                                <option value="wiki">🔬 Buscar en Wikimedia (ciencia, GIF)</option>
                                <option value="escena3d">🧊 Animación 3D</option>
                                <option value="explicador">🧩 Explicador (dibujado)</option>
                                <option value="kinetic">✨ Texto animado</option>
                                {extraAssets.length > 0 && <option value="asset">📎 Usar MI archivo subido</option>}
                              </select>

                              {/* Mover el contenido a otro lugar de la secuencia */}
                              <span style={{ fontSize: 10, color: BRAND.colors.gray, marginLeft: 4 }}>orden</span>
                              <button
                                onClick={() => moverSegmento(i, -1)}
                                disabled={i === 0}
                                title="Intercambia este contenido con el segmento anterior. Los tiempos no se mueven: viaja lo que se ve."
                                style={{
                                  padding: "2px 7px", fontSize: 11, fontWeight: 700, borderRadius: 5,
                                  border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white,
                                  color: i === 0 ? BRAND.colors.lightGray : BRAND.colors.dark,
                                  cursor: i === 0 ? "not-allowed" : "pointer",
                                }}
                              >↑</button>
                              <button
                                onClick={() => moverSegmento(i, 1)}
                                disabled={i === (project.analysis?.topVisuals?.length ?? 0) - 1}
                                title="Intercambia este contenido con el segmento siguiente."
                                style={{
                                  padding: "2px 7px", fontSize: 11, fontWeight: 700, borderRadius: 5,
                                  border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white,
                                  color: i === (project.analysis?.topVisuals?.length ?? 0) - 1 ? BRAND.colors.lightGray : BRAND.colors.dark,
                                  cursor: i === (project.analysis?.topVisuals?.length ?? 0) - 1 ? "not-allowed" : "pointer",
                                }}
                              >↓</button>

                              {/* Saltar directo a la posición N sin clickear ↑/↓
                                  uno por uno — el caso real fue mover del 43 al 5. */}
                              <input
                                type="number"
                                min={1}
                                max={project.analysis?.topVisuals?.length ?? 1}
                                defaultValue={i + 1}
                                title="Escribí el número de posición y Enter: manda el contenido ahí directo, sin clickear ↑↓ uno por uno."
                                onKeyDown={(e) => {
                                  if (e.key !== "Enter") return;
                                  const n = parseInt(e.currentTarget.value, 10);
                                  if (Number.isFinite(n)) moverSegmentoA(i, n - 1);
                                  e.currentTarget.value = String(i + 1);
                                  e.currentTarget.blur();
                                }}
                                onBlur={(e) => {
                                  const n = parseInt(e.currentTarget.value, 10);
                                  if (Number.isFinite(n) && n !== i + 1) moverSegmentoA(i, n - 1);
                                  e.currentTarget.value = String(i + 1);
                                }}
                                style={{
                                  width: 36, padding: "2px 3px", fontSize: 11, borderRadius: 5, textAlign: "center",
                                  border: `1px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.dark, background: BRAND.colors.white,
                                }}
                              />

                              {/* Bloquear: fija este segmento en su lugar. Subís
                                  2 videos, les tocás 🔒, y de ahí en más agregar
                                  o borrar otros segmentos los deja quietos —
                                  el resto se achica o se estira alrededor. */}
                              <button
                                onClick={() => toggleLockTopVisual(i)}
                                title={v.locked
                                  ? "Bloqueado: este segmento no se mueve ni cambia de duración aunque agregues, borres o reacomodes otros. Tocá de nuevo para desbloquear."
                                  : "Bloquear este segmento en su lugar. El resto de los segmentos se va a achicar o estirar a su alrededor, pero este queda fijo."}
                                style={{
                                  marginLeft: 4, padding: "2px 8px", fontSize: 11, fontWeight: 700, borderRadius: 5,
                                  border: `1px solid ${v.locked ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                                  background: v.locked ? BRAND.colors.primary : BRAND.colors.white,
                                  color: v.locked ? BRAND.colors.white : BRAND.colors.dark,
                                  cursor: "pointer",
                                }}
                              >
                                {v.locked ? "🔒 fijo" : "🔓"}
                              </button>
                            </div>

                            {buscandoEn === (v.id ?? String(i)) && (
                              <BuscadorSegmento visual={v} sugerida={contextoDe(project.transcription?.words ?? [], v.atSec, v.atSec + v.durationSec, 0).split(" ").filter((w) => w.length > 4).slice(0, 3).join(" ")} onElegir={(h) => { historial.separar(); actualizarVisual(i, (x) => ponerHallazgo(x, h)); setTimeout(() => verEn(v.atSec + 0.5), 120); }} />
                            )}
                            {v.kind === "escena3d" && v.escena && <EditorEscena valor={v.escena} onChange={(escena) => actualizarVisual(i, (x) => ({ ...x, escena }))} />}
                            <MovimientoSegmento visual={v} esImagen={esImagen} primero={i === 0} onChange={(c) => actualizarVisual(i, (x) => ({ ...x, ...c }))} />

                            {v.kind === "explicador" && v.explicador && (
                              <div style={{ marginBottom: 6 }}>
                                <EditorExplicador valor={v.explicador} onChange={(e) => setExplicador(i, e)} />
                              </div>
                            )}

                            {/* Pantalla de este segmento: dividida, el visual a
                                pantalla completa, o tu cara a pantalla completa.
                                Tocar el que ya está elegido vuelve a "como el resto". */}
                            <div style={{ display: "flex", gap: 4, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 10, color: BRAND.colors.gray }}>pantalla</span>
                              {OPCIONES_PANTALLA.map((op) => {
                                const sel = v.pantalla === op.valor;
                                return (
                                  <button
                                    key={op.valor}
                                    onClick={() => setPantallaSegmento(i, sel ? undefined : op.valor)}
                                    title={sel ? `${op.ayuda} Tocá de nuevo para volver a como el resto del video.` : op.ayuda}
                                    style={{
                                      padding: "2px 8px", fontSize: 11, fontWeight: 700, borderRadius: 5, cursor: "pointer",
                                      border: `1px solid ${sel ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                                      background: sel ? `${BRAND.colors.primary}25` : BRAND.colors.white,
                                      color: sel ? BRAND.colors.primaryDark : BRAND.colors.dark,
                                    }}
                                  >
                                    {op.label}
                                  </button>
                                );
                              })}
                              {!v.pantalla && (
                                <span style={{ fontSize: 10, color: BRAND.colors.gray }}>· como el resto</span>
                              )}
                            </div>

                            {/* Tiempos editables: el usuario decide cuándo entra
                                y cuánto dura cada segmento, no solo la IA. */}
                            <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 10, color: BRAND.colors.gray }}>Entra en</span>
                              <input
                                type="number"
                                min={0}
                                max={Math.max(0, (project.transcription?.duration ?? 0) - 0.5)}
                                step={0.5}
                                value={v.atSec}
                                onChange={(e) => setVisualTiming(i, { atSec: parseFloat(e.target.value) })}
                                style={{ width: 62, padding: "3px 6px", fontSize: 11, borderRadius: 5, border: `1px solid ${BRAND.colors.lightGray}`, fontFamily: "monospace" }}
                              />
                              <span style={{ fontSize: 10, color: BRAND.colors.gray }}>s · dura</span>
                              <input
                                type="number"
                                min={0.5}
                                step={0.5}
                                value={v.durationSec}
                                onChange={(e) => setVisualTiming(i, { durationSec: parseFloat(e.target.value) })}
                                style={{ width: 62, padding: "3px 6px", fontSize: 11, borderRadius: 5, border: `1px solid ${BRAND.colors.lightGray}`, fontFamily: "monospace" }}
                              />
                              <span style={{ fontSize: 10, color: BRAND.colors.gray }}>
                                s · hasta {formatSec(v.atSec + v.durationSec)}
                              </span>
                            </div>

                            {/* El texto es lo que se ve cuando el segmento queda
                                en modo texto animado, y el pie de foto si no. */}
                            <input
                              type="text"
                              value={v.text}
                              onChange={(e) => setVisualText(i, e.target.value)}
                              placeholder="Texto del segmento"
                              title="Lo que se muestra si el segmento queda en modo texto animado. También se usa como pie de foto cuando los subtítulos están apagados."
                              style={{
                                width: "100%", padding: "4px 8px", fontSize: 12, marginBottom: 6,
                                borderRadius: 5, border: `1px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.dark,
                              }}
                            />
                            {/* Pegar URL — se descarga server-side y entra como
                                asset, igual que un archivo subido a mano. */}
                            {urlInputFor === i && (
                              <div style={{ marginBottom: 8, padding: 8, background: `${BRAND.colors.primary}10`, borderRadius: 6 }}>
                                <div style={{ display: "flex", gap: 6 }}>
                                  <input
                                    type="url"
                                    autoFocus
                                    value={urlDraft}
                                    onChange={(e) => setUrlDraft(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === "Enter") applyUrlToVisual(i); }}
                                    placeholder="https://…/video.mp4  o  https://…/animacion.gif"
                                    style={{
                                      flex: 1, padding: "5px 8px", fontSize: 11, borderRadius: 5,
                                      border: `1px solid ${BRAND.colors.lightGray}`,
                                    }}
                                  />
                                  <button
                                    onClick={() => applyUrlToVisual(i)}
                                    disabled={urlLoading || !urlDraft.trim()}
                                    style={{
                                      padding: "5px 10px", fontSize: 11, fontWeight: 700, borderRadius: 5,
                                      border: "none", cursor: urlLoading ? "wait" : "pointer",
                                      background: BRAND.colors.primary, color: BRAND.colors.white,
                                      opacity: urlLoading || !urlDraft.trim() ? 0.5 : 1,
                                    }}
                                  >
                                    {urlLoading ? "⏳ Bajando…" : "Traer"}
                                  </button>
                                </div>
                                {urlError && (
                                  <div style={{ fontSize: 10, color: "#c62828", marginTop: 5, lineHeight: 1.4 }}>{urlError}</div>
                                )}
                                <div style={{ fontSize: 10, color: BRAND.colors.gray, marginTop: 5, lineHeight: 1.4 }}>
                                  Tiene que ser el <strong>link directo al archivo</strong> (que termine en .mp4, .gif, .webm…).
                                  El link de una publicación de YouTube, Instagram o TikTok no sirve.
                                </div>
                              </div>
                            )}

                            {/* Trim de clip — solo cuando es asset de tipo video */}
                            {esVideoSubido && clipDuration > 0 && (
                              <div style={{ marginBottom: 8, padding: "6px 8px", background: `${BRAND.colors.primary}10`, borderRadius: 6 }}>
                                <div style={{ fontSize: 11, fontWeight: 600, color: BRAND.colors.primaryDark, marginBottom: 4 }}>
                                  ✂️ Trim — empezar en {currentOffset.toFixed(1)}s · clip: {clipDuration.toFixed(1)}s total
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={Math.max(0, clipDuration - 1)}
                                  step={0.5}
                                  value={currentOffset}
                                  onChange={(e) => setVisualClipOffset(i, parseFloat(e.target.value))}
                                  style={{ width: "100%", accentColor: BRAND.colors.primary }}
                                />
                                <div style={{ fontSize: 10, color: BRAND.colors.gray, marginTop: 2 }}>
                                  Se reproducirán {Math.min(v.durationSec, clipDuration - currentOffset).toFixed(1)}s del clip (el slot dura {v.durationSec.toFixed(1)}s)
                                </div>
                              </div>
                            )}
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              <label style={{
                                display: "inline-flex", alignItems: "center", gap: 4,
                                padding: "4px 8px", fontSize: 11, fontWeight: 600,
                                background: BRAND.colors.white,
                                color: BRAND.colors.primaryDark,
                                border: `1px solid ${BRAND.colors.primary}`,
                                borderRadius: 6, cursor: "pointer",
                              }}>
                                📎 Foto, GIF o video
                                <input
                                  type="file"
                                  accept="image/*,image/gif,video/*"
                                  style={{ display: "none" }}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) replaceTopVisualWithUpload(i, f);
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                              {v.kind !== "kinetic" && (
                                <button
                                  onClick={() => removeTopVisualImage(i)}
                                  style={{
                                    padding: "4px 8px", fontSize: 11, fontWeight: 600,
                                    background: BRAND.colors.white,
                                    color: BRAND.colors.gray,
                                    border: `1px solid ${BRAND.colors.lightGray}`,
                                    borderRadius: 6, cursor: "pointer",
                                  }}
                                >
                                  ✖ Quitar (usar texto)
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setUrlInputFor(urlInputFor === i ? null : i);
                                  setUrlDraft("");
                                  setUrlError(null);
                                }}
                                title="Pegá el link directo a un video o GIF y lo descargo yo. Tiene que terminar en .mp4 / .gif / .webm — el link de una publicación de YouTube o Instagram no sirve."
                                style={{
                                  padding: "4px 8px", fontSize: 11, fontWeight: 600,
                                  background: urlInputFor === i ? BRAND.colors.primary : BRAND.colors.white,
                                  color: urlInputFor === i ? BRAND.colors.white : BRAND.colors.primaryDark,
                                  border: `1px solid ${BRAND.colors.primary}`,
                                  borderRadius: 6, cursor: "pointer",
                                }}
                              >
                                🔗 Pegar URL
                              </button>
                              <button
                                onClick={() => deleteTopVisual(i)}
                                title="Elimina este segmento por completo. Durante ese tramo el panel superior queda sin contenido propio y cae al título animado."
                                style={{
                                  padding: "4px 8px", fontSize: 11, fontWeight: 600,
                                  background: BRAND.colors.white,
                                  color: "#c62828",
                                  border: "1px solid #ef9a9a",
                                  borderRadius: 6, cursor: "pointer",
                                }}
                              >
                                🗑 Borrar segmento
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <p style={{ fontSize: 10, color: BRAND.colors.gray, marginTop: 8, lineHeight: 1.4 }}>
                    Cada cambio se aplica al render final. La foto que subís acá se sube como asset extra al exportar.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Banner: podés cambiar cualquier opción y re-exportar sin volver a subir */}
          {isReady && (
            <div style={{
              marginBottom: 20, padding: "12px 16px", borderRadius: 10,
              background: "#F0FDF4", border: "1px solid #86EFAC",
              display: "flex", gap: 10, alignItems: "flex-start",
            }}>
              <span style={{ fontSize: 18, lineHeight: 1 }}>✅</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#166534" }}>
                  Video procesado — sin volver a subir
                </div>
                <div style={{ fontSize: 12, color: "#166534", marginTop: 2, lineHeight: 1.5 }}>
                  Cambiá cualquier opción de abajo (efectos, subtítulos, intro/outro, chyron, paleta…) y hacé clic en <strong>Exportar MP4</strong> de nuevo. La transcripción y el análisis de Gemini ya están listos.
                </div>
              </div>
            </div>
          )}

          {/* Subtitles */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Subtítulos</label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 4, marginBottom: 6 }}>
              Texto de lo que estás diciendo, sobreimpreso en el video. La mayoría de la gente mira sin sonido — los subtítulos disparan retención.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {([
                { v: "frases"       as const, l: "💬 Por frases (recomendado)", title: "Frases completas de hasta dos líneas, quietas y cortadas por sentido. La palabra que suena cambia de color. Es lo que mejor se lee." },
                { v: "word-by-word" as const, l: "✨ Palabra a palabra", title: "Cada palabra aparece y se anima en el momento exacto que la decís (sincro con Whisper). Look TikTok/Reels moderno — máxima atención." },
                { v: "highlighted"  as const, l: "🔥 Con palabra clave destacada", title: "Estilo Opus Clip / Captions.ai: la palabra más importante de cada frase aparece más grande y en color de la paleta. Alto impacto." },
                { v: "sentence"     as const, l: "📝 Por oración",        title: "Aparece la oración completa al mismo tiempo. Más sobrio, ideal para contenido educativo o profesional." },
                { v: "none"         as const, l: "🚫 Sin subtítulos",     title: "Sin texto sobre el video. Útil si vas a sumar subtítulos manualmente en otra herramienta." },
              ]).map(({ v, l, title }) => (
                <button key={v} onClick={() => setForm({ subtitleStyle: v })} title={title}
                  style={{ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                    border: `2px solid ${form.subtitleStyle === v ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                    background: form.subtitleStyle === v ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                    color: form.subtitleStyle === v ? BRAND.colors.primaryDark : BRAND.colors.dark }}>
                  {l}
                </button>
              ))}
            </div>

            {/* Posición vertical de los subtítulos (solo visible si subtítulos activos) */}
            {form.subtitleStyle !== "none" && (
              <div style={{ marginTop: 12 }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
                  Posición en pantalla
                </label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {([
                    { v: undefined, l: "✨ Automática", title: "Se acomoda sola: al pie del panel en pantalla dividida, y abajo de tu boca cuando estás a pantalla completa." },
                    { v: "top"    as const, l: "⬆️ Arriba",       title: "Subtítulos en la parte superior. Útil si la parte de abajo del video tiene info importante." },
                    { v: "middle" as const, l: "↕️ Centro",        title: "Subtítulos al medio del video. En layout split, aparecen sobre la línea que divide los dos paneles." },
                    { v: "bottom" as const, l: "⬇️ Abajo",        title: "Subtítulos abajo, posición clásica. Lo más común para videos de talking-head." },
                    { v: "custom" as const, l: "🎚️ Personalizada", title: "Elegís la altura exacta con un slider 0-100%. 0% = arriba del todo, 100% = abajo del todo." },
                  ]).map(({ v, l, title }) => {
                    const active = form.subtitlePosition === v;
                    return (
                      <button
                        key={v ?? "auto"}
                        onClick={() => setForm({ subtitlePosition: v })}
                        title={title}
                        style={{
                          padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                          border: `2px solid ${active ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                          background: active ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                          color: active ? BRAND.colors.primaryDark : BRAND.colors.dark,
                        }}
                      >
                        {l}
                      </button>
                    );
                  })}
                </div>

                {form.subtitlePosition === "custom" && (
                  <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 12 }}>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={form.subtitleYPercent ?? 80}
                      onChange={(e) => setForm({ subtitleYPercent: Number(e.target.value) })}
                      style={{ flex: 1, accentColor: BRAND.colors.primary }}
                    />
                    <span style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, minWidth: 36 }}>
                      {form.subtitleYPercent ?? 80}%
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Lo que casi nunca hace falta tocar queda plegado. */}
          <details data-qa="ajustes-finos" style={{ marginBottom: 24, border: `1px solid ${BRAND.colors.lightGray}`, borderRadius: 12 }}>
            <summary style={{ cursor: "pointer", padding: "14px 16px", fontSize: 14, fontWeight: 700, color: BRAND.colors.navy }}>
              ⚙️ Ajustes finos <span style={{ fontWeight: 400, fontSize: 12, color: BRAND.colors.gray }}>encuadre, colores, efectos, música, tu nombre, intro, logo y paleta</span>
            </summary>
            <div style={{ padding: "8px 16px 0" }}>

          {/* Encuadre — solo aplica en split layout. Dos paneles: arriba (imágenes/videos) y abajo (speaker) */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Encuadre del video</label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, marginBottom: 10, lineHeight: 1.4 }}>
              Ajustá la posición de cada panel del layout Split de forma independiente.
            </p>

            {/* ── Panel de arriba (imágenes / videos del top) ── */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.primaryDark, marginBottom: 6 }}>⬆️ Encuadre parte de arriba (imágenes / videos)</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, minWidth: 44 }}>Pos X</span>
                  <input
                    type="range" min={0} max={100} step={1}
                    value={form.topPosX ?? 50}
                    onChange={(e) => setForm({ topPosX: Number(e.target.value) })}
                    style={{ flex: 1, accentColor: BRAND.colors.primary }}
                    title="Mové el contenido del panel superior a izquierda/derecha"
                  />
                  <span style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, minWidth: 36 }}>
                    {form.topPosX ?? 50}%
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, minWidth: 44 }}>Pos Y</span>
                  <input
                    type="range" min={0} max={100} step={1}
                    value={form.topPosY ?? 50}
                    onChange={(e) => setForm({ topPosY: Number(e.target.value) })}
                    style={{ flex: 1, accentColor: BRAND.colors.primary }}
                    title="Subí o bajá el contenido del panel superior"
                  />
                  <span style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, minWidth: 36 }}>
                    {form.topPosY ?? 50}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setForm({ topPosX: 50, topPosY: 50 })}
                  style={{ alignSelf: "flex-start", padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, border: `1.5px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.gray, cursor: "pointer", marginTop: 2 }}
                  title="Resetea el encuadre de arriba (50% / 50%)">
                  ↺ Reset arriba
                </button>
              </div>
            </div>

            {/* ── Panel de abajo (speaker / video original) ── */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.primaryDark, marginBottom: 6 }}>⬇️ Encuadre parte de abajo (cara del speaker)</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, minWidth: 44 }}>Pos X</span>
                  <input
                    type="range" min={0} max={100} step={1}
                    value={form.videoPosX ?? 50}
                    onChange={(e) => setForm({ videoPosX: Number(e.target.value) })}
                    style={{ flex: 1, accentColor: BRAND.colors.primary }}
                    title="Mové el video a izquierda/derecha"
                  />
                  <span style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, minWidth: 36 }}>
                    {form.videoPosX ?? 50}%
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, minWidth: 44 }}>Pos Y</span>
                  <input
                    type="range" min={0} max={100} step={1}
                    value={form.videoPosY ?? 30}
                    onChange={(e) => setForm({ videoPosY: Number(e.target.value) })}
                    style={{ flex: 1, accentColor: BRAND.colors.primary }}
                    title="Subí o bajá el video para encuadrar la cara (default 30% = un poco arriba)"
                  />
                  <span style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, minWidth: 36 }}>
                    {form.videoPosY ?? 30}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setForm({ videoPosX: undefined, videoPosY: undefined })}
                  style={{ alignSelf: "flex-start", padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, border: `1.5px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.gray, cursor: "pointer", marginTop: 2 }}
                  title="Vuelve al encuadre automático: centra tu cara en el panel">
                  ↺ Reset abajo
                </button>
              </div>
            </div>
          </div>

          {/* Filtros de color por sección */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Filtros de color</label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, marginBottom: 8, lineHeight: 1.4 }}>
              Aplica un look de color a cada sección. En layout single sólo aplica el de abajo (el video).
            </p>
            {([
              { key: "topFilter" as const, label: "⬆️ Arriba (imágenes / videos)" },
              { key: "bottomFilter" as const, label: "⬇️ Abajo (speaker)" },
            ]).map(({ key, label }) => (
              <div key={key} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.primaryDark, marginBottom: 6 }}>{label}</div>
                <div className="flex flex-wrap gap-2">
                  {([
                    { v: "none", l: "Sin filtro" },
                    { v: "bw", l: "B&N" },
                    { v: "noir", l: "Noir" },
                    { v: "sepia", l: "Sepia" },
                    { v: "vintage", l: "Vintage" },
                    { v: "cool", l: "Frío" },
                    { v: "warm", l: "Cálido" },
                    { v: "vivid", l: "Vibrante" },
                    { v: "muted", l: "Apagado" },
                  ] as const).map(({ v, l }) => {
                    const activeVal = (form[key] ?? "none");
                    const on = activeVal === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setForm({ [key]: v })}
                        style={{
                          padding: "5px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer",
                          border: `1.5px solid ${on ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                          background: on ? BRAND.colors.primary : BRAND.colors.white,
                          color: on ? BRAND.colors.white : BRAND.colors.gray,
                        }}
                      >
                        {l}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Animación Ken Burns */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Animación de imágenes (Ken Burns)</label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, marginBottom: 8, lineHeight: 1.4 }}>
              Zoom y paneo lento sobre las fotos del panel superior para que se vean como video. No afecta a los clips de video.
            </p>
            <button
              type="button"
              onClick={() => setForm({ kenBurns: !(form.kenBurns ?? true) })}
              style={{
                padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer",
                border: `1.5px solid ${(form.kenBurns ?? true) ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                background: (form.kenBurns ?? true) ? BRAND.colors.primary : BRAND.colors.white,
                color: (form.kenBurns ?? true) ? BRAND.colors.white : BRAND.colors.gray,
              }}
            >
              {(form.kenBurns ?? true) ? "✓ Animación activada" : "Animación desactivada"}
            </button>
            {(form.kenBurns ?? true) && (
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, minWidth: 70 }}>Intensidad</span>
                <input
                  type="range" min={1.05} max={1.6} step={0.01}
                  value={form.kenBurnsIntensity ?? 1.18}
                  onChange={(e) => setForm({ kenBurnsIntensity: Number(e.target.value) })}
                  style={{ flex: 1, accentColor: BRAND.colors.primary }}
                  title="Cuánto zoom/paneo aplica (más alto = más movimiento)"
                />
                <span style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, minWidth: 44 }}>
                  +{Math.round(((form.kenBurnsIntensity ?? 1.18) - 1) * 100)}%
                </span>
              </div>
            )}
          </div>

          {/* Effects */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Efectos visuales</label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, marginBottom: 6, lineHeight: 1.4 }}>
              Marcadores que la IA aplica en momentos clave del video. Pasá el mouse sobre cada uno para ver qué hace.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {([
                { v: "zoom",       l: "🔍 Zoom dinámico", title: "La IA detecta el momento más importante y mete un zoom suave a la cara del speaker. Sirve para crear énfasis sin tocar nada manual." },
                { v: "bw",         l: "⬛ Blanco y negro", title: "Aplica un filtro B&N en momentos de tensión o frase fuerte. La IA elige el segundo, vos solo activás el efecto." },
                { v: "highlight",  l: "🟠 Flash highlight", title: "Un destello del color primario sobre la frase clave. Llama la atención al ojo del usuario en redes." },
                { v: "splitscreen",l: "🔀 Split-screen",   title: "Marca momentos donde aparece visual extra (foto / b-roll) sobre el video. Esto sólo agrega marcadores extra; el split como layout permanente se elige más arriba." },
              ] as const).map(({ v, l, title }) => {
                const active = form.effects.includes(v);
                return (
                  <button key={v} onClick={() => toggleEffect(v)}
                    title={title}
                    style={{ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                      border: `2px solid ${active ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                      background: active ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                      color: active ? BRAND.colors.primaryDark : BRAND.colors.dark }}>
                    {l}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Música de fondo */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
              Música de fondo (opcional)
            </label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, marginBottom: 6, lineHeight: 1.4 }}>
              Subí un MP3 / WAV. El sistema baja el volumen automáticamente cuando vos hablás (auto-ducking) y lo sube en silencios. Sin clipping.
            </p>
            <input
              ref={musicFileRef}
              type="file"
              accept="audio/*"
              onChange={(e) => setMusicFile(e.target.files?.[0] ?? null)}
              style={{ display: "none" }}
            />
            {!musicFile ? (
              <button
                onClick={() => musicFileRef.current?.click()}
                title="Cargá un audio (mp3, wav, m4a). Se mezcla por debajo de tu voz; vos no tenés que ajustar volúmenes."
                style={{
                  padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                  border: `2px dashed ${BRAND.colors.lightGray}`,
                  background: BRAND.colors.white, color: BRAND.colors.dark,
                }}
              >
                🎵 Subir música
              </button>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{
                  padding: "8px 12px", borderRadius: 8, fontSize: 12,
                  background: `${BRAND.colors.primary}15`, color: BRAND.colors.primaryDark,
                  border: `2px solid ${BRAND.colors.primary}`, fontWeight: 600,
                }}>
                  🎵 {musicFile.name}
                </span>
                <button
                  onClick={() => { setMusicFile(null); if (musicFileRef.current) musicFileRef.current.value = ""; }}
                  title="Quitar la música. El video quedará solo con tu voz."
                  style={{
                    padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                    border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.dark,
                  }}
                >
                  ✖ Quitar
                </button>
              </div>
            )}
          </div>

          {/* Lower third / chyron */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
              Lower third (chyron)
            </label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, marginBottom: 8, lineHeight: 1.4 }}>
              Nombre y cargo que aparecen animados en la parte inferior del video, como en los noticieros o entrevistas. Se desliza desde la izquierda a los 0.5s y desaparece a los 4.5s.
            </p>
            <button
              onClick={() => setForm({ showLowerThird: !form.showLowerThird })}
              title={form.showLowerThird ? "Desactivar el chyron animado." : "Activar nombre + cargo animado en la parte inferior del video."}
              style={{
                padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                border: `2px solid ${form.showLowerThird ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                background: form.showLowerThird ? `${BRAND.colors.primary}15` : BRAND.colors.white,
                color: form.showLowerThird ? BRAND.colors.primaryDark : BRAND.colors.dark,
                marginBottom: 10,
              }}
            >
              {form.showLowerThird ? "✅ Chyron activado" : "🎙️ Activar chyron"}
            </button>
            {form.showLowerThird && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <input
                  type="text"
                  placeholder="Nombre (ej: Mara López)"
                  value={form.speakerName ?? ""}
                  onChange={(e) => setForm({ speakerName: e.target.value })}
                  title="Nombre completo del speaker. Aparece en blanco en el chyron."
                  style={{
                    padding: "10px 14px", borderRadius: 8, fontSize: 14,
                    border: `1.5px solid ${BRAND.colors.lightGray}`,
                    outline: "none", color: BRAND.colors.dark,
                    background: BRAND.colors.white,
                  }}
                />
                <input
                  type="text"
                  placeholder="Handle o cargo (ej: @maralopez · Directora Creativa)"
                  value={form.speakerHandle ?? ""}
                  onChange={(e) => setForm({ speakerHandle: e.target.value })}
                  title="Handle de redes o cargo. Aparece debajo del nombre en el color de la paleta."
                  style={{
                    padding: "10px 14px", borderRadius: 8, fontSize: 14,
                    border: `1.5px solid ${BRAND.colors.lightGray}`,
                    outline: "none", color: BRAND.colors.dark,
                    background: BRAND.colors.white,
                  }}
                />
              </div>
            )}
          </div>

          {/* Intro / Outro */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
              Intro / Outro con logo
            </label>
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, marginBottom: 10, lineHeight: 1.4 }}>
              1.5s de branding animado al inicio y/o al final. Si subís un logo propio, se usa ese; si no, usa el rombo All Aideas por defecto.
            </p>

            {/* Posición: ninguno / solo intro / solo outro / ambos */}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {([
                { v: "none"  as const, l: "🚫 Sin intro/outro",  title: "No agrega nada al principio ni al final del video." },
                { v: "intro" as const, l: "▶️ Solo intro",        title: "Agrega 1.5s de logo animado al INICIO. El overlay se desvanece para revelar el video." },
                { v: "outro" as const, l: "⏹ Solo outro",         title: "Agrega 1.5s de logo animado al FINAL del video." },
                { v: "both"  as const, l: "🎬 Intro + outro",     title: "Agrega 1.5s al inicio Y 1.5s al final. Total: 3s extra de branding." },
              ]).map(({ v, l, title }) => {
                const active = (form.introOutroMode ?? "none") === v;
                return (
                  <button
                    key={v}
                    onClick={() => setForm({ introOutroMode: v })}
                    title={title}
                    style={{
                      padding: "8px 14px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                      border: `2px solid ${active ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                      background: active ? `${BRAND.colors.primary}15` : BRAND.colors.white,
                      color: active ? BRAND.colors.primaryDark : BRAND.colors.dark,
                    }}
                  >
                    {l}
                  </button>
                );
              })}
            </div>

          </div>

          {/* Marca y paleta */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
              Marca y paleta
            </label>

            {/* Watermark toggle */}
            <div style={{ marginTop: 8 }}>
              <button
                onClick={() => setForm({ showWatermark: !(form.showWatermark ?? true) })}
                title="Activado: aparece la firma “ALL AIDEAS” discreta en una esquina del video. Apagado: video limpio sin marca, listo para usar con otro branding."
                style={{
                  padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                  border: `2px solid ${(form.showWatermark ?? true) ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                  background: (form.showWatermark ?? true) ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                  color: (form.showWatermark ?? true) ? BRAND.colors.primaryDark : BRAND.colors.dark,
                }}
              >
                {(form.showWatermark ?? true) ? "💧 Mostrar marca ALL AIDEAS" : "🚫 Sin marca de agua"}
              </button>
              <p style={{ fontSize: 10, color: BRAND.colors.gray, marginTop: 4, lineHeight: 1.4 }}>
                Apagá la marca si vas a publicar el video sin branding.
              </p>
            </div>

            {/* Palette selector */}
            <div style={{ marginTop: 12 }}>
              <label style={{ fontSize: 11, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
                Paleta de colores
              </label>
              <div className="flex flex-wrap gap-2 mt-1">
                {(Object.keys(PALETTE_LABEL) as ColorPalette[]).map((p) => {
                  const active = (form.palette ?? "allAideas") === p;
                  const swatches = PALETTE_SWATCHES[p];
                  return (
                    <button
                      key={p}
                      onClick={() => setForm({ palette: p })}
                      title={PALETTE_HELP[p]}
                      style={{
                        padding: "8px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                        border: `2px solid ${active ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                        background: active ? `${BRAND.colors.primary}15` : BRAND.colors.white,
                        color: active ? BRAND.colors.primaryDark : BRAND.colors.dark,
                        display: "flex", alignItems: "center", gap: 8,
                      }}
                    >
                      <span style={{ display: "inline-flex", gap: 2 }}>
                        {swatches.map((c, i) => (
                          <span key={i} style={{ width: 12, height: 12, borderRadius: 3, background: c, border: "1px solid rgba(0,0,0,0.15)" }} />
                        ))}
                      </span>
                      <span>{PALETTE_LABEL[p]}</span>
                    </button>
                  );
                })}
              </div>
              <p style={{ fontSize: 10, color: BRAND.colors.gray, marginTop: 6, lineHeight: 1.4 }}>
                La paleta reemplaza los acentos de subtítulos, divider del split y branding en el render final.
              </p>

              {/* Custom palette color pickers */}
              {(form.palette ?? "allAideas") === "custom" && (
                <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
                  {(["primary", "primaryDark", "navy"] as const).map((role) => {
                    const labels = { primary: "Principal", primaryDark: "Variante oscura", navy: "Fondo/texto" };
                    const current = form.customPalette ?? DEFAULT_CUSTOM_PALETTE;
                    return (
                      <label key={role} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, color: BRAND.colors.gray, fontWeight: 600 }}>
                        {labels[role]}
                        <input
                          type="color"
                          value={current[role]}
                          onChange={(e) => {
                            const updated = { ...DEFAULT_CUSTOM_PALETTE, ...(form.customPalette ?? {}), [role]: e.target.value };
                            setForm({ customPalette: updated, palette: "custom" });
                          }}
                          style={{ width: 40, height: 32, borderRadius: 6, border: `1px solid ${BRAND.colors.lightGray}`, cursor: "pointer", padding: 2 }}
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Logo de marca */}
            <div style={{ marginTop: 14 }}>
              <label style={{ fontSize: 11, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
                Logo
              </label>
              <p style={{ fontSize: 10, color: BRAND.colors.gray, margin: "4px 0 8px", lineHeight: 1.4 }}>
                PNG o SVG con fondo transparente. Se usa en intro/outro y como watermark. Se guarda para tu proxima sesion.
              </p>
              {!(form.brandLogoUrl ?? form.introLogoUrl) ? (
                <button
                  onClick={() => {
                    const inp = document.createElement("input");
                    inp.type = "file";
                    inp.accept = "image/*";
                    inp.onchange = () => {
                      const f = inp.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = (e) => setForm({ brandLogoUrl: e.target?.result as string });
                      reader.readAsDataURL(f);
                    };
                    inp.click();
                  }}
                  title="Subi tu logo. Queda guardado para la proxima sesion."
                  style={{
                    padding: "8px 14px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                    border: `2px dashed ${BRAND.colors.lightGray}`,
                    background: BRAND.colors.white, color: BRAND.colors.dark,
                  }}
                >
                  Subir logo propio
                </button>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <img
                    src={form.brandLogoUrl ?? form.introLogoUrl}
                    alt="logo"
                    style={{ height: 48, objectFit: "contain", borderRadius: 6, border: `1px solid ${BRAND.colors.lightGray}`, background: "#f8f8f8", padding: 4 }}
                  />
                  <button
                    onClick={() => setForm({ brandLogoUrl: undefined, introLogoUrl: undefined })}
                    title="Quitar el logo y volver al rombo All Aideas por defecto."
                    style={{
                      padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer",
                      border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.dark,
                    }}
                  >
                    Quitar logo
                  </button>
                </div>
              )}
            </div>
          </div>

            </div>
          </details>

          {/* Stage status */}
          {stage !== "idle" && (
            <div style={{
              padding: "12px 16px", borderRadius: 10, marginBottom: 16,
              background: stage === "error" ? "#FEF2F2" : stage === "ready" ? "#F0FDF4" : `${BRAND.colors.primary}10`,
              border: `1px solid ${stage === "error" ? "#EF4444" : stage === "ready" ? "#22C55E" : BRAND.colors.primary}`,
              fontSize: 14, fontWeight: 600,
              color: stage === "error" ? "#EF4444" : stage === "ready" ? "#22C55E" : BRAND.colors.primaryDark,
            }}>
              {STAGE_LABELS[stage]}
              {stage === "error" && error && (
                <div style={{ fontSize: 12, fontWeight: 400, marginTop: 4, color: "#7F1D1D" }}>{error}</div>
              )}
            </div>
          )}

          {/* Export button */}
          {isReady && (
            <>
              <div data-qa="revision" style={{ marginBottom: 12, padding: "12px 14px", borderRadius: 10, background: BRAND.colors.white, border: `1px solid ${BRAND.colors.lightGray}` }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 6 }}>Antes de exportar</div>
                {avisos.map((a) => (
                  <div key={a.texto} style={{ fontSize: 12, lineHeight: 1.6, color: a.nivel === "ok" ? "#166534" : "#92400E" }}>
                    {a.nivel === "ok" ? "✓" : "⚠️"} {a.texto}{a.que && <span style={{ color: BRAND.colors.gray }}> {a.que}</span>}
                  </div>
                ))}
              </div>
              <button
                onClick={handleExport}
                disabled={exportLoading}
                title="Renderiza el video con Remotion + ffmpeg. Puede tardar 1–5 minutos según la duración."
                style={{
                  width: "100%", padding: "16px 24px", borderRadius: 12, border: "none",
                  background: exportLoading ? BRAND.colors.gray : `linear-gradient(135deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`,
                  color: BRAND.colors.white, fontSize: 16, fontWeight: 700, cursor: exportLoading ? "not-allowed" : "pointer",
                }}>
                {exportLoading
                  ? `⏳ Renderizando… ${Math.round(exportProgress * 100)}%`
                  : "🎬 Exportar MP4"}
              </button>
              {exportError && (
                <div style={{ marginTop: 10, padding: "10px 14px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 12 }}>
                  {exportError}
                </div>
              )}
              {exportLoading && (
                <div style={{ marginTop: 10, padding: "12px 14px", borderRadius: 10, background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1E3A8A", fontSize: 12 }}>
                  {/* Barra de progreso */}
                  <div style={{ width: "100%", height: 8, background: "#DBEAFE", borderRadius: 999, overflow: "hidden", marginBottom: 8 }}>
                    <div
                      style={{
                        width: `${Math.max(2, Math.round(exportProgress * 100))}%`,
                        height: "100%",
                        background: `linear-gradient(90deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`,
                        borderRadius: 999,
                        transition: "width 0.4s ease-out",
                      }}
                    />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                    <span style={{ fontWeight: 600 }}>{exportMessage || "🎞️ Render en curso..."}</span>
                    <span style={{ fontVariantNumeric: "tabular-nums", opacity: 0.75 }}>
                      {Math.round(exportProgress * 100)}%
                    </span>
                  </div>
                  <div style={{ marginTop: 6, fontSize: 11, opacity: 0.7 }}>
                    No cierres esta pestaña. La descarga arranca sola al terminar.
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* ── PREVIEW ── sticky: se queda visible mientras scrolleás el form */}
        <div style={{ position: "sticky", top: 16, alignSelf: "start" }}>
          {isReady ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                <h3 style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 700, color: BRAND.colors.navy }}>{project.analysis!.title}</h3>
                <button onClick={handleExport} disabled={exportLoading} title="Exportar MP4 con las opciones actuales. No re-sube ni re-procesa el video." style={{ flex: "none", padding: "11px 18px", borderRadius: 10, border: "none", fontSize: 14, fontWeight: 800, color: BRAND.colors.white, cursor: exportLoading ? "wait" : "pointer", background: exportLoading ? BRAND.colors.gray : BRAND.colors.primaryDark }}>
                  {exportLoading ? `Exportando ${Math.round(exportProgress * 100)}%` : "🎬 Exportar MP4"}
                </button>
              </div>

              {/* El video y el bot lado a lado: pedís y lo ves sin moverte. */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "stretch" }}>

              {/* Remotion Player */}
              <div style={{ flex: form.format === "16:9" ? "1 1 100%" : "0 0 auto", height: form.format === "16:9" ? undefined : 560, margin: "0 auto", borderRadius: 16, overflow: "hidden", boxShadow: "0 4px 24px rgba(0,0,0,0.15)", aspectRatio: form.format === "16:9" ? "16/9" : "9/16" }}>
                <Player
                  ref={playerRef}
                  component={VideoComposition}
                  inputProps={{
                    videoUrl: project.videoUrl!,
                    transcription: project.transcription!,
                    analysis: project.analysis!,
                    form,
                    extraAssets: Object.fromEntries(
                      extraAssets.map((a) => [a.id, { url: a.previewUrl, kind: a.kind, durationSec: a.durationSec }])
                    ),
                  }}
                  durationInFrames={totalFrames}
                  fps={FPS}
                  compositionWidth={form.format === "16:9" ? 1920 : 1080}
                  compositionHeight={form.format === "16:9" ? 1080 : 1920}
                  style={{ width: "100%" }}
                  controls
                />
              </div>

              <AsistentePanel
                visuals={project.analysis!.topVisuals ?? []}
                cabezal={cabezal} armarPedido={armarPedido} aplicar={aplicarDelBot} ponerOpcion={ponerOpcion}
                deshacer={historial.deshacer} rehacer={historial.rehacer} puede={historial.puede}
              />
              </div>

              {/* Transcription */}
              <div style={{ marginTop: 16, background: BRAND.colors.white, borderRadius: 12, padding: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
                    Transcripción ({project.transcription!.words.length} palabras)
                  </div>
                  {!editingTranscript ? (
                    <button
                      onClick={() => { setTranscriptDraft(project.transcription!.text); setEditingTranscript(true); }}
                      style={{ fontSize: 12, fontWeight: 600, color: BRAND.colors.primary, background: `${BRAND.colors.primary}15`, border: "none", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}
                    >
                      ✏ Editar
                    </button>
                  ) : (
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        onClick={() => {
                          setProject(p => {
                            const old = p.transcription!;
                            const newWords = transcriptDraft.trim().split(/\s+/).filter(Boolean);
                            const oldWords = old.words;
                            const mapped = newWords.map((w, i) => {
                              const ratio = oldWords.length > 0 ? i / newWords.length : 0;
                              const srcIdx = Math.min(Math.round(ratio * oldWords.length), oldWords.length - 1);
                              const src = oldWords[srcIdx] ?? oldWords[oldWords.length - 1];
                              return { word: w, start: src.start, end: src.end };
                            });
                            // Actualizar también topVisuals para que KineticTypography
                            // muestre el texto corregido (no el original de Whisper)
                            const updatedAnalysis = p.analysis ? {
                              ...p.analysis,
                              topVisuals: (p.analysis.topVisuals ?? []).map(v => {
                                const visEnd = v.atSec + v.durationSec;
                                const phrase = mapped
                                  .filter(w => w.end >= v.atSec && w.start <= visEnd)
                                  .map(w => w.word)
                                  .join(" ");
                                return phrase.trim() ? { ...v, text: phrase } : v;
                              }),
                            } : p.analysis;
                            return {
                              ...p,
                              transcription: { ...old, text: transcriptDraft, words: mapped },
                              analysis: updatedAnalysis,
                            };
                          });
                          setEditingTranscript(false);
                        }}
                        style={{ fontSize: 12, fontWeight: 600, color: BRAND.colors.white, background: BRAND.colors.primary, border: "none", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}
                      >
                        Guardar
                      </button>
                      <button
                        onClick={() => setEditingTranscript(false)}
                        style={{ fontSize: 12, fontWeight: 600, color: BRAND.colors.gray, background: BRAND.colors.lightGray, border: "none", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
                {editingTranscript ? (
                  <textarea
                    value={transcriptDraft}
                    onChange={e => setTranscriptDraft(e.target.value)}
                    style={{ width: "100%", minHeight: 120, fontSize: 13, color: BRAND.colors.dark, lineHeight: 1.6, border: `1px solid ${BRAND.colors.primary}`, borderRadius: 8, padding: 10, resize: "vertical", fontFamily: "inherit", boxSizing: "border-box" }}
                    autoFocus
                  />
                ) : (
                  <p style={{ fontSize: 13, color: BRAND.colors.dark, lineHeight: 1.6, maxHeight: 120, overflowY: "auto", margin: 0 }}>
                    {project.transcription!.text}
                  </p>
                )}
              </div>

              {/* Caption + hashtags */}
              <div style={{ marginTop: 12, background: BRAND.colors.white, borderRadius: 12, padding: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>Caption</div>
                <p style={{ fontSize: 13, color: BRAND.colors.dark, lineHeight: 1.6 }}>{project.analysis!.caption}</p>
                <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {project.analysis!.hashtags.map((h, i) => (
                    <span key={i} onClick={() => navigator.clipboard.writeText(h)}
                      style={{ padding: "4px 10px", borderRadius: 20, background: `${BRAND.colors.primary}15`, color: BRAND.colors.primaryDark, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      {h}
                    </span>
                  ))}
                </div>
              </div>

              {/* Thumbnail IA */}
              <div style={{ marginTop: 12, background: BRAND.colors.white, borderRadius: 12, padding: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Thumbnail con IA</div>
                  <button
                    onClick={handleGenerateThumbnail}
                    disabled={thumbnailLoading}
                    title="Gemini analiza el video y genera las especificaciones + imagen de fondo para el thumbnail ideal"
                    style={{
                      padding: "7px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, border: "none",
                      background: thumbnailLoading ? BRAND.colors.lightGray : `linear-gradient(135deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`,
                      color: thumbnailLoading ? BRAND.colors.gray : BRAND.colors.white,
                      cursor: thumbnailLoading ? "not-allowed" : "pointer",
                    }}>
                    {thumbnailLoading ? "⏳ Generando..." : "🖼 Generar thumbnail"}
                  </button>
                </div>

                {/* Frame picker */}
                {project.videoUrl && project.transcription && (
                  <div style={{ marginBottom: 12, padding: "12px", borderRadius: 8, background: BRAND.colors.lightGray }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>
                      Elegir frame como fondo
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <input
                        type="range"
                        min={0}
                        max={Math.floor(project.transcription.duration)}
                        step={1}
                        value={frameSeekSec}
                        onChange={(e) => {
                          const sec = Number(e.target.value);
                          setFrameSeekSec(sec);
                          if (hiddenVideoRef.current) hiddenVideoRef.current.currentTime = sec;
                        }}
                        title="Mover para elegir el segundo del video"
                        style={{ flex: "1 1 120px", accentColor: BRAND.colors.primary }}
                      />
                      <span style={{ fontSize: 11, color: BRAND.colors.gray, minWidth: 36 }}>
                        {frameSeekSec}s
                      </span>
                      <button
                        onClick={captureFrame}
                        title="Captura este frame del video para usarlo como imagen de fondo del thumbnail"
                        style={{
                          padding: "6px 12px", borderRadius: 7, border: `1px solid ${BRAND.colors.primary}`,
                          background: BRAND.colors.white, color: BRAND.colors.primaryDark,
                          fontSize: 12, fontWeight: 600, cursor: "pointer",
                        }}>
                        📸 Capturar frame
                      </button>
                      {capturedFrameUrl && (
                        <button
                          onClick={() => setCapturedFrameUrl(null)}
                          title="Descarta el frame capturado y usa imagen generada por IA"
                          style={{ padding: "6px 10px", borderRadius: 7, border: "1px solid #E0E0E0", background: BRAND.colors.white, color: BRAND.colors.gray, fontSize: 12, cursor: "pointer" }}>
                          × Quitar frame
                        </button>
                      )}
                    </div>
                    {capturedFrameUrl && (
                      <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={capturedFrameUrl} alt="Frame capturado" style={{ width: 80, height: 45, objectFit: "cover", borderRadius: 5, border: `2px solid ${BRAND.colors.primary}` }} />
                        <span style={{ fontSize: 11, color: "#22c55e", fontWeight: 600 }}>
                          ✓ Frame en {frameSeekSec}s — se usará como fondo del thumbnail
                        </span>
                      </div>
                    )}
                    {!capturedFrameUrl && (
                      <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 6, marginBottom: 0 }}>
                        Opcional: elegí un frame del video como fondo. Si no, la IA genera una imagen.
                      </p>
                    )}
                  </div>
                )}

                {thumbnailError && (
                  <div style={{ padding: "8px 12px", borderRadius: 8, background: "#FEF2F2", border: "1px solid #FECACA", display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, color: "#DC2626" }}>❌ {thumbnailError}</span>
                    <button onClick={() => setThumbnailError(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#DC2626", fontSize: 14 }}>×</button>
                  </div>
                )}

                {thumbnail ? (
                  <div>
                    {/* Preview imagen */}
                    {thumbnail.imageUrl && (
                      <div style={{ position: "relative", borderRadius: 10, overflow: "hidden", marginBottom: 12 }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbnail.imageUrl} alt="Thumbnail generado" style={{ width: "100%", display: "block", borderRadius: 10 }} />
                        {/* Overlay con texto */}
                        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "16px", background: "linear-gradient(to top, rgba(0,0,0,0.8) 0%, transparent 60%)" }}>
                          <div style={{ fontSize: 22, fontWeight: 900, color: "#fff", lineHeight: 1.1, textShadow: "0 2px 8px rgba(0,0,0,0.8)" }}>
                            {thumbnail.headline}
                          </div>
                          {thumbnail.subheadline && (
                            <div style={{ fontSize: 13, fontWeight: 600, color: "rgba(255,255,255,0.85)", marginTop: 4, textShadow: "0 1px 4px rgba(0,0,0,0.7)" }}>
                              {thumbnail.subheadline}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Datos del thumbnail */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {[
                        { label: "Headline", value: thumbnail.headline },
                        { label: "Subheadline", value: thumbnail.subheadline },
                        { label: "Momento clave", value: thumbnail.keyMoment },
                        { label: "Paleta", value: thumbnail.colorScheme },
                        { label: "Estilo", value: thumbnail.style },
                      ].filter((r) => r.value).map(({ label, value }) => (
                        <div key={label} style={{ display: "flex", gap: 8 }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, minWidth: 90, paddingTop: 2 }}>{label.toUpperCase()}</span>
                          <span style={{ fontSize: 12, color: BRAND.colors.dark, lineHeight: 1.5 }}>{value}</span>
                        </div>
                      ))}
                      <div style={{ display: "flex", gap: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, minWidth: 90, paddingTop: 2 }}>PROMPT IA</span>
                        <span style={{ fontSize: 12, color: BRAND.colors.gray, lineHeight: 1.5, fontStyle: "italic" }}>{thumbnail.imagePrompt}</span>
                      </div>
                    </div>

                    {/* Descarga de imagen */}
                    {thumbnail.imageUrl && (
                      <a
                        href={thumbnail.imageUrl}
                        download="thumbnail.png"
                        style={{ display: "inline-block", marginTop: 12, padding: "8px 16px", borderRadius: 8, fontSize: 12, fontWeight: 700, background: BRAND.colors.navy, color: BRAND.colors.white, textDecoration: "none" }}>
                        ⬇ Descargar thumbnail
                      </a>
                    )}

                    <button
                      onClick={() => setThumbnail(null)}
                      style={{ marginTop: 8, marginLeft: 8, padding: "8px 16px", borderRadius: 8, fontSize: 12, border: `1px solid ${BRAND.colors.lightGray}`, background: "none", color: BRAND.colors.gray, cursor: "pointer" }}>
                      × Cerrar
                    </button>
                  </div>
                ) : !thumbnailLoading && (
                  <p style={{ fontSize: 12, color: BRAND.colors.gray, margin: 0 }}>
                    Generá el thumbnail ideal con IA a partir de la transcripción del video.
                  </p>
                )}
              </div>
            </>
          ) : (
            <div style={{ height: 400, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: BRAND.colors.white, borderRadius: 16, boxShadow: "0 2px 16px rgba(0,0,0,0.06)", color: BRAND.colors.gray }}>
              <div style={{ fontSize: 56, marginBottom: 16 }}>🎬</div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>El preview aparece acá</div>
              <div style={{ fontSize: 14, marginTop: 4 }}>Subí un video para empezar</div>
              {stage === "transcribing" && (
                <div style={{ marginTop: 16, fontSize: 13, color: BRAND.colors.primary, fontWeight: 600 }}>
                  🎙️ Whisper procesando...
                </div>
              )}
              {stage === "analyzing" && (
                <div style={{ marginTop: 16, fontSize: 13, color: BRAND.colors.primary, fontWeight: 600 }}>
                  🤖 Gemini analizando efectos...
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
