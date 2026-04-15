"use client";

import { useState } from "react";
import { SlideRenderer } from "@/components/slides/SlideRenderer";
import { BRAND } from "@/lib/brand";
import type { PostForm, GeneratedPost } from "@/lib/types";

const defaultForm: PostForm = {
  platform: "both",
  text: "",
  objective: "virality",
  tone: "conversational",
  hashtagMode: "auto",
  manualHashtags: "",
};

export default function NewPostPage() {
  const [form, setForm] = useState<PostForm>(defaultForm);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GeneratedPost | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Error desconocido");
      }
      const data = await res.json();
      setResult(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al generar");
    } finally {
      setLoading(false);
    }
  }

  async function handleExport(type: "png" | "pdf") {
    const res = await fetch(`/api/export/${type}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slides: result?.slides }),
    });
    if (!res.ok) {
      alert("Error al exportar");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = type === "png" ? "slides.zip" : "slides.pdf";
    a.click();
  }

  return (
    <div className="min-h-screen" style={{ background: BRAND.colors.lightGray, fontFamily: `${BRAND.fonts.body}, sans-serif` }}>
      {/* Header */}
      <header style={{ background: BRAND.colors.white, borderBottom: `3px solid ${BRAND.colors.primary}`, padding: "16px 32px", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 8, height: 32, background: `linear-gradient(180deg, ${BRAND.colors.primaryDark} 0%, ${BRAND.colors.primary} 100%)`, borderRadius: 4 }} />
        <span style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy }}>All Aideas</span>
        <span style={{ color: BRAND.colors.gray, margin: "0 8px" }}>·</span>
        <span style={{ fontSize: 16, color: BRAND.colors.dark }}>Nueva publicación</span>
      </header>

      <div className="max-w-6xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* FORM */}
        <div style={{ background: BRAND.colors.white, borderRadius: 16, padding: 32, boxShadow: "0 2px 16px rgba(0,0,0,0.06)" }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 24 }}>
            ¿Qué querés publicar?
          </h2>

          {/* Platform */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Plataforma</label>
            <div className="flex gap-2 mt-2">
              {(["instagram", "linkedin", "both"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setForm({ ...form, platform: p })}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 8,
                    border: `2px solid ${form.platform === p ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                    background: form.platform === p ? BRAND.colors.primary : BRAND.colors.white,
                    color: form.platform === p ? BRAND.colors.white : BRAND.colors.dark,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  {p === "instagram" ? "📸 Instagram" : p === "linkedin" ? "💼 LinkedIn" : "✨ Ambos"}
                </button>
              ))}
            </div>
          </div>

          {/* Text */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Tu texto</label>
            <textarea
              value={form.text}
              onChange={(e) => setForm({ ...form, text: e.target.value })}
              placeholder="Escribí tu idea, borrador o texto completo. La IA lo mejora y lo estructura..."
              rows={6}
              style={{
                width: "100%",
                marginTop: 8,
                padding: 16,
                borderRadius: 12,
                border: `2px solid ${BRAND.colors.lightGray}`,
                fontSize: 15,
                fontFamily: `${BRAND.fonts.body}, sans-serif`,
                resize: "vertical",
                outline: "none",
                color: BRAND.colors.dark,
              }}
              onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
              onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
            />
            <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 4 }}>{form.text.length} caracteres</div>
          </div>

          {/* Objective */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Objetivo</label>
            <div className="grid grid-cols-2 gap-2 mt-2">
              {([
                { value: "virality", label: "🚀 Viralidad" },
                { value: "educational", label: "📚 Educativo" },
                { value: "promotional", label: "💡 Promocional" },
                { value: "inspirational", label: "✨ Inspiracional" },
              ] as const).map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => setForm({ ...form, objective: value })}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: `2px solid ${form.objective === value ? BRAND.colors.navy : BRAND.colors.lightGray}`,
                    background: form.objective === value ? BRAND.colors.navy : BRAND.colors.white,
                    color: form.objective === value ? BRAND.colors.white : BRAND.colors.dark,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontSize: 13,
                    textAlign: "left",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Tone */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Tono</label>
            <div className="flex gap-2 mt-2">
              {([
                { value: "formal", label: "Formal" },
                { value: "conversational", label: "Conversacional" },
                { value: "motivational", label: "Motivacional" },
              ] as const).map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => setForm({ ...form, tone: value })}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 8,
                    border: `2px solid ${form.tone === value ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                    background: form.tone === value ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                    color: form.tone === value ? BRAND.colors.primaryDark : BRAND.colors.dark,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Hashtags */}
          <div className="mb-8">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Hashtags</label>
            <div className="flex gap-2 mt-2">
              {(["auto", "manual"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setForm({ ...form, hashtagMode: m })}
                  style={{
                    padding: "8px 16px",
                    borderRadius: 8,
                    border: `2px solid ${form.hashtagMode === m ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                    background: form.hashtagMode === m ? BRAND.colors.primary : BRAND.colors.white,
                    color: form.hashtagMode === m ? BRAND.colors.white : BRAND.colors.dark,
                    fontWeight: 600,
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  {m === "auto" ? "🤖 Auto IA" : "✍️ Manual"}
                </button>
              ))}
            </div>
            {form.hashtagMode === "manual" && (
              <input
                value={form.manualHashtags}
                onChange={(e) => setForm({ ...form, manualHashtags: e.target.value })}
                placeholder="#ia #allaideas #inteligenciaartificial"
                style={{
                  width: "100%",
                  marginTop: 8,
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: `2px solid ${BRAND.colors.lightGray}`,
                  fontSize: 14,
                  fontFamily: `${BRAND.fonts.body}, sans-serif`,
                  outline: "none",
                }}
              />
            )}
          </div>

          {/* Generate button */}
          <button
            onClick={handleGenerate}
            disabled={loading || form.text.length < 10}
            style={{
              width: "100%",
              padding: "16px 24px",
              borderRadius: 12,
              border: "none",
              background: loading || form.text.length < 10
                ? BRAND.colors.lightGray
                : `linear-gradient(135deg, ${BRAND.colors.primaryDark} 0%, ${BRAND.colors.primary} 100%)`,
              color: loading || form.text.length < 10 ? BRAND.colors.gray : BRAND.colors.white,
              fontSize: 16,
              fontWeight: 700,
              cursor: loading || form.text.length < 10 ? "not-allowed" : "pointer",
              transition: "all 0.2s",
            }}
          >
            {loading ? "⏳ Generando slides..." : "✨ Generar slides con IA"}
          </button>

          {error && (
            <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: "#FFF0F0", color: "#CC0000", fontSize: 14 }}>
              ❌ {error}
            </div>
          )}
        </div>

        {/* PREVIEW */}
        <div>
          {result ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy }}>
                  Preview — {result.slides.length} slides
                </h2>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => handleExport("png")}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 8,
                      border: `2px solid ${BRAND.colors.primary}`,
                      background: BRAND.colors.white,
                      color: BRAND.colors.primary,
                      fontWeight: 600,
                      cursor: "pointer",
                      fontSize: 13,
                    }}
                  >
                    📸 PNG (IG)
                  </button>
                  <button
                    onClick={() => handleExport("pdf")}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 8,
                      border: "none",
                      background: BRAND.colors.navy,
                      color: BRAND.colors.white,
                      fontWeight: 600,
                      cursor: "pointer",
                      fontSize: 13,
                    }}
                  >
                    💼 PDF (LinkedIn)
                  </button>
                </div>
              </div>

              {/* Slides grid */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
                {result.slides.map((slide, i) => (
                  <SlideRenderer
                    key={i}
                    slide={slide}
                    index={i}
                    total={result.slides.length}
                  />
                ))}
              </div>

              {/* Caption */}
              <div style={{ marginTop: 16, background: BRAND.colors.white, borderRadius: 12, padding: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>Caption</div>
                <p style={{ fontSize: 14, color: BRAND.colors.dark, lineHeight: 1.6 }}>{result.caption}</p>
                <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {result.hashtags.map((h, i) => (
                    <span
                      key={i}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 20,
                        background: `${BRAND.colors.primary}15`,
                        color: BRAND.colors.primaryDark,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                      onClick={() => navigator.clipboard.writeText(h)}
                    >
                      {h}
                    </span>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div style={{
              height: 400,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              background: BRAND.colors.white,
              borderRadius: 16,
              boxShadow: "0 2px 16px rgba(0,0,0,0.06)",
              color: BRAND.colors.gray,
            }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>✨</div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>Los slides aparecen acá</div>
              <div style={{ fontSize: 14, marginTop: 4 }}>Completá el formulario y generá</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
