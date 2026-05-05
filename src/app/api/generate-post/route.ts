import { NextRequest, NextResponse } from "next/server";
import { generateJSON } from "@/lib/gemini";
import { buildPostPrompt } from "@/lib/prompts";
import type { PostForm, GeneratedPost } from "@/lib/types";
import { z } from "zod";

function apiError(stage: string, message: string, detail?: string, status = 500) {
  return NextResponse.json({ error: message, stage, detail }, { status });
}

const PostFormSchema = z.object({
  platform: z.enum(["instagram", "linkedin", "both"]),
  text: z.string().min(10, "El texto es muy corto (mínimo 10 caracteres)"),
  extraPrompt: z.string().optional(),
  objective: z.enum(["virality", "educational", "promotional", "inspirational"]),
  tone: z.enum(["formal", "conversational", "motivational"]),
  hashtagMode: z.enum(["auto", "manual"]),
  manualHashtags: z.string().optional(),
  slideCount: z.object({
    min: z.number().min(1).max(15),
    max: z.number().min(1).max(15)
  }).refine(data => data.min <= data.max, { message: "Rango de slides inválido (min > max)" }),
  themeId: z.string(),
  brandKit: z.object({
    name: z.string(),
    primary: z.string(),
    secondary: z.string(),
    logoUrl: z.string().optional()
  }).optional(),
  speakerName: z.string().optional(),
  speakerHandle: z.string().optional(),
  noEmoji: z.boolean().optional()
});

// Regex global de emojis (Unicode ranges: miscelánea técnica, flechas, símbolos, dingbats, VS selectors, pictográficos, flags)
const EMOJI_RE = /[\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FEFF}\u{1F000}-\u{1FFFF}\u{1F1E6}-\u{1F1FF}]/gu;

function stripEmojiText(s: string | undefined): string | undefined {
  if (!s) return s;
  return s.replace(EMOJI_RE, "").replace(/\s{2,}/g, " ").trim();
}

export async function POST(req: NextRequest) {
  let form: PostForm;

  // Stage: parse_body
  try {
    const body = await req.json();
    form = PostFormSchema.parse(body) as PostForm;
  } catch (e) {
    if (e instanceof z.ZodError) {
      return apiError("validate", e.issues[0].message, JSON.stringify(e.issues), 400);
    }
    return apiError("parse_body", "No se pudo leer el formulario", String(e), 400);
  }

  // Stage: build_prompt
  let prompt: string;
  try {
    prompt = buildPostPrompt(form);
  } catch (e) {
    return apiError("build_prompt", "Error construyendo el prompt", String(e));
  }

  // Stage: gemini_call
  let result: GeneratedPost;
  try {
    result = await generateJSON<GeneratedPost>(prompt);
  } catch (e) {
    return apiError("gemini_call", "Error en la llamada a Gemini AI", String(e));
  }

  // Stage: parse_response
  if (!result.slides || !Array.isArray(result.slides) || result.slides.length === 0) {
    return apiError("parse_response", "La IA no devolvió slides válidos", JSON.stringify(result));
  }

  // Stage: process_hashtags
  try {
    if (form.hashtagMode === "manual" && form.manualHashtags) {
      result.hashtags = form.manualHashtags
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((h) => (h.startsWith("#") ? h : `#${h}`));
    }
  } catch (e) {
    return apiError("process_hashtags", "Error procesando hashtags", String(e));
  }

  // Stage: strip_emojis (si el usuario eligió "sin emoji", limpiamos todo por las dudas)
  if (form.noEmoji) {
    result.slides = result.slides.map((s) => ({
      ...s,
      title: stripEmojiText(s.title) ?? "",
      body: stripEmojiText(s.body) ?? "",
      highlight: stripEmojiText(s.highlight),
      emoji: undefined,
    }));
    result.caption = stripEmojiText(result.caption) ?? "";
    result.improvedText = stripEmojiText(result.improvedText) ?? "";
    result.hashtags = result.hashtags.map((h) => stripEmojiText(h) ?? "").filter(Boolean);
  }

  return NextResponse.json(result);
}
