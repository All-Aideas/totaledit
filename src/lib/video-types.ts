import type { Acabado } from "./acabado.ts";
import type { Escena } from "./escena3d.ts";

// ─── Transcription ────────────────────────────────────────────────────────────

export interface TranscribedWord {
  word: string;
  start: number; // seconds
  end: number;   // seconds
  // Pausa que había antes de esta palabra y se cortó. Sin esto, al quitar silencios
  // los subtítulos pegaban el final de una frase con el principio de la otra.
  pausaSec?: number;
}

export interface TranscriptionResult {
  words: TranscribedWord[];
  text: string;        // full transcript
  duration: number;    // total video duration in seconds
  language: string;
  // Silencios medidos en el AUDIO con ffmpeg (ver src/lib/silencios.ts). Los
  // usa calcularCortes() además de los huecos entre palabras, porque Whisper
  // a veces estira una palabra por encima de la pausa. Opcional: las
  // transcripciones viejas (historial) no lo traen y se cortan sólo por palabras.
  silencios?: { startSec: number; endSec: number }[];
  silenciosUmbralDb?: number;
  silenciosError?: string;   // por qué no se pudieron medir (no frena nada)
}

// ─── Effects ──────────────────────────────────────────────────────────────────

export type EffectType = "bw" | "zoom" | "splitscreen" | "highlight" | "sound";

export interface VideoEffect {
  type: EffectType;
  startSec: number;
  endSec: number;
  intensity?: number;  // 0-1
  label?: string;      // descripción del momento (de Gemini)
}

// ─── Extra assets (b-roll / imágenes intercaladas) ────────────────────────────

// "gif" se separa de "image" porque necesita <Gif> de @remotion/gif para
// animarse: un <Img> con un .gif muestra sólo el primer frame en el render.
// No alcanza con mirar la extensión del archivo — en el preview los assets son
// blob: URLs sin extensión.
export type AssetKind = "image" | "gif" | "video";
export type AssetMode = "fullscreen" | "overlay";

export interface ExtraAssetMeta {
  id: string;            // identificador estable (ej. "asset-0", "asset-1")
  kind: AssetKind;
  filename: string;
  durationSec?: number;  // solo para video — duración real del archivo
  preferredDurationSec?: number;  // override del usuario para el placement (1-10s)
  preferredMode?: AssetMode;       // override del usuario: fullscreen | overlay | undefined (lo decide Gemini)
  // Ubicación manual en la línea de tiempo del video principal. Cuando el
  // usuario los define, MANDAN sobre lo que decida la IA: es una instrucción
  // explícita, no una sugerencia. Si el clip dura menos que (salidaSec -
  // entradaSec), se repite en loop para llenar el hueco.
  entradaSec?: number;             // en qué segundo del video principal entra
  salidaSec?: number;              // en qué segundo sale
}

export interface AssetPlacement {
  assetId: string;       // id del ExtraAssetMeta
  atSec: number;         // segundo del video principal donde aparece
  durationSec: number;   // cuánto se ve en pantalla
  mode: AssetMode;       // "fullscreen" reemplaza visualmente; "overlay" pip esquina
  label?: string;        // descripción del momento (de Gemini)
}

// ─── Top visuals (panel superior del split) ───────────────────────────────────
// Cada TopVisual es un segmento del video donde el panel superior muestra UN
// contenido distinto al speaker (asset extra, foto Unsplash, imagen IA, o
// tipografía animada). Se generan a partir del texto transcripto por Whisper.

// "stock" = clip de video de Pexels, referenciado por URL remota (no se descarga:
// Remotion lo baja solo en el render).
// "wiki" = foto, GIF o video de Wikimedia Commons (lo técnico y específico, sin clave).
// "escena3d" = animación 3D dibujada en la compu (ver escena3d.ts).
export type TopVisualKind = "asset" | "unsplash" | "imagen" | "stock" | "oficial" | "wiki" | "escena3d" | "explicador" | "kinetic";

