"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Player } from "@remotion/player";
import { SlideComposition } from "@/remotion/SlideComposition";
import { StageProgress } from "@/components/StageProgress";
import { BRAND } from "@/lib/brand";
import type {
  PostForm, GeneratedPost, SlideWithStatus,
  Stage, ApiError, ImageSource, BrandKit, SavedBrandKit,
} from "@/lib/types";
import { GENERATION_STAGES } from "@/lib/types";
import { THEME_LIST, DEFAULT_THEME } from "@/lib/themes";

const defaultForm: PostForm = {
  platform: "both",
  text: "",
  extraPrompt: "",
  objective: "virality",
  tone: "conversational",
  hashtagMode: "auto",
  manualHashtags: "",
  slideCount: { min: 5, max: 8 },
  themeId: DEFAULT_THEME,
};

function initStages(): Stage[] {
  return GENERATION_STAGES.map((s) => ({ ...s, status: "pending" as const }));
}

function setStage(stages: Stage[], id: string, status: Stage["status"], error?: string): Stage[] {
  return stages.map((s) => s.id === id ? { ...s, status, error } : s);
}

export default function NewPostPage() {
  const [form, setForm] = useState<PostForm>(defaultForm);
  const [loading, setLoading] = useState(false);
  const [stages, setStages] = useState<Stage[]>(initStages());
  const [showStages, setShowStages] = useState(false);
  const [apiFailedStage, setApiFailedStage] = useState<string | undefined>();
  const [apiDetail, setApiDetail] = useState<string | undefined>();
  const [slides, setSlides] = useState<SlideWithStatus[]>([]);
  const [meta, setMeta] = useState<Omit<GeneratedPost, "slides"> | null>(null);
  const [slidePrompts, setSlidePrompts] = useState<Record<number, string>>({});
  const [activeSlide, setActiveSlide] = useState(0);

  const needsRevisionCount = slides.filter((s) => s.status === "needs-revision").length;

  // ─── Export loading + error ───────────────────────────────────────────────
  const [exportLoading, setExportLoading] = useState<"png" | "pdf" | "pptx" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // ─── Design feedback state ────────────────────────────────────────────────
  const [designFeedback, setDesignFeedback] = useState<string[] | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // ─── Copy hints per slide ─────────────────────────────────────────────────
  const [copyHints, setCopyHints] = useState<Record<number, { suggestion: string; title: string; body: string }>>({});
  const [copyHintLoading, setCopyHintLoading] = useState<Record<number, boolean>>({});
  const [copyHintErrors, setCopyHintErrors] = useState<Record<number, string>>({});

  // ─── Trending analysis ────────────────────────────────────────────────────
  const [trending, setTrending] = useState<{
    score: number; verdict: string;
    suggestions: string[]; recommended_hook: string; recommended_angle: string;
  } | null>(null);
  const [trendingLoading, setTrendingLoading] = useState(false);
  const [trendingError, setTrendingError] = useState<string | null>(null);

  // ─── Visual caption ────────────────────────────────────────────────────────
  const [visualCaption, setVisualCaption] = useState<{ caption: string; hook: string } | null>(null);
  const [visualCaptionLoading, setVisualCaptionLoading] = useState(false);
  const [visualCaptionError, setVisualCaptionError] = useState<string | null>(null);

  // ─── Brand Kit ────────────────────────────────────────────────────────────
  const [brandKitEnabled, setBrandKitEnabled] = useState(false);
  const [brandKit, setBrandKit] = useState<BrandKit>({ name: "", primary: "#FF931E", secondary: "#2E3192" });
  const [savedKits, setSavedKits] = useState<SavedBrandKit[]>([]);
  const [kitsLoading, setKitsLoading] = useState(false);
  const [kitSaving, setKitSaving] = useState(false);

  // ─── Inline edit ──────────────────────────────────────────────────────────
  const [inlineEdit, setInlineEdit] = useState(false);
  const [inlineTitle, setInlineTitle] = useState("");
  const [inlineBody, setInlineBody] = useState("");

  // ─── Controles de visualizacion del slide ─────────────────────────────────
  const [fontScale, setFontScale] = useState(1.0);          // 0.6-1.4
  const [imagePercent, setImagePercent] = useState(55);     // 10-100 (opacidad imagen %)
  const [overlayOpacity, setOverlayOpacity] = useState(70); // 0-100 (opacidad overlay)
  const [overlayAngle, setOverlayAngle] = useState(0);      // 0-360 (angulo gradiente)
  const [overlayColor, setOverlayColor] = useState<string | null>(null); // null=tema, hex=custom
  const [imagePosX, setImagePosX] = useState(50);   // 0-100 (posicion horizontal imagen %)
  const [imagePosY, setImagePosY] = useState(50);   // 0-100 (posicion vertical imagen %)
  const [imageZoom, setImageZoom] = useState(1.0);  // 1.0-2.5 (zoom imagen)

  // Strip de emojis para los titulos de thumbnails — mantiene solo texto
  function stripEmoji(str: string): string {
    return str.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FEFF}]/gu, "").replace(/\s{2,}/g, " ").trim();
  }

  // ─── Editable hashtags ────────────────────────────────────────────────────
  const [editableHashtags, setEditableHashtags] = useState<string[]>([]);
  const [newHashtag, setNewHashtag] = useState("");
  const [hashtagRegenLoading, setHashtagRegenLoading] = useState(false);

  // ─── Cargar brand kits guardados ─────────────────────────────────────────
  useEffect(() => {
    setKitsLoading(true);
    fetch("/api/brandkits")
      .then((r) => r.json())
      .then((data: SavedBrandKit[]) => setSavedKits(data))
      .catch(() => {})
      .finally(() => setKitsLoading(false));
  }, []);

  // ─── Cargar template desde historial si viene ?template=<id> ─────────────
  const [templateBanner, setTemplateBanner] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const templateId = params.get("template");
    if (!templateId) return;
    fetch(`/api/history?id=${templateId}`)
      .then((r) => r.ok ? r.json() : null)
      .then((entry) => {
        if (!entry) return;
        setForm((f) => ({
          ...f,
          text: entry.fullText ?? "",
          extraPrompt: entry.extraPrompt ?? "",
          platform: entry.platform ?? f.platform,
          objective: entry.objective ?? f.objective,
          tone: entry.tone ?? f.tone,
          themeId: entry.themeId ?? f.themeId,
          slideCount: {
            min: entry.slideCountMin ?? f.slideCount.min,
            max: entry.slideCountMax ?? f.slideCount.max,
          },
        }));
        if (entry.brandKitName) {
          setBrandKitEnabled(true);
          // Al cargar savedKits, si alguno coincide lo aplica
          fetch("/api/brandkits")
            .then((r) => r.json())
            .then((kits: SavedBrandKit[]) => {
              const kit = kits.find((k) => k.name === entry.brandKitName);
              if (kit) setBrandKit({ name: kit.name, primary: kit.primary, secondary: kit.secondary, logoUrl: kit.logoUrl });
            }).catch(() => {});
        }
        setTemplateBanner(`Plantilla cargada desde historial (${entry.brandKitName ?? "sin brand kit"})`);
        // Limpiar el query param de la URL sin recargar
        window.history.replaceState({}, "", "/post/new");
      })
      .catch(() => {});
  }, []);

  // ─── Session persistence — restaura al montar ─────────────────────────────
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("te_session");
      if (!saved) return;
      const { form: f, slides: s, meta: m, slidePrompts: sp, activeSlide: as, fontScale: fs, imagePercent: ip, overlayOpacity: oo, overlayAngle: oa, overlayColor: oc, imagePosX: ix, imagePosY: iy, imageZoom: iz } = JSON.parse(saved);
      if (f) setForm(f);
      if (s?.length) { setSlides(s); setShowStages(false); }
      if (m) setMeta(m);
      if (sp) setSlidePrompts(sp);
      if (typeof as === "number") setActiveSlide(as);
      if (typeof fs === "number") setFontScale(fs);
      if (typeof ip === "number") setImagePercent(ip);
      if (typeof oo === "number") setOverlayOpacity(oo);
      if (typeof oa === "number") setOverlayAngle(oa);
      if (typeof oc === "string" || oc === null) setOverlayColor(oc);
      if (typeof ix === "number") setImagePosX(ix);
      if (typeof iy === "number") setImagePosY(iy);
      if (typeof iz === "number") setImageZoom(iz);
    } catch { /* sessionStorage no disponible o datos corruptos */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Guarda en sessionStorage cada vez que cambia algo importante
  useEffect(() => {
    try {
      sessionStorage.setItem("te_session", JSON.stringify({ form, slides, meta, slidePrompts, activeSlide, fontScale, imagePercent, overlayOpacity, overlayAngle, overlayColor, imagePosX, imagePosY, imageZoom }));
    } catch { /* quota exceeded o modo privado */ }
  }, [form, slides, meta, slidePrompts, activeSlide, fontScale, imagePercent, overlayOpacity, overlayAngle, overlayColor, imagePosX, imagePosY, imageZoom]);

  // Sincroniza hashtags editables cuando llega nueva generación
  useEffect(() => {
    if (meta?.hashtags?.length) setEditableHashtags(meta.hashtags);
  }, [meta?.hashtags]);

  // Abre inline edit con el contenido actual del slide activo
  useEffect(() => {
    if (inlineEdit && slides[activeSlide]) {
      setInlineTitle(slides[activeSlide].title);
      setInlineBody(slides[activeSlide].body);
    }
  }, [inlineEdit, activeSlide]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Stage helpers ────────────────────────────────────────────────────────
  function updateStage(id: string, status: Stage["status"], error?: string) {
    setStages((prev) => setStage(prev, id, status, error));
  }

  // ─── Fetch image for a slide (Unsplash) ───────────────────────────────────
  async function fetchUnsplashImage(index: number, query: string) {
    setSlides((prev) => prev.map((s, i) => i === index ? { ...s, imageLoading: true } : s));
    try {
      const res = await fetch(`/api/image/unsplash?query=${encodeURIComponent(query)}`);
      if (!res.ok) return;
      const data = await res.json();
      setSlides((prev) => prev.map((s, i) => {
        if (i !== index) return s;
        const history = s.imageUrl ? [...(s.imageHistory ?? []), s.imageUrl].slice(-5) : (s.imageHistory ?? []);
        return { ...s, imageUrl: data.url, imageLoading: false, imageHistory: history };
      }));
    } catch {
      setSlides((prev) => prev.map((s, i) => i === index ? { ...s, imageLoading: false } : s));
    }
  }

  // ─── Generate image with AI (Imagen) ─────────────────────────────────────
  async function fetchAiImage(index: number, prompt: string) {
    setSlides((prev) => prev.map((s, i) => i === index ? { ...s, imageLoading: true, imageSource: "ai" } : s));
    try {
      const res = await fetch("/api/image/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (!res.ok) return;
      const data = await res.json();
      setSlides((prev) => prev.map((s, i) => {
        if (i !== index) return s;
        const history = s.imageUrl ? [...(s.imageHistory ?? []), s.imageUrl].slice(-5) : (s.imageHistory ?? []);
        return { ...s, imageUrl: data.url, imageLoading: false, imageHistory: history };
      }));
    } catch {
      setSlides((prev) => prev.map((s, i) => i === index ? { ...s, imageLoading: false } : s));
    }
  }

  // ─── Undo: revertir a la imagen anterior ──────────────────────────────────
  function undoImage(index: number) {
    setSlides((prev) => prev.map((s, i) => {
      if (i !== index) return s;
      const hist = s.imageHistory ?? [];
      if (!hist.length) return s;
      const prevUrl = hist[hist.length - 1];
      return { ...s, imageUrl: prevUrl, imageHistory: hist.slice(0, -1) };
    }));
  }

  // ─── Auto-fetch images after generation ──────────────────────────────────
  async function fetchAllImages(newSlides: SlideWithStatus[]) {
    newSlides.forEach((slide, i) => {
      if (slide.imageQuery) fetchUnsplashImage(i, slide.imageQuery);
    });
  }

  // ─── Generate all slides ──────────────────────────────────────────────────
  async function handleGenerate(keepApproved = false) {
    setLoading(true);
    setShowStages(true);
    setApiFailedStage(undefined);
    setApiDetail(undefined);
    const freshStages = initStages();
    setStages(freshStages);

    // Stage 1: validate
    updateStage("validate", "running");
    if (form.text.trim().length < 10) {
      updateStage("validate", "error", "El texto es muy corto");
      setLoading(false);
      return;
    }
    if (form.slideCount.min > form.slideCount.max) {
      updateStage("validate", "error", "El mínimo no puede ser mayor que el máximo");
      setLoading(false);
      return;
    }
    updateStage("validate", "done");

    // Stage 2: API call
    updateStage("api", "running");
    let data: GeneratedPost & ApiError;
    try {
      const res = await fetch("/api/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      data = await res.json();

      if (!res.ok) {
        updateStage("api", "error", data.error);
        setApiFailedStage(data.stage);
        setApiDetail(data.detail);
        setLoading(false);
        return;
      }
    } catch (e) {
      updateStage("api", "error", "Error de red — verificá tu conexión");
      setLoading(false);
      return;
    }
    updateStage("api", "done");

    // Stage 3: parse
    updateStage("parse", "running");
    if (!data.slides || !Array.isArray(data.slides)) {
      updateStage("parse", "error", "Respuesta inesperada de la IA");
      setLoading(false);
      return;
    }
    updateStage("parse", "done");

    // Stage 4: render
    updateStage("render", "running");
    const approvedSlides = keepApproved
      ? slides.filter((s) => s.status === "approved")
      : [];

    const newSlides: SlideWithStatus[] = data.slides.map((slide, i) => {
      const existing = approvedSlides[i];
      return existing ?? { ...slide, status: "pending", imageSource: "unsplash" };
    });

    setSlides(newSlides);
    setActiveSlide(0);
    setMeta({ improvedText: data.improvedText, hashtags: data.hashtags, caption: data.caption });
    updateStage("render", "done");
    setLoading(false);
    fetchAllImages(newSlides);

    // Guardar en historial (fire-and-forget)
    fetch("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: form.platform,
        objective: form.objective,
        tone: form.tone,
        themeId: form.themeId,
        textSnippet: form.text.slice(0, 120) + (form.text.length > 120 ? "…" : ""),
        slidesCount: newSlides.length,
        caption: data.caption,
        hashtags: data.hashtags,
        fullText: form.text,
        extraPrompt: form.extraPrompt,
        slideCountMin: form.slideCount.min,
        slideCountMax: form.slideCount.max,
        brandKitName: brandKitEnabled ? brandKit.name : undefined,
      }),
    }).catch(() => { /* historial no crítico */ });
  }

  // ─── Regenerate only marked slides ────────────────────────────────────────
  async function handleRegenerate() {
    if (needsRevisionCount === 0) return;
    setLoading(true);
    setShowStages(true);
    setApiFailedStage(undefined);
    setApiDetail(undefined);
    setStages(initStages());

    updateStage("validate", "running");
    updateStage("validate", "done");
    updateStage("api", "running");

    // Build a targeted prompt that only regenerates marked slides
    const markedIndexes = slides
      .map((s, i) => (s.status === "needs-revision" ? i : -1))
      .filter((i) => i !== -1);

    const partialForm = {
      ...form,
      slideCount: { min: markedIndexes.length, max: markedIndexes.length },
      text: `${form.text}\n\n[CONTEXTO: Estas son las slides que necesitan revisión: ${markedIndexes.map((i) => `slide ${i + 1}`).join(", ")}. Regenerá SOLO ${markedIndexes.length} slide(s) con mejor contenido.]`,
    };

    let data: GeneratedPost & ApiError;
    try {
      const res = await fetch("/api/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(partialForm),
      });
      data = await res.json();
      if (!res.ok) {
        updateStage("api", "error", data.error);
        setApiFailedStage(data.stage);
        setApiDetail(data.detail);
        setLoading(false);
        return;
      }
    } catch (e) {
      updateStage("api", "error", "Error de red");
      setLoading(false);
      return;
    }
    updateStage("api", "done");
    updateStage("parse", "running");
    updateStage("parse", "done");
    updateStage("render", "running");

    // Replace only marked slides with new ones
    const updated = [...slides];
    markedIndexes.forEach((slideIdx, newIdx) => {
      if (data.slides[newIdx]) {
        updated[slideIdx] = { ...data.slides[newIdx], status: "pending", imageSource: "unsplash" };
      }
    });
    setSlides(updated);
    updateStage("render", "done");
    setLoading(false);
    markedIndexes.forEach((slideIdx, newIdx) => {
      const q = data.slides[newIdx]?.imageQuery;
      if (q) fetchUnsplashImage(slideIdx, q);
    });
  }

  // ─── Regenerate single slide ──────────────────────────────────────────────
  async function handleRegenerateOne(index: number) {
    setLoading(true);
    setShowStages(true);
    setApiFailedStage(undefined);
    setApiDetail(undefined);
    setStages(initStages());

    updateStage("validate", "running");
    updateStage("validate", "done");
    updateStage("api", "running");

    const slidePrompt = slidePrompts[index] ?? "";
    const current = slides[index];
    const partialForm = {
      ...form,
      slideCount: { min: 1, max: 1 },
      extraPrompt: slidePrompt
        ? `Slide ${index + 1} de ${slides.length} — tipo actual: ${current.type}. Instrucción específica: ${slidePrompt}`
        : `Regenerá el slide ${index + 1} de ${slides.length} (tipo: ${current.type}) con mejor contenido.`,
    };

    let data: GeneratedPost & ApiError;
    try {
      const res = await fetch("/api/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(partialForm),
      });
      data = await res.json();
      if (!res.ok) {
        updateStage("api", "error", data.error);
        setApiFailedStage(data.stage);
        setApiDetail(data.detail);
        setLoading(false);
        return;
      }
    } catch {
      updateStage("api", "error", "Error de red");
      setLoading(false);
      return;
    }

    updateStage("api", "done");
    updateStage("parse", "running");
    updateStage("parse", "done");
    updateStage("render", "running");

    if (data.slides?.[0]) {
      const newSlide = { ...data.slides[0], status: "pending" as const, imageSource: "unsplash" as ImageSource };
      const updated = [...slides];
      updated[index] = newSlide;
      setSlides(updated);
      setSlidePrompts((prev) => { const next = { ...prev }; delete next[index]; return next; });
      if (newSlide.imageQuery) fetchUnsplashImage(index, newSlide.imageQuery);
    }

    updateStage("render", "done");
    setLoading(false);
  }

  // ─── Per-slide status toggle ──────────────────────────────────────────────
  function toggleSlideStatus(index: number, status: SlideWithStatus["status"]) {
    setSlides((prev) =>
      prev.map((s, i) =>
        i === index ? { ...s, status: s.status === status ? "pending" : status } : s
      )
    );
  }

  async function handleExport(type: "png" | "pdf" | "pptx") {
    setExportLoading(type);
    setExportError(null);
    try {
      const res = await fetch(`/api/export/${type}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slides, themeId: form.themeId, brandKit: brandKitEnabled ? brandKit : undefined }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: `Error ${res.status}` }));
        setExportError(`Error al exportar ${type.toUpperCase()}: ${err.error ?? err.detail ?? res.status}`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = type === "png" ? "slides.zip" : type === "pdf" ? "slides.pdf" : "slides.pptx";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setExportError(`Error de red al exportar: ${String(e)}`);
    } finally {
      setExportLoading(null);
    }
  }

  // ─── Design feedback ──────────────────────────────────────────────────────
  async function handleDesignFeedback() {
    setFeedbackLoading(true);
    setDesignFeedback(null);
    setFeedbackError(null);
    try {
      const res = await fetch("/api/slide-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "design",
          slides: slides.map((s) => ({ type: s.type, title: s.title, body: s.body })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setFeedbackError(`Error ${res.status}: ${err.error ?? "no se pudo revisar el diseño"}`);
        return;
      }
      const data = await res.json();
      setDesignFeedback(data.feedback ?? ["Sin sugerencias"]);
    } catch (e) {
      setFeedbackError(`Error de red: ${String(e)}`);
    } finally {
      setFeedbackLoading(false);
    }
  }

  // ─── Copy review per slide ────────────────────────────────────────────────
  async function handleCopyReview(index: number) {
    setCopyHintLoading((prev) => ({ ...prev, [index]: true }));
    setCopyHintErrors((prev) => { const n = { ...prev }; delete n[index]; return n; });
    try {
      const slide = slides[index];
      const res = await fetch("/api/slide-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "copy", slide: { type: slide.type, title: slide.title, body: slide.body } }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setCopyHintErrors((prev) => ({ ...prev, [index]: `Error ${res.status}: ${err.error ?? "no se pudo revisar el copy"}` }));
        return;
      }
      const data = await res.json();
      setCopyHints((prev) => ({ ...prev, [index]: data }));
    } catch (e) {
      setCopyHintErrors((prev) => ({ ...prev, [index]: `Error de red: ${String(e)}` }));
    } finally {
      setCopyHintLoading((prev) => ({ ...prev, [index]: false }));
    }
  }

  // ─── Trending analysis ────────────────────────────────────────────────────
  async function handleTrendingAnalysis() {
    if (form.text.trim().length < 10) return;
    setTrendingLoading(true);
    setTrendingError(null);
    setTrending(null);
    try {
      const res = await fetch("/api/trending-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: form.text, platform: form.platform, objective: form.objective, tone: form.tone }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setTrendingError(`Error ${res.status}: ${err.error ?? "no se pudo analizar"}`);
        return;
      }
      const data = await res.json();
      setTrending(data);
    } catch (e) {
      setTrendingError(`Error de red: ${String(e)}`);
    } finally {
      setTrendingLoading(false);
    }
  }

  // ─── Visual caption ────────────────────────────────────────────────────────
  async function handleVisualCaption() {
    setVisualCaptionLoading(true);
    setVisualCaptionError(null);
    setVisualCaption(null);
    try {
      const res = await fetch("/api/visual-caption", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slides: slides.map((s) => ({ title: s.title, body: s.body, type: s.type, imageUrl: s.imageUrl })),
          platform: form.platform,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setVisualCaptionError(`Error ${res.status}: ${err.error ?? "no se pudo generar el caption"}`);
        return;
      }
      const data = await res.json();
      setVisualCaption(data);
    } catch (e) {
      setVisualCaptionError(`Error de red: ${String(e)}`);
    } finally {
      setVisualCaptionLoading(false);
    }
  }

  // ─── Inline edit apply ────────────────────────────────────────────────────
  function applyInlineEdit() {
    if (!inlineTitle.trim()) return;
    setSlides((prev) => prev.map((s, i) =>
      i === activeSlide ? { ...s, title: inlineTitle.trim(), body: inlineBody.trim() } : s
    ));
    setInlineEdit(false);
  }

  // ─── Hashtag regenerate ───────────────────────────────────────────────────
  async function handleHashtagRegen() {
    if (!form.text || hashtagRegenLoading) return;
    setHashtagRegenLoading(true);
    try {
      const res = await fetch("/api/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, slideCount: { min: 1, max: 1 }, extraPrompt: "Devolvé SOLO hashtags, ignorá los slides. Genera entre 8 y 12 hashtags muy relevantes." }),
      });
      const data = await res.json();
      if (res.ok && data.hashtags?.length) setEditableHashtags(data.hashtags);
    } catch { /* silent */ } finally {
      setHashtagRegenLoading(false);
    }
  }

  function applyCopyHint(index: number) {
    const hint = copyHints[index];
    if (!hint) return;
    setSlides((prev) => prev.map((s, i) =>
      i === index ? { ...s, title: hint.title || s.title, body: hint.body || s.body } : s
    ));
    setCopyHints((prev) => { const next = { ...prev }; delete next[index]; return next; });
  }

  // ─── Brand kit — guardar / eliminar ─────────────────────────────────────
  async function handleSaveKit() {
    if (!brandKit.name || kitSaving) return;
    setKitSaving(true);
    try {
      const res = await fetch("/api/brandkits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(brandKit),
      });
      if (res.ok) {
        const created: SavedBrandKit = await res.json();
        setSavedKits((prev) => [...prev, created]);
      }
    } catch { /* silencioso */ }
    setKitSaving(false);
  }

  async function handleDeleteKit(id: string) {
    await fetch(`/api/brandkits?id=${id}`, { method: "DELETE" });
    setSavedKits((prev) => prev.filter((k) => k.id !== id));
  }

  const canGenerate = !loading && form.text.length >= 10;

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen" style={{ background: BRAND.colors.lightGray, fontFamily: `${BRAND.fonts.body}, sans-serif` }}>

      {/* Header */}
      <header style={{ background: BRAND.colors.white, borderBottom: `3px solid ${BRAND.colors.primary}`, padding: "16px 32px", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 8, height: 32, background: `linear-gradient(180deg, ${BRAND.colors.primaryDark} 0%, ${BRAND.colors.primary} 100%)`, borderRadius: 4 }} />
        <span style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy }}>All Aideas</span>
        <span style={{ color: BRAND.colors.gray, margin: "0 8px" }}>·</span>
        <span style={{ fontSize: 16, color: BRAND.colors.dark }}>Nueva publicación</span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>
          {slides.length > 0 && (
            <button
              onClick={() => {
                if (!confirm("¿Borrar todo y empezar de nuevo?")) return;
                sessionStorage.removeItem("te_session");
                setForm(defaultForm);
                setSlides([]);
                setMeta(null);
                setSlidePrompts({});
                setActiveSlide(0);
                setShowStages(false);
                setTrending(null);
                setDesignFeedback(null);
                setVisualCaption(null);
              }}
              title="Borra todos los slides y el formulario para empezar desde cero"
              style={{ fontSize: 12, color: BRAND.colors.gray, background: "none", border: `1px solid ${BRAND.colors.lightGray}`, borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>
              🗑 Limpiar
            </button>
          )}
          <a href="/video/new#guia-uso" title="Cómo usar Total Edit (paso a paso)" style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.white, background: BRAND.colors.primary, textDecoration: "none", padding: "6px 12px", borderRadius: 6, boxShadow: "0 2px 6px rgba(255,147,30,0.3)" }}>📖 Guía</a>
          <a href="/history" title="Ver el historial de todas las generaciones anteriores" style={{ fontSize: 13, color: BRAND.colors.gray, textDecoration: "none" }}>📋 Historial</a>
          <Link href="/" style={{ fontSize: 13, color: BRAND.colors.gray, textDecoration: "none" }}>← Inicio</Link>
        </div>
      </header>

      {templateBanner && (
        <div style={{
          background: `linear-gradient(90deg, ${BRAND.colors.primary}15, ${BRAND.colors.navy}10)`,
          borderBottom: `1px solid ${BRAND.colors.primary}40`,
          padding: "10px 32px",
          display: "flex", alignItems: "center", gap: 10,
        }}>
          <span style={{ fontSize: 18 }}>📋</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.primaryDark }}>{templateBanner}</span>
          <button
            onClick={() => setTemplateBanner(null)}
            style={{ marginLeft: "auto", background: "none", border: "none", color: BRAND.colors.gray, cursor: "pointer", fontSize: 14 }}
            title="Descartar aviso">
            ✕
          </button>
        </div>
      )}

      <div className="max-w-6xl mx-auto p-8 grid grid-cols-1 lg:grid-cols-2 gap-8">

        {/* ── FORM ── */}
        <div style={{ background: BRAND.colors.white, borderRadius: 16, padding: 32, boxShadow: "0 2px 16px rgba(0,0,0,0.06)" }}>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 24 }}>
            ¿Qué querés publicar?
          </h2>

          {/* Platform */}
          <Field label="Plataforma">
            <ToggleGroup
              options={[
                { value: "instagram", label: "📸 Instagram" },
                { value: "linkedin",  label: "💼 LinkedIn"  },
                { value: "both",      label: "✨ Ambos"      },
              ]}
              value={form.platform}
              onChange={(v) => setForm({ ...form, platform: v as PostForm["platform"] })}
              color={BRAND.colors.primary}
            />
          </Field>

          {/* Text */}
          <Field label="Tu texto">
            <textarea
              value={form.text}
              onChange={(e) => setForm({ ...form, text: e.target.value })}
              placeholder="Escribí tu idea, borrador o texto completo. La IA lo mejora y lo estructura..."
              rows={6}
              style={{
                width: "100%", marginTop: 8, padding: 16, borderRadius: 12,
                border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 15,
                fontFamily: `${BRAND.fonts.body}, sans-serif`, resize: "vertical",
                outline: "none", color: BRAND.colors.dark,
              }}
              onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
              onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
            />
            <div style={{ fontSize: 12, color: form.text.length < 10 ? "#EF4444" : BRAND.colors.gray, marginTop: 4 }}>
              {form.text.length} caracteres{form.text.length < 10 ? " — mínimo 10" : ""}
            </div>
          </Field>

          {/* Trending analysis trigger */}
          {form.text.length >= 10 && (
            <div style={{ marginBottom: 24 }}>
              <button
                onClick={handleTrendingAnalysis}
                disabled={trendingLoading || loading}
                title="Gemini analiza tu texto y sugiere ajustes de ángulo, hook y formato para maximizar el engagement en la plataforma elegida."
                style={{
                  width: "100%", padding: "10px 16px", borderRadius: 10,
                  border: `2px dashed ${BRAND.colors.primary}`,
                  background: trendingLoading ? BRAND.colors.lightGray : `${BRAND.colors.primary}08`,
                  color: trendingLoading ? BRAND.colors.gray : BRAND.colors.primaryDark,
                  fontWeight: 600, fontSize: 13, cursor: trendingLoading ? "not-allowed" : "pointer",
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                }}>
                {trendingLoading ? "⏳ Analizando tendencias..." : "📈 Analizar tendencias antes de generar"}
              </button>

              {/* Error flag */}
              {trendingError && (
                <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 8, background: "#FEF2F2", border: "1px solid #FECACA", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: "#DC2626" }}>❌ {trendingError}</span>
                  <button onClick={() => setTrendingError(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#DC2626", fontSize: 14 }}>×</button>
                </div>
              )}

              {/* Results panel */}
              {trending && (
                <div style={{ marginTop: 10, padding: "14px 16px", borderRadius: 12, background: BRAND.colors.white, border: `1px solid ${BRAND.colors.primary}30`, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                  {/* Score + verdict */}
                  <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                    <div style={{
                      width: 52, height: 52, borderRadius: "50%", flexShrink: 0,
                      background: trending.score >= 70 ? "#22C55E" : trending.score >= 45 ? BRAND.colors.primary : "#EF4444",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 16, fontWeight: 900, color: BRAND.colors.white,
                    }}>
                      {trending.score}
                    </div>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Potencial de engagement</div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.dark }}>{trending.verdict}</div>
                    </div>
                    <button onClick={() => setTrending(null)} style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", fontSize: 16, color: BRAND.colors.gray }}>×</button>
                  </div>

                  {/* Suggestions */}
                  <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Sugerencias</div>
                  <ul style={{ margin: 0, paddingLeft: 16, marginBottom: 10 }}>
                    {trending.suggestions.map((s, i) => (
                      <li key={i} style={{ fontSize: 12, color: BRAND.colors.dark, marginBottom: 4, lineHeight: 1.5 }}>{s}</li>
                    ))}
                  </ul>

                  {/* Hook recomendado */}
                  {trending.recommended_hook && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>Hook recomendado</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ flex: 1, fontSize: 13, fontWeight: 600, color: BRAND.colors.primaryDark, background: `${BRAND.colors.primary}10`, padding: "6px 10px", borderRadius: 8 }}>
                          &ldquo;{trending.recommended_hook}&rdquo;
                        </div>
                        <button
                          onClick={() => setForm((prev) => ({ ...prev, extraPrompt: `Hook de apertura: "${trending!.recommended_hook}". ${prev.extraPrompt ?? ""}`.trim() }))}
                          title="Agrega el hook sugerido a las instrucciones adicionales"
                          style={{ padding: "6px 10px", borderRadius: 8, fontSize: 11, fontWeight: 700, border: "none", background: BRAND.colors.primary, color: BRAND.colors.white, cursor: "pointer", whiteSpace: "nowrap" }}>
                          + Usar hook
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Ángulo alternativo */}
                  {trending.recommended_angle && (
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>Ángulo alternativo</div>
                      <p style={{ fontSize: 12, color: BRAND.colors.dark, lineHeight: 1.5, margin: 0 }}>{trending.recommended_angle}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Extra prompt */}
          <Field label="Instrucciones adicionales (opcional)">
            <input
              value={form.extraPrompt ?? ""}
              onChange={(e) => setForm({ ...form, extraPrompt: e.target.value })}
              placeholder="Ej: más humor, enfocá en pymes, agregá datos de Argentina..."
              style={{
                width: "100%", marginTop: 8, padding: "10px 14px", borderRadius: 10,
                border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 14,
                fontFamily: `${BRAND.fonts.body}, sans-serif`, outline: "none", color: BRAND.colors.dark,
              }}
              onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
              onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
            />
          </Field>

          {/* Slide count */}
          <Field label="Cantidad de slides">
            <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 8 }}>
              <SlideCountInput
                label="Mínimo"
                value={form.slideCount.min}
                min={3} max={form.slideCount.max}
                onChange={(v) => setForm({ ...form, slideCount: { ...form.slideCount, min: v } })}
              />
              <span style={{ color: BRAND.colors.gray, fontSize: 18 }}>→</span>
              <SlideCountInput
                label="Máximo"
                value={form.slideCount.max}
                min={form.slideCount.min} max={15}
                onChange={(v) => setForm({ ...form, slideCount: { ...form.slideCount, max: v } })}
              />
              <div style={{ fontSize: 13, color: BRAND.colors.gray, marginLeft: 8 }}>
                slides
              </div>
            </div>
            <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 6 }}>
              La IA generará entre {form.slideCount.min} y {form.slideCount.max} slides según el contenido
            </div>
          </Field>

          {/* Objective */}
          <Field label="Objetivo">
            <div className="grid grid-cols-2 gap-2 mt-2">
              {([
                { value: "virality",       label: "🚀 Viralidad",    tip: "Slides diseñados para generar más shares y alcance orgánico" },
                { value: "educational",    label: "📚 Educativo",    tip: "Contenido que enseña algo concreto y accionable" },
                { value: "promotional",    label: "💡 Promocional",  tip: "Presenta un servicio, producto o propuesta de valor" },
                { value: "inspirational",  label: "✨ Inspiracional", tip: "Genera emoción, motivación o identificación en el lector" },
              ] as const).map(({ value, label, tip }) => (
                <button key={value} onClick={() => setForm({ ...form, objective: value })} title={tip}
                  style={{
                    padding: "10px 14px", borderRadius: 10, textAlign: "left", cursor: "pointer",
                    border: `2px solid ${form.objective === value ? BRAND.colors.navy : BRAND.colors.lightGray}`,
                    background: form.objective === value ? BRAND.colors.navy : BRAND.colors.white,
                    color: form.objective === value ? BRAND.colors.white : BRAND.colors.dark,
                    fontWeight: 600, fontSize: 13,
                  }}>
                  {label}
                </button>
              ))}
            </div>
          </Field>

          {/* Tone */}
          <Field label="Tono">
            <ToggleGroup
              options={[
                { value: "formal",          label: "Formal"          },
                { value: "conversational",  label: "Conversacional"  },
                { value: "motivational",    label: "Motivacional"    },
              ]}
              value={form.tone}
              onChange={(v) => setForm({ ...form, tone: v as PostForm["tone"] })}
              color={`${BRAND.colors.primary}30`}
              activeTextColor={BRAND.colors.primaryDark}
              activeBackground={`${BRAND.colors.primary}20`}
              activeBorder={BRAND.colors.primary}
            />
          </Field>

          {/* Hashtags */}
          <Field label="Hashtags">
            <ToggleGroup
              options={[
                { value: "auto",   label: "🤖 Auto IA" },
                { value: "manual", label: "✍️ Manual"  },
              ]}
              value={form.hashtagMode}
              onChange={(v) => setForm({ ...form, hashtagMode: v as PostForm["hashtagMode"] })}
              color={BRAND.colors.primary}
            />
            {form.hashtagMode === "manual" && (
              <input
                value={form.manualHashtags}
                onChange={(e) => setForm({ ...form, manualHashtags: e.target.value })}
                placeholder="#ia #allaideas #inteligenciaartificial"
                style={{
                  width: "100%", marginTop: 8, padding: "10px 14px", borderRadius: 10,
                  border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 14,
                  fontFamily: `${BRAND.fonts.body}, sans-serif`, outline: "none",
                }}
              />
            )}
          </Field>

          {/* Sin emoji */}
          <Field label="Estilo de copy">
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", userSelect: "none", marginTop: 8 }}>
              <div
                onClick={() => setForm((prev) => ({ ...prev, noEmoji: !prev.noEmoji }))}
                style={{
                  width: 40, height: 22, borderRadius: 11, position: "relative", transition: "background 0.2s",
                  background: form.noEmoji ? BRAND.colors.primary : BRAND.colors.lightGray,
                }}>
                <div style={{
                  position: "absolute", top: 2, left: form.noEmoji ? 20 : 2,
                  width: 18, height: 18, borderRadius: "50%", background: BRAND.colors.white,
                  transition: "left 0.2s",
                }} />
              </div>
              <span
                onClick={() => setForm((prev) => ({ ...prev, noEmoji: !prev.noEmoji }))}
                style={{ fontSize: 13, color: BRAND.colors.dark }}
              >
                Generar sin emoji <span style={{ color: BRAND.colors.gray, fontSize: 11 }}>(slides y caption en texto plano)</span>
              </span>
            </label>
          </Field>

          {/* Theme selector */}
          <Field label="Tema visual">
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              {THEME_LIST.map((theme) => {
                const isActive = form.themeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    onClick={() => setForm({ ...form, themeId: theme.id })}
                    title={theme.description}
                    style={{
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
                      padding: "10px 14px", borderRadius: 12, cursor: "pointer",
                      border: `2px solid ${isActive ? BRAND.colors.navy : BRAND.colors.lightGray}`,
                      background: isActive ? `${BRAND.colors.navy}10` : BRAND.colors.white,
                      minWidth: 80,
                    }}>
                    {/* Mini preview */}
                    <div style={{
                      width: 48, height: 48, borderRadius: 8,
                      background: theme.previewGradient,
                      border: `2px solid ${isActive ? BRAND.colors.navy : "transparent"}`,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 18,
                    }}>
                      {theme.emoji}
                    </div>
                    <span style={{ fontSize: 11, fontWeight: isActive ? 700 : 500, color: isActive ? BRAND.colors.navy : BRAND.colors.dark }}>
                      {theme.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>

          {/* Brand Kit */}
          <Field label="Brand Kit (opcional)">
            <div style={{ marginTop: 8 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", userSelect: "none" }}>
                <div
                  onClick={() => setBrandKitEnabled((v) => !v)}
                  style={{
                    width: 40, height: 22, borderRadius: 11, position: "relative", transition: "background 0.2s",
                    background: brandKitEnabled ? BRAND.colors.primary : BRAND.colors.lightGray,
                    flexShrink: 0,
                  }}>
                  <div style={{
                    position: "absolute", top: 3, left: brandKitEnabled ? 21 : 3,
                    width: 16, height: 16, borderRadius: "50%", background: BRAND.colors.white,
                    transition: "left 0.2s", boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
                  }} />
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.dark }}>
                  {brandKitEnabled ? "Brand Kit activado" : "Usar colores de marca propios"}
                </span>
              </label>

              {brandKitEnabled && (
                <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>

                  {/* Selector de kits guardados */}
                  <div>
                    <label style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 4 }}>
                      Cargar kit guardado
                    </label>
                    <div style={{ display: "flex", gap: 8 }}>
                      <select
                        onChange={(e) => {
                          const kit = savedKits.find((k) => k.id === e.target.value);
                          if (kit) setBrandKit({ name: kit.name, primary: kit.primary, secondary: kit.secondary, logoUrl: kit.logoUrl });
                        }}
                        defaultValue=""
                        style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 13, background: BRAND.colors.white, outline: "none" }}
                      >
                        <option value="" disabled>{kitsLoading ? "Cargando…" : "Elegir kit guardado…"}</option>
                        {savedKits.map((k) => (
                          <option key={k.id} value={k.id}>{k.name}{k.builtin ? " ⭐" : ""}</option>
                        ))}
                      </select>
                      {savedKits.filter((k) => !k.builtin && k.name === brandKit.name).map((k) => (
                        <button
                          key={k.id}
                          onClick={() => handleDeleteKit(k.id)}
                          title="Eliminar este kit"
                          style={{ padding: "8px 10px", borderRadius: 8, border: `2px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, cursor: "pointer", fontSize: 13, color: "#ef4444" }}
                        >🗑</button>
                      ))}
                    </div>
                  </div>

                  {/* Nombre */}
                  <div>
                    <label style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 4 }}>Nombre de marca</label>
                    <input
                      value={brandKit.name}
                      onChange={(e) => setBrandKit((b) => ({ ...b, name: e.target.value }))}
                      placeholder="Ej: Mi Empresa"
                      style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 13, outline: "none" }}
                      onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
                      onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
                    />
                  </div>

                  {/* Colores */}
                  <div style={{ display: "flex", gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 4 }}>Color primario</label>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <input type="color" value={brandKit.primary} onChange={(e) => setBrandKit((b) => ({ ...b, primary: e.target.value }))}
                          style={{ width: 36, height: 36, padding: 2, borderRadius: 8, border: `2px solid ${BRAND.colors.lightGray}`, cursor: "pointer" }} />
                        <input value={brandKit.primary} onChange={(e) => setBrandKit((b) => ({ ...b, primary: e.target.value }))}
                          placeholder="#FF931E" maxLength={7}
                          style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 13, outline: "none" }}
                          onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
                          onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)} />
                      </div>
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 4 }}>Color secundario</label>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <input type="color" value={brandKit.secondary} onChange={(e) => setBrandKit((b) => ({ ...b, secondary: e.target.value }))}
                          style={{ width: 36, height: 36, padding: 2, borderRadius: 8, border: `2px solid ${BRAND.colors.lightGray}`, cursor: "pointer" }} />
                        <input value={brandKit.secondary} onChange={(e) => setBrandKit((b) => ({ ...b, secondary: e.target.value }))}
                          placeholder="#2E3192" maxLength={7}
                          style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 13, outline: "none" }}
                          onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
                          onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)} />
                      </div>
                    </div>
                  </div>

                  {/* Logo URL */}
                  <div>
                    <label style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, display: "block", marginBottom: 4 }}>
                      URL del logo (opcional)
                    </label>
                    <input
                      value={brandKit.logoUrl ?? ""}
                      onChange={(e) => setBrandKit((b) => ({ ...b, logoUrl: e.target.value || undefined }))}
                      placeholder="https://mi-empresa.com/logo.png"
                      style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: `2px solid ${BRAND.colors.lightGray}`, fontSize: 13, outline: "none" }}
                      onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
                      onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
                    />
                    <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 3 }}>
                      El logo reemplaza el watermark &quot;ALL AIDEAS&quot; en los slides
                    </div>
                  </div>

                  {/* Preview mini + Guardar */}
                  <div style={{ padding: "10px 14px", borderRadius: 10, border: `1px solid ${BRAND.colors.lightGray}`, display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <div style={{ width: 24, height: 24, borderRadius: 6, background: brandKit.primary }} />
                      <div style={{ width: 24, height: 24, borderRadius: 6, background: brandKit.secondary }} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: brandKit.secondary }}>{brandKit.name || "Mi Marca"}</div>
                      <div style={{ fontSize: 10, color: BRAND.colors.gray }}>Preview de colores</div>
                    </div>
                    <div style={{ width: 48, height: 12, borderRadius: 3, background: `linear-gradient(90deg, ${brandKit.secondary}, ${brandKit.primary})` }} />
                    <button
                      onClick={handleSaveKit}
                      disabled={!brandKit.name || kitSaving}
                      title="Guardar este kit para usarlo en el futuro"
                      style={{
                        padding: "6px 10px", borderRadius: 8, border: "none", cursor: brandKit.name ? "pointer" : "default",
                        background: brandKit.name ? BRAND.colors.primary : BRAND.colors.lightGray,
                        color: BRAND.colors.white, fontSize: 12, fontWeight: 600,
                      }}
                    >{kitSaving ? "…" : "💾 Guardar"}</button>
                  </div>
                </div>
              )}
            </div>
          </Field>

          {/* Lower third — nombre + handle en slide hook */}
          <Field label="Lower third en portada (opcional)">
            <p style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 2, marginBottom: 8, lineHeight: 1.4 }}>
              Aparece en el primer slide (portada) como barra animada con nombre y cargo/handle del speaker.
            </p>
            <input
              type="text"
              placeholder="Nombre (ej: Mara López)"
              value={form.speakerName ?? ""}
              onChange={(e) => setForm({ ...form, speakerName: e.target.value || undefined })}
              title="Nombre del speaker o autor. Se muestra en la portada del carrusel."
              style={{ width: "100%", padding: "9px 12px", borderRadius: 8, fontSize: 13, border: `1.5px solid ${BRAND.colors.lightGray}`, marginBottom: 6, color: BRAND.colors.dark, outline: "none", boxSizing: "border-box" }}
            />
            <input
              type="text"
              placeholder="Handle o cargo (ej: @maralopez · CEO All Aideas)"
              value={form.speakerHandle ?? ""}
              onChange={(e) => setForm({ ...form, speakerHandle: e.target.value || undefined })}
              title="Handle de redes o cargo. Aparece debajo del nombre en el color del brand kit."
              style={{ width: "100%", padding: "9px 12px", borderRadius: 8, fontSize: 13, border: `1.5px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.dark, outline: "none", boxSizing: "border-box" }}
            />
          </Field>

          {/* Generate */}
          <button
            onClick={() => handleGenerate(false)}
            disabled={!canGenerate}
            style={{
              width: "100%", padding: "16px 24px", borderRadius: 12, border: "none", marginTop: 8,
              background: canGenerate
                ? `linear-gradient(135deg, ${BRAND.colors.primaryDark} 0%, ${BRAND.colors.primary} 100%)`
                : BRAND.colors.lightGray,
              color: canGenerate ? BRAND.colors.white : BRAND.colors.gray,
              fontSize: 16, fontWeight: 700,
              cursor: canGenerate ? "pointer" : "not-allowed",
            }}
          >
            {loading ? "⏳ Generando..." : "✨ Generar slides con IA"}
          </button>
          {!canGenerate && form.text.length < 10 && (
            <div style={{ marginTop: 6, fontSize: 12, color: BRAND.colors.gray, textAlign: "center" }}>
              Escribí al menos 10 caracteres para habilitar el botón
            </div>
          )}
        </div>

        {/* ── PREVIEW ── */}
        <div>
          {/* Stage progress — visible when loading or on error */}
          {showStages && (
            <StageProgress
              stages={stages}
              apiFailedStage={apiFailedStage}
              apiDetail={apiDetail}
            />
          )}

          {slides.length > 0 ? (
            <>
              {/* Toolbar */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h2 style={{ fontSize: 18, fontWeight: 700, color: BRAND.colors.navy }}>
                  {slides.length} slides
                  {slides.filter((s) => s.status === "approved").length > 0 && (
                    <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 400, color: "#22C55E" }}>
                      · {slides.filter((s) => s.status === "approved").length} aprobados
                    </span>
                  )}
                  {needsRevisionCount > 0 && (
                    <span style={{ marginLeft: 8, fontSize: 13, fontWeight: 400, color: BRAND.colors.primary }}>
                      · {needsRevisionCount} para revisar
                    </span>
                  )}
                </h2>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={handleDesignFeedback}
                    disabled={feedbackLoading || loading || !!exportLoading}
                    title="La IA revisa todos los slides y te dice qué mejorar en el diseño y el copy"
                    style={{ padding: "9px 16px", borderRadius: 8, border: `2px solid ${BRAND.colors.navy}`, background: feedbackLoading ? BRAND.colors.lightGray : `${BRAND.colors.navy}15`, color: BRAND.colors.navy, fontWeight: 600, cursor: feedbackLoading ? "not-allowed" : "pointer", fontSize: 13 }}>
                    {feedbackLoading ? "⏳ Revisando..." : "🎨 Revisar diseño"}
                  </button>
                  <button
                    onClick={() => handleExport("png")}
                    disabled={!!exportLoading || loading}
                    title="Descarga todos los slides como imágenes PNG 1080×1080 en un ZIP. Listo para subir a Instagram."
                    style={{ padding: "9px 16px", borderRadius: 8, border: `2px solid ${BRAND.colors.primary}`, background: BRAND.colors.white, color: BRAND.colors.primary, fontWeight: 600, cursor: exportLoading ? "not-allowed" : "pointer", fontSize: 13, opacity: exportLoading === "pdf" ? 0.5 : 1 }}>
                    {exportLoading === "png" ? "⏳ Exportando..." : "📸 PNG"}
                  </button>
                  <button
                    onClick={() => handleExport("pdf")}
                    disabled={!!exportLoading || loading}
                    title="Descarga todos los slides como PDF multipágina. Listo para subir a LinkedIn como documento."
                    style={{ padding: "9px 16px", borderRadius: 8, border: "none", background: exportLoading === "pdf" ? BRAND.colors.gray : BRAND.colors.navy, color: BRAND.colors.white, fontWeight: 600, cursor: exportLoading ? "not-allowed" : "pointer", fontSize: 13, opacity: exportLoading && exportLoading !== "pdf" ? 0.5 : 1 }}>
                    {exportLoading === "pdf" ? "⏳ Exportando..." : "💼 PDF"}
                  </button>
                  <button
                    onClick={() => handleExport("pptx")}
                    disabled={!!exportLoading || loading}
                    title="Descarga los slides como PowerPoint (.pptx). Podés abrirlo en PowerPoint o Google Slides y editar texto y colores."
                    style={{ padding: "9px 16px", borderRadius: 8, border: `2px solid #7C3AED`, background: exportLoading === "pptx" ? BRAND.colors.lightGray : `#7C3AED18`, color: "#7C3AED", fontWeight: 600, cursor: exportLoading ? "not-allowed" : "pointer", fontSize: 13, opacity: exportLoading && exportLoading !== "pptx" ? 0.5 : 1 }}>
                    {exportLoading === "pptx" ? "⏳ Exportando..." : "📊 PPTX"}
                  </button>
                </div>
              </div>

              {/* Export loading banner */}
              {exportLoading && (
                <div style={{ marginBottom: 12, padding: "12px 16px", borderRadius: 10, background: `${BRAND.colors.navy}10`, border: `1px solid ${BRAND.colors.navy}30`, display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 18 }}>⏳</span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.navy }}>
                      Exportando {exportLoading.toUpperCase()}...
                    </div>
                    <div style={{ fontSize: 12, color: BRAND.colors.gray }}>
                      {exportLoading === "pptx" ? "pptxgenjs está generando el archivo." : `Puppeteer está renderizando ${slides.length} slide${slides.length > 1 ? "s" : ""}. Puede tomar hasta 30 segundos.`}
                    </div>
                  </div>
                </div>
              )}

              {/* Export error flag */}
              {exportError && (
                <div style={{ marginBottom: 12, padding: "12px 16px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 16 }}>❌</span>
                    <span style={{ fontSize: 13, color: "#DC2626", fontWeight: 600 }}>{exportError}</span>
                  </div>
                  <button onClick={() => setExportError(null)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "#DC2626" }}>×</button>
                </div>
              )}

              {/* Feedback error flag */}
              {feedbackError && (
                <div style={{ marginBottom: 12, padding: "12px 16px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 16 }}>❌</span>
                    <span style={{ fontSize: 13, color: "#DC2626", fontWeight: 600 }}>Revisar diseño: {feedbackError}</span>
                  </div>
                  <button onClick={() => setFeedbackError(null)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "#DC2626" }}>×</button>
                </div>
              )}

              {/* Design feedback panel */}
              {designFeedback && (
                <div style={{ marginBottom: 12, padding: "14px 16px", borderRadius: 12, background: `${BRAND.colors.primary}08`, border: `1px solid ${BRAND.colors.primary}30` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.navy }}>🎨 Feedback de diseño IA</span>
                    <button
                      onClick={() => setDesignFeedback(null)}
                      style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, color: BRAND.colors.gray, lineHeight: 1 }}>
                      ×
                    </button>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {designFeedback.map((item, i) => (
                      <li key={i} style={{ fontSize: 13, color: BRAND.colors.dark, marginBottom: 4, lineHeight: 1.5 }}>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Remotion Player — vista principal del slide activo */}
              <div style={{ borderRadius: 16, overflow: "hidden", boxShadow: "0 4px 24px rgba(0,0,0,0.15)", position: "relative" }}>
                {slides[activeSlide]?.imageLoading && (
                  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.3)", zIndex: 10, color: BRAND.colors.white, fontSize: 14, fontWeight: 600 }}>
                    🔍 Buscando imagen...
                  </div>
                )}
                <Player
                  component={SlideComposition}
                  inputProps={{ slide: slides[activeSlide], index: activeSlide, total: slides.length, themeId: form.themeId, brandKit: brandKitEnabled ? brandKit : undefined, speakerName: form.speakerName, speakerHandle: form.speakerHandle, fontScale, imagePercent, noEmoji: form.noEmoji, overlayOpacity, overlayAngle, overlayColor: overlayColor ?? undefined, imagePosX, imagePosY, imageZoom }}
                  durationInFrames={1}
                  fps={30}
                  compositionWidth={1080}
                  compositionHeight={1080}
                  style={{ width: "100%", aspectRatio: "1/1" }}
                />

                {/* Inline edit overlay */}
                {inlineEdit && (
                  <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.82)", zIndex: 20, display: "flex", flexDirection: "column", padding: 28, gap: 14, justifyContent: "center" }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
                      ✏ Editar slide {activeSlide + 1}
                    </div>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.5)", marginBottom: 4 }}>TÍTULO</div>
                      <textarea
                        value={inlineTitle}
                        onChange={(e) => setInlineTitle(e.target.value)}
                        rows={2}
                        autoFocus
                        style={{ width: "100%", padding: "10px 14px", borderRadius: 10, border: `2px solid ${BRAND.colors.primary}`, fontSize: 15, fontWeight: 700, background: "rgba(255,255,255,0.12)", color: "#fff", resize: "none", outline: "none", fontFamily: `${BRAND.fonts.body}, sans-serif`, boxSizing: "border-box" }}
                      />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.5)", marginBottom: 4 }}>CUERPO</div>
                      <textarea
                        value={inlineBody}
                        onChange={(e) => setInlineBody(e.target.value)}
                        rows={4}
                        style={{ width: "100%", padding: "10px 14px", borderRadius: 10, border: "2px solid rgba(255,255,255,0.25)", fontSize: 13, background: "rgba(255,255,255,0.10)", color: "rgba(255,255,255,0.9)", resize: "none", outline: "none", fontFamily: `${BRAND.fonts.body}, sans-serif`, lineHeight: 1.5, boxSizing: "border-box" }}
                        onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
                        onBlur={(e) => (e.target.style.borderColor = "rgba(255,255,255,0.25)")}
                      />
                    </div>
                    <div style={{ display: "flex", gap: 10 }}>
                      <button
                        onClick={applyInlineEdit}
                        style={{ flex: 1, padding: "10px 0", borderRadius: 10, border: "none", background: BRAND.colors.primary, color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                        ✓ Guardar cambios
                      </button>
                      <button
                        onClick={() => setInlineEdit(false)}
                        style={{ padding: "10px 16px", borderRadius: 10, border: "2px solid rgba(255,255,255,0.25)", background: "none", color: "rgba(255,255,255,0.7)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                {/* Botón Editar directo — esquina inferior izquierda del Player */}
                {!inlineEdit && (
                  <button
                    onClick={() => setInlineEdit(true)}
                    title="Editá el título y el cuerpo del slide directamente, sin regenerar con IA"
                    style={{ position: "absolute", bottom: 10, left: 10, zIndex: 15, padding: "6px 12px", borderRadius: 8, border: "none", background: "rgba(0,0,0,0.55)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", backdropFilter: "blur(4px)" }}>
                    ✏ Editar directo
                  </button>
                )}
              </div>

              {/* Controles del slide activo */}
              <div style={{ marginTop: 12, background: BRAND.colors.white, borderRadius: 12, padding: 14, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                {/* Imagen source */}
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: BRAND.colors.gray }}>IMAGEN</span>
                  <button
                    onClick={() => slides[activeSlide]?.imageQuery && fetchUnsplashImage(activeSlide, slides[activeSlide].imageQuery!)}
                    disabled={slides[activeSlide]?.imageLoading || loading}
                    title="Busca una nueva foto de stock gratuita (Unsplash) relacionada al tema de este slide"
                    style={{ padding: "8px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, border: `1px solid ${BRAND.colors.lightGray}`, background: slides[activeSlide]?.imageSource === "unsplash" ? BRAND.colors.lightGray : BRAND.colors.white, cursor: "pointer" }}>
                    📷 Nueva Unsplash
                  </button>
                  <button
                    onClick={() => fetchAiImage(activeSlide, slidePrompts[activeSlide] || slides[activeSlide]?.imageQuery || slides[activeSlide]?.title || "")}
                    disabled={slides[activeSlide]?.imageLoading || loading}
                    title="Genera una imagen original con IA (Imagen 3 de Google). Podés escribir un prompt en el campo de texto para personalizar la imagen."
                    style={{ padding: "8px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, border: `1px solid ${BRAND.colors.primary}`, background: slides[activeSlide]?.imageSource === "ai" ? `${BRAND.colors.primary}20` : BRAND.colors.white, color: BRAND.colors.primaryDark, cursor: "pointer" }}>
                    ✨ Generar con IA
                  </button>
                  {(slides[activeSlide]?.imageHistory?.length ?? 0) > 0 && (
                    <button
                      onClick={() => undoImage(activeSlide)}
                      disabled={slides[activeSlide]?.imageLoading || loading}
                      title={`Volver a la imagen anterior (${slides[activeSlide]?.imageHistory?.length ?? 0} disponible${(slides[activeSlide]?.imageHistory?.length ?? 0) === 1 ? "" : "s"})`}
                      style={{ padding: "8px 12px", borderRadius: 8, fontSize: 13, fontWeight: 600, border: `1px solid ${BRAND.colors.gray}`, background: BRAND.colors.white, color: BRAND.colors.dark, cursor: "pointer" }}>
                      ↶ Deshacer ({slides[activeSlide]?.imageHistory?.length})
                    </button>
                  )}
                  <input
                    value={slidePrompts[activeSlide] ?? ""}
                    onChange={(e) => setSlidePrompts((prev) => ({ ...prev, [activeSlide]: e.target.value }))}
                    placeholder={`Prompt imagen o texto: ${slides[activeSlide]?.imageQuery ?? "descripcion..."}`}
                    title="Escribi aqui una descripcion para la imagen generada con IA, o una instruccion para retocar el texto de este slide"
                    style={{ flex: 1, padding: "5px 10px", borderRadius: 8, fontSize: 12, border: `1px solid ${BRAND.colors.lightGray}`, outline: "none", fontFamily: `${BRAND.fonts.body}, sans-serif` }}
                  />
                  <button
                    onClick={() => slides.forEach((s, i) => {
                      const prompt = slidePrompts[i] || s.imageQuery || s.title || "";
                      if (prompt) fetchAiImage(i, prompt);
                    })}
                    disabled={loading}
                    title="Genera imagenes con IA para TODOS los slides de una vez usando Gemini Imagen"
                    style={{ padding: "8px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, border: `2px solid ${BRAND.colors.primary}`, background: `${BRAND.colors.primary}20`, color: BRAND.colors.primaryDark, cursor: loading ? "not-allowed" : "pointer", whiteSpace: "nowrap" }}>
                    Generar IA todos
                  </button>
                </div>

                {/* Sliders de visualizacion */}
                <div style={{ display: "flex", gap: 20, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, color: BRAND.colors.gray }}>
                    Tamano letra
                    <input
                      type="range" min={0.6} max={1.4} step={0.05} value={fontScale}
                      onChange={(e) => setFontScale(parseFloat(e.target.value))}
                      style={{ width: 90, cursor: "pointer" }}
                    />
                    <span style={{ fontSize: 11, color: BRAND.colors.dark, minWidth: 32 }}>{Math.round(fontScale * 100)}%</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, color: BRAND.colors.gray }}>
                    Imagen
                    <input
                      type="range" min={10} max={100} step={5} value={imagePercent}
                      onChange={(e) => setImagePercent(parseInt(e.target.value))}
                      style={{ width: 90, cursor: "pointer" }}
                    />
                    <span style={{ fontSize: 11, color: BRAND.colors.dark, minWidth: 32 }}>{imagePercent}%</span>
                  </label>
                </div>

                {/* Overlay gradient controls */}
                <div style={{ display: "flex", gap: 20, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, color: BRAND.colors.gray }}>
                    Overlay
                    <input
                      type="range" min={0} max={100} step={5} value={overlayOpacity}
                      onChange={(e) => setOverlayOpacity(parseInt(e.target.value))}
                      style={{ width: 90, cursor: "pointer" }}
                    />
                    <span style={{ fontSize: 11, color: BRAND.colors.dark, minWidth: 32 }}>{overlayOpacity}%</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, color: BRAND.colors.gray }}>
                    Angulo
                    <input
                      type="range" min={0} max={360} step={10} value={overlayAngle}
                      onChange={(e) => setOverlayAngle(parseInt(e.target.value))}
                      style={{ width: 90, cursor: "pointer" }}
                    />
                    <span style={{ fontSize: 11, color: BRAND.colors.dark, minWidth: 36 }}>{overlayAngle}°</span>
                  </label>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600, color: BRAND.colors.gray }}>
                    Color
                    <button
                      onClick={() => setOverlayColor(null)}
                      style={{ padding: "2px 8px", borderRadius: 6, fontSize: 10, fontWeight: 700, border: `1.5px solid ${overlayColor === null ? BRAND.colors.primary : BRAND.colors.lightGray}`, background: overlayColor === null ? `${BRAND.colors.primary}20` : BRAND.colors.white, color: overlayColor === null ? BRAND.colors.primaryDark : BRAND.colors.gray, cursor: "pointer" }}>
                      Tema
                    </button>
                    <button
                      onClick={() => setOverlayColor(overlayColor ?? "#000000")}
                      style={{ padding: "2px 8px", borderRadius: 6, fontSize: 10, fontWeight: 700, border: `1.5px solid ${overlayColor !== null ? BRAND.colors.primary : BRAND.colors.lightGray}`, background: overlayColor !== null ? `${BRAND.colors.primary}20` : BRAND.colors.white, color: overlayColor !== null ? BRAND.colors.primaryDark : BRAND.colors.gray, cursor: "pointer" }}>
                      Custom
                    </button>
                    {overlayColor !== null && (
                      <input
                        type="color"
                        value={overlayColor}
                        onChange={(e) => setOverlayColor(e.target.value)}
                        style={{ width: 28, height: 22, padding: 0, border: "none", borderRadius: 4, cursor: "pointer", background: "transparent" }}
                      />
                    )}
                  </div>
                </div>

                {/* Encuadre de imagen */}
                <div style={{ display: "flex", gap: 20, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, color: BRAND.colors.gray }}
                    title="Mové la imagen a izquierda/derecha (útil si la cara está descentrada)">
                    Pos X
                    <input
                      type="range" min={0} max={100} step={1} value={imagePosX}
                      onChange={(e) => setImagePosX(parseInt(e.target.value))}
                      style={{ width: 90, cursor: "pointer" }}
                    />
                    <span style={{ fontSize: 11, color: BRAND.colors.dark, minWidth: 32 }}>{imagePosX}%</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, color: BRAND.colors.gray }}
                    title="Mové la imagen arriba/abajo para encuadrar la cara de quien habla">
                    Pos Y
                    <input
                      type="range" min={0} max={100} step={1} value={imagePosY}
                      onChange={(e) => setImagePosY(parseInt(e.target.value))}
                      style={{ width: 90, cursor: "pointer" }}
                    />
                    <span style={{ fontSize: 11, color: BRAND.colors.dark, minWidth: 32 }}>{imagePosY}%</span>
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 600, color: BRAND.colors.gray }}
                    title="Acercá la imagen (zoom) — el zoom se hace desde el punto definido por Pos X/Y">
                    Zoom
                    <input
                      type="range" min={1.0} max={2.5} step={0.05} value={imageZoom}
                      onChange={(e) => setImageZoom(parseFloat(e.target.value))}
                      style={{ width: 90, cursor: "pointer" }}
                    />
                    <span style={{ fontSize: 11, color: BRAND.colors.dark, minWidth: 38 }}>{imageZoom.toFixed(2)}x</span>
                  </label>
                  <button
                    onClick={() => { setImagePosX(50); setImagePosY(50); setImageZoom(1.0); }}
                    title="Resetea posición y zoom de la imagen al centro sin zoom"
                    style={{ padding: "4px 10px", borderRadius: 6, fontSize: 10, fontWeight: 700, border: `1.5px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.gray, cursor: "pointer" }}>
                    ↺ Reset encuadre
                  </button>
                </div>

                {/* Texto / revisión */}
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button onClick={() => toggleSlideStatus(activeSlide, "approved")}
                    title="Marca este slide como aprobado. Los slides aprobados no se regeneran cuando usás 'Regenerar marcados'."
                    style={{ padding: "9px 18px", borderRadius: 8, fontSize: 13, fontWeight: 700, border: "2px solid #22C55E", background: slides[activeSlide]?.status === "approved" ? "#22C55E" : BRAND.colors.white, color: slides[activeSlide]?.status === "approved" ? BRAND.colors.white : "#22C55E", cursor: "pointer" }}>
                    ✓ Aprobar
                  </button>
                  <button onClick={() => toggleSlideStatus(activeSlide, "needs-revision")}
                    title="Marca este slide para revisión. Cuando hagas 'Regenerar marcados', solo se regeneran los slides marcados."
                    style={{ padding: "9px 18px", borderRadius: 8, fontSize: 13, fontWeight: 700, border: `2px solid ${BRAND.colors.primary}`, background: slides[activeSlide]?.status === "needs-revision" ? BRAND.colors.primary : BRAND.colors.white, color: slides[activeSlide]?.status === "needs-revision" ? BRAND.colors.white : BRAND.colors.primary, cursor: "pointer" }}>
                    ✏ Revisión
                  </button>
                  <button onClick={() => handleRegenerateOne(activeSlide)} disabled={loading}
                    title="Regenera el texto de este slide con IA. Podés escribir instrucciones específicas en el campo de prompt antes de hacer clic."
                    style={{ padding: "9px 18px", borderRadius: 8, fontSize: 13, fontWeight: 700, border: `1px solid ${BRAND.colors.primary}`, background: `${BRAND.colors.primary}15`, color: BRAND.colors.primaryDark, cursor: loading ? "not-allowed" : "pointer" }}>
                    ↻ Retocar texto
                  </button>
                  <button
                    onClick={() => handleCopyReview(activeSlide)}
                    disabled={copyHintLoading[activeSlide] || loading}
                    title="La IA analiza el copy de este slide y te sugiere cómo mejorarlo. Podés aplicar la sugerencia con un clic."
                    style={{ padding: "9px 18px", borderRadius: 8, fontSize: 13, fontWeight: 700, border: `1px solid ${BRAND.colors.navy}`, background: `${BRAND.colors.navy}10`, color: BRAND.colors.navy, cursor: copyHintLoading[activeSlide] ? "not-allowed" : "pointer" }}>
                    {copyHintLoading[activeSlide] ? "⏳ Revisando..." : "💬 Mejorar copy"}
                  </button>
                </div>

                {/* Copy hint error flag */}
                {copyHintErrors[activeSlide] && (
                  <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 8, background: "#FEF2F2", border: "1px solid #FECACA", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12, color: "#DC2626" }}>❌ Mejorar copy: {copyHintErrors[activeSlide]}</span>
                    <button onClick={() => setCopyHintErrors((prev) => { const n = { ...prev }; delete n[activeSlide]; return n; })} style={{ background: "none", border: "none", cursor: "pointer", color: "#DC2626", fontSize: 14 }}>×</button>
                  </div>
                )}

                {/* Copy hint */}
                {copyHints[activeSlide] && (
                  <div style={{ marginTop: 10, padding: "10px 14px", borderRadius: 10, background: `${BRAND.colors.navy}08`, border: `1px solid ${BRAND.colors.navy}25` }}>
                    <div style={{ fontSize: 12, color: BRAND.colors.navy, fontWeight: 600, marginBottom: 6 }}>
                      💡 Sugerencia IA
                    </div>
                    <p style={{ fontSize: 12, color: BRAND.colors.dark, marginBottom: 6, lineHeight: 1.5 }}>
                      {copyHints[activeSlide].suggestion}
                    </p>
                    {copyHints[activeSlide].title && (
                      <div style={{ fontSize: 11, color: BRAND.colors.gray, marginBottom: 2 }}>
                        <strong>Título:</strong> {copyHints[activeSlide].title}
                      </div>
                    )}
                    {copyHints[activeSlide].body && (
                      <div style={{ fontSize: 11, color: BRAND.colors.gray, marginBottom: 8 }}>
                        <strong>Cuerpo:</strong> {copyHints[activeSlide].body}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        onClick={() => applyCopyHint(activeSlide)}
                        style={{ padding: "4px 12px", borderRadius: 7, fontSize: 11, fontWeight: 700, border: "none", background: BRAND.colors.navy, color: BRAND.colors.white, cursor: "pointer" }}>
                        ✓ Aplicar
                      </button>
                      <button
                        onClick={() => setCopyHints((prev) => { const next = { ...prev }; delete next[activeSlide]; return next; })}
                        style={{ padding: "4px 12px", borderRadius: 7, fontSize: 11, fontWeight: 600, border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.gray, cursor: "pointer" }}>
                        Descartar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Thumbnail strip */}
              <div style={{ display: "flex", gap: 10, marginTop: 14, overflowX: "auto", paddingBottom: 6 }}>
                {slides.map((slide, i) => {
                  const isActive = i === activeSlide;
                  const statusColor =
                    slide.status === "approved" ? "#22C55E"
                    : slide.status === "needs-revision" ? BRAND.colors.primaryDark
                    : null;
                  const borderColor = isActive ? BRAND.colors.primary : statusColor ?? BRAND.colors.lightGray;
                  const statusIcon = slide.status === "approved" ? "✓" : slide.status === "needs-revision" ? "✏" : null;
                  return (
                    <button
                      key={i}
                      onClick={() => setActiveSlide(i)}
                      title={stripEmoji(slide.title || "") || `Slide ${i + 1}`}
                      style={{
                        flexShrink: 0, width: 128, height: 128, borderRadius: 10, overflow: "hidden", padding: 0,
                        border: `3px solid ${borderColor}`,
                        cursor: "pointer", position: "relative", background: BRAND.colors.navy,
                        boxShadow: isActive ? `0 4px 14px ${BRAND.colors.primary}40` : "0 1px 4px rgba(0,0,0,0.08)",
                        transition: "transform 0.12s, box-shadow 0.12s",
                      }}
                      onMouseEnter={(e) => { if (!isActive) (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-2px)"; }}
                      onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.transform = ""; }}
                    >
                      {slide.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={slide.imageUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: `${imagePosX}% ${imagePosY}%`, transform: `scale(${imageZoom})`, transformOrigin: `${imagePosX}% ${imagePosY}%`, opacity: imagePercent / 100 }} />
                      ) : null}
                      {/* Overlay gradient */}
                      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.1) 0%, rgba(0,0,0,0.75) 100%)" }} />
                      {/* Número y status */}
                      <div style={{ position: "absolute", top: 6, left: 6, display: "flex", alignItems: "center", gap: 4 }}>
                        <div style={{
                          minWidth: 22, height: 22, padding: "0 6px", borderRadius: 11,
                          background: isActive ? BRAND.colors.primary : "rgba(255,255,255,0.25)",
                          color: BRAND.colors.white, fontSize: 11, fontWeight: 800,
                          display: "flex", alignItems: "center", justifyContent: "center",
                        }}>{i + 1}</div>
                        {statusIcon && (
                          <div style={{
                            width: 18, height: 18, borderRadius: 9, fontSize: 10, fontWeight: 900,
                            background: statusColor!, color: BRAND.colors.white,
                            display: "flex", alignItems: "center", justifyContent: "center",
                          }}>{statusIcon}</div>
                        )}
                      </div>
                      {/* Título */}
                      <div style={{
                        position: "absolute", bottom: 0, left: 0, right: 0, padding: "6px 8px",
                        fontSize: 10, lineHeight: 1.25, fontWeight: 700, color: BRAND.colors.white,
                        display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" as const,
                        overflow: "hidden", textAlign: "left",
                      }}>
                        {slide.imageLoading ? "Cargando..." : (stripEmoji(slide.title || "") || `Slide ${i + 1}`)}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Regenerate marked */}
              {needsRevisionCount > 0 && (
                <button
                  onClick={handleRegenerate}
                  disabled={loading}
                  title="Regenera solo los slides marcados con ✏. Los slides con ✓ aprobado se mantienen intactos."
                  style={{
                    marginTop: 28, width: "100%", padding: "14px 24px", borderRadius: 12, border: `2px solid ${BRAND.colors.primary}`,
                    background: loading ? BRAND.colors.lightGray : `${BRAND.colors.primary}15`,
                    color: loading ? BRAND.colors.gray : BRAND.colors.primaryDark,
                    fontSize: 15, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer",
                  }}
                >
                  🔄 Regenerar {needsRevisionCount} slide{needsRevisionCount > 1 ? "s" : ""} marcado{needsRevisionCount > 1 ? "s" : ""}
                  <span style={{ fontSize: 12, fontWeight: 400, marginLeft: 8, opacity: 0.7 }}>
                    (los ✅ aprobados se mantienen)
                  </span>
                </button>
              )}

              {/* Caption + hashtags */}
              {meta && (
                <div style={{ marginTop: 28, background: BRAND.colors.white, borderRadius: 12, padding: 20, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>Caption</div>
                    <button
                      onClick={handleVisualCaption}
                      disabled={visualCaptionLoading || loading}
                      title="Gemini analiza las imágenes reales de los slides y genera un caption que hace referencia a lo que se ve visualmente — más específico que el caption basado solo en texto."
                      style={{ padding: "6px 14px", borderRadius: 8, border: `1px solid ${BRAND.colors.primary}`, background: `${BRAND.colors.primary}10`, color: BRAND.colors.primaryDark, fontWeight: 600, fontSize: 12, cursor: visualCaptionLoading ? "not-allowed" : "pointer" }}>
                      {visualCaptionLoading ? "⏳ Analizando imágenes..." : "🖼 Caption visual"}
                    </button>
                  </div>

                  {/* Error flag */}
                  {visualCaptionError && (
                    <div style={{ marginBottom: 10, padding: "8px 12px", borderRadius: 8, background: "#FEF2F2", border: "1px solid #FECACA", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 12, color: "#DC2626" }}>❌ Caption visual: {visualCaptionError}</span>
                      <button onClick={() => setVisualCaptionError(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "#DC2626", fontSize: 14 }}>×</button>
                    </div>
                  )}

                  {/* Visual caption result */}
                  {visualCaption ? (
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.primary, textTransform: "uppercase", letterSpacing: 1 }}>Caption visual ✨</span>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            onClick={() => { setMeta((prev) => prev ? { ...prev, caption: visualCaption.caption } : prev); setVisualCaption(null); }}
                            style={{ padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, border: "none", background: BRAND.colors.primary, color: BRAND.colors.white, cursor: "pointer" }}>
                            ✓ Usar este
                          </button>
                          <button
                            onClick={() => setVisualCaption(null)}
                            style={{ padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 600, border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.gray, cursor: "pointer" }}>
                            Descartar
                          </button>
                        </div>
                      </div>
                      <p style={{ fontSize: 14, color: BRAND.colors.dark, lineHeight: 1.6, background: `${BRAND.colors.primary}06`, padding: "10px 12px", borderRadius: 8, border: `1px solid ${BRAND.colors.primary}20` }}>
                        {visualCaption.caption}
                      </p>
                    </div>
                  ) : (
                    <p style={{ fontSize: 14, color: BRAND.colors.dark, lineHeight: 1.6, marginBottom: 12 }}>{meta.caption}</p>
                  )}

                  {/* Hashtag panel mejorado */}
                  <div style={{ marginTop: 4 }}>
                    {/* Header con contador + regenerar */}
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>
                        Hashtags ({editableHashtags.length})
                      </span>
                      <button
                        onClick={handleHashtagRegen}
                        disabled={hashtagRegenLoading || loading}
                        title="Regenerar hashtags con IA basándose en el texto y objetivo actual"
                        style={{ padding: "3px 10px", borderRadius: 6, fontSize: 11, fontWeight: 700, border: `1px solid ${BRAND.colors.primary}`, background: "none", color: BRAND.colors.primaryDark, cursor: hashtagRegenLoading ? "not-allowed" : "pointer", opacity: hashtagRegenLoading ? 0.5 : 1 }}>
                        {hashtagRegenLoading ? "⏳" : "🔄 Regenerar"}
                      </button>
                      <button
                        onClick={() => navigator.clipboard.writeText(editableHashtags.join(" "))}
                        title="Copiar todos los hashtags al portapapeles"
                        style={{ padding: "3px 10px", borderRadius: 6, fontSize: 11, fontWeight: 600, border: `1px solid ${BRAND.colors.lightGray}`, background: "none", color: BRAND.colors.gray, cursor: "pointer" }}>
                        📋 Copiar todos
                      </button>
                    </div>

                    {/* Chips editables */}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                      {editableHashtags.map((h, i) => (
                        <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px 4px 10px", borderRadius: 20, background: `${BRAND.colors.primary}15`, color: BRAND.colors.primaryDark, fontSize: 12, fontWeight: 600 }}>
                          <span onClick={() => navigator.clipboard.writeText(h)} title="Clic para copiar" style={{ cursor: "pointer" }}>{h}</span>
                          <button
                            onClick={() => setEditableHashtags((prev) => prev.filter((_, idx) => idx !== i))}
                            title="Eliminar este hashtag"
                            style={{ background: "none", border: "none", cursor: "pointer", color: BRAND.colors.primaryDark, fontSize: 13, lineHeight: 1, padding: "0 2px", opacity: 0.6 }}>
                            ×
                          </button>
                        </span>
                      ))}
                    </div>

                    {/* Agregar hashtag manual */}
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        value={newHashtag}
                        onChange={(e) => setNewHashtag(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && newHashtag.trim()) {
                            const tag = newHashtag.trim().startsWith("#") ? newHashtag.trim() : `#${newHashtag.trim()}`;
                            setEditableHashtags((prev) => [...prev, tag]);
                            setNewHashtag("");
                          }
                        }}
                        placeholder="+ Agregar hashtag (Enter)"
                        style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: `1px solid ${BRAND.colors.lightGray}`, fontSize: 12, outline: "none" }}
                        onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
                        onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
                      />
                      <button
                        onClick={() => {
                          if (newHashtag.trim()) {
                            const tag = newHashtag.trim().startsWith("#") ? newHashtag.trim() : `#${newHashtag.trim()}`;
                            setEditableHashtags((prev) => [...prev, tag]);
                            setNewHashtag("");
                          }
                        }}
                        style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: BRAND.colors.primary, color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                        +
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : !showStages ? (
            <div style={{ height: 400, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: BRAND.colors.white, borderRadius: 16, boxShadow: "0 2px 16px rgba(0,0,0,0.06)", color: BRAND.colors.gray }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>✨</div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>Los slides aparecen acá</div>
              <div style={{ fontSize: 14, marginTop: 4 }}>Completá el formulario y generá</div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ─── Small reusable components ────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <label style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1 }}>{label}</label>
      {children}
    </div>
  );
}

