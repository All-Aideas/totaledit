"use client";

import { useState, useRef, useCallback } from "react";
import { Player } from "@remotion/player";
import { VideoComposition } from "@/remotion/video/VideoComposition";
import { BRAND } from "@/lib/brand";
import type { VideoProject, VideoForm, EffectType, VideoStage } from "@/lib/video-types";

const defaultForm: VideoForm = {
  objective: "virality",
  tone: "conversational",
  format: "9:16",
  subtitleStyle: "word-by-word",
  effects: ["zoom", "bw", "highlight"],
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
  const [colabUrl, setColabUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const FPS = 30;
  const totalFrames = project.transcription
    ? Math.ceil(project.transcription.duration * FPS)
    : 300;

  // ─── Upload + transcribe ──────────────────────────────────────────────────
  const handleFile = useCallback(async (file: File) => {
    setStage("uploading");
    setError(undefined);

    const videoUrl = URL.createObjectURL(file);
    setProject((p) => ({ ...p, videoFile: file, videoUrl }));

    setStage("transcribing");

    const fd = new FormData();
    fd.append("file", file);
    if (colabUrl) fd.append("colabUrl", colabUrl);

    try {
      const res = await fetch("/api/video/transcribe", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) { setError(data.error); setStage("error"); return; }

      setProject((p) => ({ ...p, transcription: data }));
      setStage("analyzing");

      // Auto-analyze
      const res2 = await fetch("/api/video/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcription: data, form: project.form ?? defaultForm }),
      });
      const analysis = await res2.json();
      if (!res2.ok) { setError(analysis.error); setStage("error"); return; }

      setProject((p) => ({ ...p, analysis }));
      setStage("ready");
    } catch (e) {
      setError(String(e));
      setStage("error");
    }
  }, [colabUrl, project.form]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file?.type.startsWith("video/")) handleFile(file);
  }, [handleFile]);

  const form = project.form ?? defaultForm;
  const setForm = (f: Partial<VideoForm>) =>
    setProject((p) => ({ ...p, form: { ...form, ...f } }));

  const toggleEffect = (effect: EffectType) => {
    const current = form.effects ?? [];
    setForm({
      effects: current.includes(effect)
        ? current.filter((e) => e !== effect)
        : [...current, effect],
    });
  };

  const isReady = stage === "ready" && project.transcription && project.analysis && project.videoUrl;

  return (
    <div className="min-h-screen" style={{ background: BRAND.colors.lightGray, fontFamily: `${BRAND.fonts.body}, sans-serif` }}>

      {/* Header */}
      <header style={{ background: BRAND.colors.white, borderBottom: `3px solid ${BRAND.colors.primary}`, padding: "16px 32px", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 8, height: 32, background: `linear-gradient(180deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`, borderRadius: 4 }} />
        <span style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy }}>All Aideas</span>
        <span style={{ color: BRAND.colors.gray, margin: "0 8px" }}>·</span>
        <span style={{ fontSize: 16, color: BRAND.colors.dark }}>Editor de Video IA</span>
        <a href="/" style={{ marginLeft: "auto", fontSize: 13, color: BRAND.colors.gray, textDecoration: "none" }}>← Inicio</a>
      </header>

      <div className="max-w-6xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-2 gap-8">

        {/* ── FORM ── */}
        <div style={{ background: BRAND.colors.white, borderRadius: 16, padding: 32, boxShadow: "0 2px 16px rgba(0,0,0,0.06)" }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 24 }}>
            🎬 Nuevo video
          </h2>

          {/* Colab URL */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
              URL de Colab (ngrok)
            </label>
            <input
              value={colabUrl}
              onChange={(e) => setColabUrl(e.target.value)}
              placeholder="https://xxxx.ngrok-free.app"
              style={{ width: "100%", marginTop: 8, padding: "10px 14px", borderRadius: 10, border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 14, outline: "none" }}
              onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
              onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
            />
            <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 4 }}>
              Abrí el notebook de Colab → copiá la URL de ngrok
            </div>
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
                </>
              )}
              <input ref={fileRef} type="file" accept="video/*" style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
            </div>
          </div>

          {/* Objective */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Objetivo</label>
            <div className="flex flex-wrap gap-2 mt-2">
              {(["virality", "educational", "promotional"] as const).map((v) => (
                <button key={v} onClick={() => setForm({ objective: v })}
                  style={{ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                    border: `2px solid ${form.objective === v ? BRAND.colors.navy : BRAND.colors.lightGray}`,
                    background: form.objective === v ? BRAND.colors.navy : BRAND.colors.white,
                    color: form.objective === v ? BRAND.colors.white : BRAND.colors.dark }}>
                  {v === "virality" ? "🚀 Viralidad" : v === "educational" ? "📚 Educativo" : "💡 Promocional"}
                </button>
              ))}
            </div>
          </div>

          {/* Format */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Formato de export</label>
            <div className="flex flex-wrap gap-2 mt-2">
              {(["9:16", "16:9", "both"] as const).map((v) => (
                <button key={v} onClick={() => setForm({ format: v })}
                  style={{ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                    border: `2px solid ${form.format === v ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                    background: form.format === v ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                    color: form.format === v ? BRAND.colors.primaryDark : BRAND.colors.dark }}>
                  {v === "9:16" ? "📱 9:16 Vertical" : v === "16:9" ? "🖥️ 16:9 Horizontal" : "✨ Ambos"}
                </button>
              ))}
            </div>
          </div>

          {/* Subtitles */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Subtítulos</label>
            <div className="flex flex-wrap gap-2 mt-2">
              {([
                { v: "word-by-word", l: "✨ Palabra a palabra" },
                { v: "sentence",     l: "📝 Por oración" },
                { v: "none",         l: "🚫 Sin subtítulos" },
              ] as const).map(({ v, l }) => (
                <button key={v} onClick={() => setForm({ subtitleStyle: v })}
                  style={{ padding: "8px 16px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                    border: `2px solid ${form.subtitleStyle === v ? BRAND.colors.primary : BRAND.colors.lightGray}`,
                    background: form.subtitleStyle === v ? `${BRAND.colors.primary}20` : BRAND.colors.white,
                    color: form.subtitleStyle === v ? BRAND.colors.primaryDark : BRAND.colors.dark }}>
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Effects */}
          <div className="mb-6">
            <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Efectos visuales</label>
            <div className="flex flex-wrap gap-2 mt-2">
              {([
                { v: "zoom",       l: "🔍 Zoom dinámico" },
                { v: "bw",         l: "⬛ Blanco y negro" },
                { v: "highlight",  l: "🟠 Flash highlight" },
                { v: "splitscreen",l: "🔀 Split-screen" },
              ] as const).map(({ v, l }) => {
                const active = form.effects.includes(v);
                return (
                  <button key={v} onClick={() => toggleEffect(v)}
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
            <button
              onClick={() => alert("Export en construcción — ver Sprint 3 parte 2")}
              style={{
                width: "100%", padding: "16px 24px", borderRadius: 12, border: "none",
                background: `linear-gradient(135deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`,
                color: BRAND.colors.white, fontSize: 16, fontWeight: 700, cursor: "pointer",
              }}>
              🎬 Exportar video
            </button>
          )}
        </div>

        {/* ── PREVIEW ── */}
        <div>
          {isReady ? (
            <>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 12 }}>
                Preview — {project.analysis!.title}
              </h3>

              {/* Remotion Player */}
              <div style={{ borderRadius: 16, overflow: "hidden", boxShadow: "0 4px 24px rgba(0,0,0,0.15)", aspectRatio: form.format === "16:9" ? "16/9" : "9/16", maxHeight: 500 }}>
                <Player
                  component={VideoComposition}
                  inputProps={{
                    videoUrl: project.videoUrl!,
                    transcription: project.transcription!,
                    analysis: project.analysis!,
                    form,
                  }}
                  durationInFrames={totalFrames}
                  fps={FPS}
                  compositionWidth={form.format === "16:9" ? 1920 : 1080}
                  compositionHeight={form.format === "16:9" ? 1080 : 1920}
                  style={{ width: "100%" }}
                  controls
                />
              </div>

              {/* Transcription */}
              <div style={{ marginTop: 16, background: BRAND.colors.white, borderRadius: 12, padding: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>
                  Transcripción ({project.transcription!.words.length} palabras)
                </div>
                <p style={{ fontSize: 13, color: BRAND.colors.dark, lineHeight: 1.6, maxHeight: 120, overflowY: "auto" }}>
                  {project.transcription!.text}
                </p>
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