// Movimiento de cámara sobre una imagen. "detalle" la muestra entera y después
// se mete en `foco`. Sin valor, se alternan solos.
export type CamaraImagen = "quieta" | "acercar" | "alejar" | "recorrer" | "detalle";
// Cómo se pasa del segmento anterior a este. "zoom" atraviesa una imagen hacia la otra.
export type Transicion = "corte" | "fundido" | "zoom" | "deslizar" | "giro3d";

// ─── Explicadores ────────────────────────────────────────────────────────────
// Gráficos dibujados por código (Remotion), sin imágenes ni IA paga. Los datos
// salen SIEMPRE de lo que se dijo: ver validarExplicador() en explicadores.ts.
export type Explicador =
  | { tipo: "dato"; valor: number; unidad: string; etiqueta: string }
  | { tipo: "comparacion"; a: string; b: string; atributo?: string }
  | { tipo: "proceso"; pasos: string[] }
  | { tipo: "definicion"; concepto: string; texto: string }
  | { tipo: "sincronizacion"; antes: string; despues: string };
export type TipoExplicador = Explicador["tipo"];

// Dónde está la cara en el video original, medido en el navegador con un
// detector local. x/y/w/h van de 0 a 1 sobre el cuadro del video.
export interface MuestraRostro { t: number; x: number; y: number; w: number; h: number }
export interface Rostro { aspecto: number; muestras: MuestraRostro[] }

export interface TopVisual {
  id?: string;             // fijo: el bot trabaja sobre esto, no sobre el número de orden
  explicador?: Explicador; // si kind="explicador"
  escena?: Escena;         // si kind="escena3d"
  camara?: CamaraImagen;
  foco?: { x: number; y: number }; // 0-100: hacia qué punto de la imagen va el zoom
  transicion?: Transicion;
  atSec: number;          // segundo donde arranca este visual
  durationSec: number;    // cuánto dura en pantalla
  kind: TopVisualKind;
  text: string;           // texto/frase del segmento (sirve como prompt + caption)
  // Opcionales según kind:
  assetId?: string;       // si kind="asset" → id del ExtraAssetMeta
  imageUrl?: string;      // si kind="unsplash" o "imagen" → URL final (regular o data:base64)
  videoUrl?: string;      // si kind="stock" → URL del clip remoto (mp4)
  query?: string;         // keyword usado para Unsplash/Pexels, o prompt para Imagen
  credit?: string;        // atribución obligatoria en Unsplash y Pexels
  clipOffsetSec?: number; // trim start: segundos dentro del clip a partir del cual reproducir (kind="asset" video o "stock")
  clipDurationSec?: number; // duración real del clip remoto — si es menor que durationSec, se repite en loop
  // Decisión del orquestador: cuánto pesa este momento en el video.
  // "alta" agranda la tipografía y prioriza material propio o video.
  importancia?: "alta" | "media" | "baja";
  razon?: string;         // por qué la IA eligió este tratamiento — se muestra en el editor
  // El usuario lo fijó a mano: atSec/durationSec no se tocan al agregar, borrar
  // o reflowear otros segmentos. Ver reflowTopVisuals() en video-trim.ts.
  locked?: boolean;
  // Cómo se ve la pantalla mientras dura este segmento. Sin valor sigue el
  // layout general (y los tramos de audio en off). "visual" = el contenido de
  // arriba a pantalla completa; "cara" = el speaker a pantalla completa;
  // "dividida" = fuerza el 50/50 aunque el resto del video sea otra cosa.
  pantalla?: PantallaSegmento;
}

export type PantallaSegmento = "dividida" | "visual" | "cara";

// ─── Diagnóstico por segmento ────────────────────────────────────────────────
// Sin esto, cuando una estrategia falla el segmento cae a texto animado en
// silencio y el usuario no tiene forma de saber por qué. Es exactamente el
// síntoma de "el panel de arriba muestra siempre lo mismo".

export interface SegmentDiagnostic {
  index: number;          // posición del segmento
  atSec: number;
  intentado: TopVisualKind;   // qué estrategia le tocaba por round-robin
  resultado: TopVisualKind;   // con qué terminó realmente
  ok: boolean;                // false si tuvo que degradar
  motivo?: string;            // por qué degradó, en castellano
}

