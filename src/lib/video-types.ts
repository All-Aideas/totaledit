// ─── Transcription ────────────────────────────────────────────────────────────

export interface TranscribedWord {
  word: string;
  start: number; // seconds
  end: number;   // seconds
}

export interface TranscriptionResult {
  words: TranscribedWord[];
  text: string;        // full transcript
  duration: number;    // total video duration in seconds
  language: string;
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

// ─── AI Analysis ──────────────────────────────────────────────────────────────

export interface VideoAnalysis {
  effects: VideoEffect[];
  title: string;        // título sugerido para el video
  caption: string;      // caption para RRSS
  hashtags: string[];
  splitScreenAt?: number[];  // timestamps en segundos donde poner split-screen
}

// ─── Video Form ───────────────────────────────────────────────────────────────

export type VideoFormat = "9:16" | "16:9" | "both";
export type SubtitleStyle = "word-by-word" | "sentence" | "none";

export interface VideoForm {
  objective: "virality" | "educational" | "promotional";
  tone: "formal" | "conversational" | "motivational";
  format: VideoFormat;
  subtitleStyle: SubtitleStyle;
  effects: EffectType[];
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
