import { NextRequest, NextResponse } from "next/server";
import { generateJSON } from "@/lib/gemini";
import { buildPostPrompt } from "@/lib/prompts";
import type { PostForm, GeneratedPost } from "@/lib/types";

function apiError(stage: string, message: string, detail?: string, status = 500) {
  return NextResponse.json({ error: message, stage, detail }, { status });
}

export async function POST(req: NextRequest) {
  let form: PostForm;

  // Stage: parse_body
  try {
    form = await req.json();
  } catch {
    return apiError("parse_body", "No se pudo leer el formulario", undefined, 400);
  }

  // Stage: validate
  if (!form.text || form.text.trim().length < 10) {
    return apiError("validate", "El texto es muy corto (mínimo 10 caracteres)", undefined, 400);
  }
  if (!form.slideCount || form.slideCount.min < 1 || form.slideCount.max > 15 || form.slideCount.min > form.slideCount.max) {
    return apiError("validate", "Rango de slides inválido", `min=${form.slideCount?.min} max=${form.slideCount?.max}`, 400);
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

  return NextResponse.json(result);
}
