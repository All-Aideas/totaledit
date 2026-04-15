import { NextRequest, NextResponse } from "next/server";
import { generateJSON } from "@/lib/gemini";
import { buildPostPrompt } from "@/lib/prompts";
import type { PostForm, GeneratedPost } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const form: PostForm = await req.json();

    if (!form.text || form.text.trim().length < 10) {
      return NextResponse.json({ error: "El texto es muy corto" }, { status: 400 });
    }

    const prompt = buildPostPrompt(form);
    const result = await generateJSON<GeneratedPost>(prompt);

    // Add manual hashtags if provided
    if (form.hashtagMode === "manual" && form.manualHashtags) {
      result.hashtags = form.manualHashtags
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((h) => (h.startsWith("#") ? h : `#${h}`));
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error generating post:", error);
    return NextResponse.json({ error: "Error al generar el contenido" }, { status: 500 });
  }
}