// ─── AI Analysis ──────────────────────────────────────────────────────────────

export interface VideoAnalysis {
  effects: VideoEffect[];
  title: string;        // título sugerido para el video
  caption: string;      // caption para RRSS
  hashtags: string[];
  splitScreenAt?: number[];  // timestamps en segundos donde poner split-screen
  assetPlacements?: AssetPlacement[];  // dónde insertar las imágenes/b-roll extra
  rostro?: Rostro;           // para no tapar la cara con las tarjetas (diseño "aire")
  topVisuals?: TopVisual[];  // secuencia de visuales para el panel superior (split layout)
}

// ─── Audio en off por tramos ──────────────────────────────────────────────────
// Un tramo del video donde no se ve al hablante: suena su voz y en pantalla va
// el visual del panel superior a cuadro completo. Los segundos son del video
// ORIGINAL — applyTrim() los corre igual que todo el resto de la línea de tiempo.

export interface VoiceOverRange {
  startSec: number;
  endSec: number;
  label?: string;   // nota del usuario, ej. "acá va el drone"
}

// ─── Video Form ───────────────────────────────────────────────────────────────

export type VideoFormat = "9:16" | "16:9" | "both";
// "highlighted" = sentence-level con la keyword más fuerte agrandada y coloreada con la paleta (estilo Opus Clip / Captions.ai).
// "frases" = 1 a 2 líneas cortadas por sentido, quietas, con la palabra que suena en color.
export type SubtitleStyle = "word-by-word" | "sentence" | "highlighted" | "frases" | "none";
// Posición vertical de los subtítulos en el video. "custom" usa subtitleYPercent (0-100).
export type SubtitlePosition = "top" | "middle" | "bottom" | "custom";
// "split" = vertical split permanente (top dinámico, bottom speaker face-crop) — propuesta de valor
// "single" = video full-frame clásico
// "aire" = tu cara a pantalla completa con las tarjetas arriba de la cabeza;
//          cuando toca una foto o un video, pasa solo a pantalla dividida.
export type VideoLayout = "split" | "single" | "aire";

// Estrategias para llenar el top panel del split-screen.
// El usuario activa/desactiva cada una y el server alterna round-robin entre las activas.
// "oficial" = material publicado por quien hizo lo que se nombra (ver media-oficial.ts).
export type TopStrategy = TopVisualKind;

// Paletas pre-definidas que reemplazan a los colores del brand kit en el render.
// "allAideas" = naranja + navy (default). El resto: B&N, vibrante, pastel, o colores personalizados.
export type ColorPalette = "allAideas" | "bw" | "vibrant" | "pastel" | "custom";

// Filtro de color aplicable por panel (arriba / abajo). "none" = sin filtro.
// Se traduce a una cadena CSS `filter` en el render (grayscale, sepia, saturate, etc.).
export type ColorFilter =
  | "none"
  | "bw"
  | "sepia"
  | "vintage"
  | "cool"
  | "warm"
  | "vivid"
  | "muted"
  | "noir";

// Colores de una paleta personalizada (3 roles = primary, primaryDark, navy).
export interface CustomPaletteColors {
  primary: string;      // color principal (ej. subtítulos activos, keyword highlight)
  primaryDark: string;  // variante oscura / gradiente
  navy: string;         // color de fondo / texto principal
}

