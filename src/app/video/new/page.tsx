"use client";

import { useState, useRef, useCallback, useEffect } from "react";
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

  // Thumbnail IA
  const [thumbnail, setThumbnail] = useState<{
    headline: string; subheadline: string; imagePrompt: string;
    colorScheme: string; keyMoment: string; style: string; imageUrl: string | null;
  } | null>(null);
  const [thumbnailLoading, setThumbnailLoading] = useState(false);
  const [thumbnailError, setThumbnailError] = useState<string | null>(null);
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
  }, [project.form]);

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

  // ─── Export MP4 ─────────────────────────────────────────────────────────
  const [exportLoading, setExportLoading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handleExport() {
    if (!project.videoFile || !project.transcription || !project.analysis) return;
    setExportLoading(true);
    setExportError(null);
    try {
      const fd = new FormData();
      fd.append("file", project.videoFile);
      fd.append("payload", JSON.stringify({
        transcription: project.transcription,
        analysis: project.analysis,
        form: project.form ?? defaultForm,
      }));
      const res = await fetch("/api/video/export", { method: "POST", body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setExportError(`Error ${res.status}: ${err.detail ?? err.error ?? "render falló"}`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `total-edit-${Date.now()}.mp4`;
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
        <a href="/" style={{ fontSize: 13, color: BRAND.colors.gray, textDecoration: "none", marginLeft: 16 }}>← Inicio</a>
      </header>

      {/* ── PANEL DE AYUDA INTERACTIVO ── */}
      <div className="max-w-6xl mx-auto px-8 pt-6">
        <details id="guia-uso" style={{ background: BRAND.colors.white, borderRadius: 12, padding: "16px 20px", boxShadow: "0 2px 8px rgba(0,0,0,0.04)", border: `1px solid ${BRAND.colors.lightGray}` }}>
          <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 700, color: BRAND.colors.navy, listStyle: "none", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 18 }}>📖</span>
            <span>Cómo usar el editor de video — paso a paso</span>
            <span style={{ marginLeft: "auto", fontSize: 12, color: BRAND.colors.gray, fontWeight: 400 }}>(clic para expandir)</span>
          </summary>

          <div style={{ marginTop: 16, fontSize: 13, color: BRAND.colors.dark, lineHeight: 1.6 }}>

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
                  <tr><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>“Error analizando con Gemini”</td><td style={{ padding: 6, borderBottom: `1px solid ${BRAND.colors.lightGray}` }}>Cuota de Gemini agotada o <code>GEMINI_API_KEY</code> mal seteada.</td></tr>
                  <tr><td style={{ padding: 6 }}>Export MP4 falla / timeout</td><td style={{ padding: 6 }}>Probá con un clip más corto (&lt; 30s). Render largo = mucho frame.</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </div>

      <div className="max-w-6xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-2 gap-8">

        {/* ── FORM ── */}
        <div style={{ background: BRAND.colors.white, borderRadius: 16, padding: 32, boxShadow: "0 2px 16px rgba(0,0,0,0.06)" }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 24 }}>
            🎬 Nuevo video
          </h2>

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
            <>
              <button
                onClick={handleExport}
                disabled={exportLoading}
                title="Renderiza el video con Remotion + ffmpeg. Puede tardar 1–5 minutos según la duración."
                style={{
                  width: "100%", padding: "16px 24px", borderRadius: 12, border: "none",
                  background: exportLoading ? BRAND.colors.gray : `linear-gradient(135deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`,
                  color: BRAND.colors.white, fontSize: 16, fontWeight: 700, cursor: exportLoading ? "not-allowed" : "pointer",
                }}>
                {exportLoading ? "⏳ Renderizando… (1–5 min)" : "🎬 Exportar MP4"}
              </button>
              {exportError && (
                <div style={{ marginTop: 10, padding: "10px 14px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 12 }}>
                  {exportError}
                </div>
              )}
              {exportLoading && (
                <div style={{ marginTop: 10, padding: "10px 14px", borderRadius: 10, background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1E3A8A", fontSize: 12 }}>
                  🎞️ Render en curso — Remotion está procesando los frames. No cierres esta pestaña.
                </div>
              )}
            </>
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
