export type Platform = "instagram" | "linkedin" | "both";
export type { ThemeId } from "./themes";
export type Objective = "virality" | "educational" | "promotional" | "inspirational";
export type Tone = "formal" | "conversational" | "motivational";
export type HashtagMode = "auto" | "manual";

export type SlideType = "hook" | "content" | "stat" | "quote" | "cta";

export type SlideStatus = "pending" | "approved" | "needs-revision";

export interface Slide {
  type: SlideType;
  title: string;
  body: string;
  emoji?: string;
  highlight?: string;
  imageQuery?: string; // keywords para buscar imagen de fondo
}

export type ImageSource = "unsplash" | "ai";

export interface SlideWithStatus extends Slide {
  status: SlideStatus;
  imageSource: ImageSource;
  imageUrl?: string;       // URL resuelta (Unsplash o data URL de Imagen)
  imageLoading?: boolean;
  imageHistory?: string[]; // URLs previas para deshacer (↶)
}

export interface SlideCount {
  min: number;
  max: number;
}

export interface BrandKit {
  name: string;         // Nombre de la marca
  primary: string;      // Color primario hex (#RRGGBB)
  secondary: string;    // Color secundario hex (#RRGGBB)
  logoUrl?: string;     // URL del logo (opcional)
}

export interface SavedBrandKit extends BrandKit {
  id: string;
  builtin?: boolean;    // true = no se puede eliminar
  createdAt?: string;   // ISO string
}

export interface PostForm {
  platform: Platform;
  text: string;
  extraPrompt?: string;
  objective: Objective;
  tone: Tone;
  hashtagMode: HashtagMode;
  manualHashtags?: string;
  slideCount: SlideCount;
  themeId: import("./themes").ThemeId;
  brandKit?: BrandKit;
  speakerName?: string;   // lower third en slide hook — nombre del speaker
  speakerHandle?: string; // handle o cargo del speaker
  noEmoji?: boolean;      // si true, generar slides sin emojis
}

export interface GeneratedPost {
  improvedText: string;
  slides: Slide[];
  hashtags: string[];
  caption: string;
}

// ─── Stage tracking ────────────────────────────────────────────────────────

export type StageStatus = "pending" | "running" | "done" | "error";

export interface Stage {
  id: string;
  label: string;
  status: StageStatus;
  error?: string;
}

export const GENERATION_STAGES: Stage[] = [
  { id: "validate",  label: "Validando formulario",      status: "pending" },
  { id: "api",       label: "Generando con Gemini AI",   status: "pending" },
  { id: "parse",     label: "Procesando respuesta",      status: "pending" },
  { id: "render",    label: "Preparando slides",         status: "pending" },
];

// Error from API includes which stage failed
export interface ApiError {
  error: string;
  stage?: string;
  detail?: string;
}