export interface VideoForm {
  objective: "virality" | "educational" | "promotional";
  tone: "formal" | "conversational" | "motivational";
  format: VideoFormat;
  layout?: VideoLayout;                  // default: "split"
  subtitleStyle: SubtitleStyle;
  subtitlePosition?: SubtitlePosition;  // default: "middle" en split, "bottom" en single
  subtitleYPercent?: number;             // 0-100, sólo si subtitlePosition === "custom"
  effects: EffectType[];
  // Portada: los primeros segundos muestran el gancho YA dibujado desde el
  // cuadro 0, que es el que las redes toman como miniatura.
  portada?: boolean;                     // default true
  gancho?: string;                       // default: el título del análisis
  topStrategies?: TopStrategy[];         // default: ["asset","unsplash","imagen","kinetic"]
  showWatermark?: boolean;               // default: true — si false oculta "ALL AIDEAS" en BrandingLayer
  palette?: ColorPalette;                // default: "allAideas"
  customPalette?: CustomPaletteColors;   // solo se usa cuando palette === "custom"
  brandLogoUrl?: string;                 // base64 del logo — se usa en watermark, intro y outro
  // Lower third / chyron
  speakerName?: string;                  // nombre visible en el chyron (ej. "Mara López")
  speakerHandle?: string;                // handle/cargo (ej. "@maralopez" o "Directora Creativa")
  showLowerThird?: boolean;              // default: false — activa el chyron animado
  // Intro / outro
  introOutroMode?: "none" | "intro" | "outro" | "both"; // default: "none"
  introLogoUrl?: string;                 // alias de brandLogoUrl — retrocompatibilidad
  // Encuadre del video original en split layout (panel inferior)
  videoPosX?: number;                    // 0-100, default 50 (centro horizontal)
  videoPosY?: number;                    // 0-100, default 30 (un poco arriba para mostrar la cara)
  // Encuadre del panel superior en split layout (imágenes / videos del top)
  topPosX?: number;                      // 0-100, default 50 (centro horizontal)
  topPosY?: number;                      // 0-100, default 50 (centro vertical)
  // Filtros de color por sección (split). En single, topFilter se ignora y el
  // video usa bottomFilter.
  topFilter?: ColorFilter;               // default "none" — panel superior
  bottomFilter?: ColorFilter;            // default "none" — panel inferior (speaker)
  // Animación Ken Burns (zoom/paneo lento sobre imágenes del panel superior)
  // "mezcla" (default) alterna zoom, giro 3D y deslizar entre un visual y el otro.
  transiciones?: "mezcla" | Transicion;
  /** Los 12 efectos de imagen: 0 apagado, 1 normal, 2 fuerte. Sin valor = normal. */
  acabado?: Acabado;
  kenBurns?: boolean;                    // default true — anima las imágenes fijas
  kenBurnsIntensity?: number;            // 1.0-1.3, default 1.08 (zoom máximo)
  // Trim del video original: qué tramo se exporta. Los timestamps son del video
  // ORIGINAL; applyTrim() en src/lib/video-trim.ts los corre al nuevo cero.
  // Ej: trimStartSec 20 + trimEndSec 50 → un clip de 30s.
  trimStartSec?: number;                 // default 0
  trimEndSec?: number;                   // default = duración total
  // Quitar silencios y muletillas (jump cuts). Los cortes se derivan de la
  // transcripción con calcularCortes() en video-trim.ts — no se guardan.
  quitarSilencios?: boolean;             // default false
  silencioMinSec?: number;               // pausa mínima que se corta, default 0.6
  // ─── Audio en off ─────────────────────────────────────────────────────────
  // Tu voz sigue sonando, pero en pantalla se ve el visual elegido en vez de tu
  // cara. Se puede aplicar a todo el video o sólo a ciertos tramos.
  //
  // `voiceOver: true` → todo el video en off.
  // `voiceOverRanges` → sólo esos tramos; el resto usa el layout normal.
  // Si hay tramos definidos, tienen prioridad sobre el booleano.
  voiceOver?: boolean;
  voiceOverRanges?: VoiceOverRange[];
}

// ─── Project state ────────────────────────────────────────────────────────────

export type VideoStage =
  | "idle"
  | "uploading"
  | "transcribing"
  | "analyzing"
  | "ready"
  | "exporting"
  | "error";

export interface VideoProject {
  videoUrl: string;         // object URL del video local
  videoFile: File;
  transcription: TranscriptionResult | null;
  analysis: VideoAnalysis | null;
  form: VideoForm;
  stage: VideoStage;
  error?: string;
}