function ToggleGroup({
  options, value, onChange, color,
  activeTextColor, activeBackground, activeBorder,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  color: string;
  activeTextColor?: string;
  activeBackground?: string;
  activeBorder?: string;
}) {
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)}
          style={{
            padding: "8px 16px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600,
            border: `2px solid ${value === o.value ? (activeBorder ?? color) : BRAND.colors.lightGray}`,
            background: value === o.value ? (activeBackground ?? color) : BRAND.colors.white,
            color: value === o.value ? (activeTextColor ?? BRAND.colors.white) : BRAND.colors.dark,
          }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SlideCountInput({
  label, value, min, max, onChange,
}: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <span style={{ fontSize: 11, color: BRAND.colors.gray, fontWeight: 600 }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
        <button
          onClick={() => onChange(Math.max(min, value - 1))}
          style={{ width: 28, height: 36, borderRadius: "8px 0 0 8px", border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.lightGray, cursor: "pointer", fontSize: 16, fontWeight: 700, color: BRAND.colors.dark }}>
          −
        </button>
        <div style={{
          width: 40, height: 36, display: "flex", alignItems: "center", justifyContent: "center",
          border: `1px solid ${BRAND.colors.primary}`, borderLeft: "none", borderRight: "none",
          fontSize: 16, fontWeight: 700, color: BRAND.colors.navy,
        }}>
          {value}
        </div>
        <button
          onClick={() => onChange(Math.min(max, value + 1))}
          style={{ width: 28, height: 36, borderRadius: "0 8px 8px 0", border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.lightGray, cursor: "pointer", fontSize: 16, fontWeight: 700, color: BRAND.colors.dark }}>
          +
        </button>
      </div>
    </div>
  );
}
