"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";
import type { HistoryEntry } from "@/app/api/history/route";

export default function Home() {
  const [stats, setStats] = useState<{ total: number; slides: number; last: HistoryEntry | null }>({
    total: 0, slides: 0, last: null,
  });

  useEffect(() => {
    fetch("/api/history")
      .then((r) => r.json())
      .then((entries: HistoryEntry[]) => {
        setStats({
          total: entries.length,
          slides: entries.reduce((a, e) => a + e.slidesCount, 0),
          last: entries[0] ?? null,
        });
      })
      .catch(() => {});
  }, []);

  const PLATFORM_LABEL: Record<string, string> = { instagram: "📸 Instagram", linkedin: "💼 LinkedIn", both: "✨ Ambos" };
  const THEME_EMOJI: Record<string, string> = { allaideas: "🟠", dark: "🟣", light: "🔵", bold: "🟢", minimal: "⚫" };

  return (
    <div
      className="min-h-screen"
      style={{ background: BRAND.colors.lightGray, fontFamily: `${BRAND.fonts.body}, sans-serif` }}
    >
      {/* Header */}
      <header style={{ background: BRAND.colors.white, borderBottom: `3px solid ${BRAND.colors.primary}`, padding: "16px 32px", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 8, height: 32, background: `linear-gradient(180deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`, borderRadius: 4 }} />
        <span style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy }}>Total Edit</span>
        <span style={{ color: BRAND.colors.gray, margin: "0 8px" }}>·</span>
        <span style={{ fontSize: 15, color: BRAND.colors.gray }}>Content Studio · All Aideas</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 16, alignItems: "center" }}>
          <Link href="/video/new#guia-uso" title="Cómo usar Total Edit (paso a paso)" style={{ fontSize: 13, fontWeight: 700, color: BRAND.colors.white, background: BRAND.colors.primary, textDecoration: "none", padding: "6px 12px", borderRadius: 6, boxShadow: "0 2px 6px rgba(255,147,30,0.3)" }}>📖 Guía</Link>
          <Link href="/history" style={{ fontSize: 13, color: BRAND.colors.gray, textDecoration: "none" }}>📋 Historial</Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto p-8">

        {/* Hero */}
        <div style={{
          marginBottom: 36, padding: "36px 40px", borderRadius: 24, position: "relative", overflow: "hidden",
          background: `linear-gradient(135deg, ${BRAND.colors.navy} 0%, #1a1e5e 55%, ${BRAND.colors.primaryDark} 120%)`,
          boxShadow: "0 12px 40px rgba(46,49,146,0.22)",
        }}>
          {/* Decoración */}
          <div style={{ position: "absolute", top: -60, right: -40, width: 220, height: 220, borderRadius: "50%", background: `${BRAND.colors.primary}22`, filter: "blur(20px)" }} />
          <div style={{ position: "absolute", bottom: -80, left: -60, width: 260, height: 260, borderRadius: "50%", background: "rgba(255,255,255,0.06)", filter: "blur(30px)" }} />
          <div style={{ position: "relative" }}>
            <div style={{ display: "inline-block", padding: "4px 12px", borderRadius: 999, background: "rgba(255,255,255,0.18)", fontSize: 11, fontWeight: 700, color: "#fff", letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 14 }}>
              ✨ Content Studio con IA
            </div>
            <h1 style={{ fontSize: 32, fontWeight: 900, color: "#fff", margin: 0, lineHeight: 1.15, maxWidth: 580 }}>
              Convertí texto en contenido listo para publicar
            </h1>
            <p style={{ fontSize: 15, color: "rgba(255,255,255,0.82)", marginTop: 12, maxWidth: 560, lineHeight: 1.55 }}>
              Carruseles de Instagram, PDFs de LinkedIn y videos con subtítulos animados — todo automático, con tu brand kit.
            </p>
          </div>
        </div>

        {/* Stats row */}
        {stats.total > 0 && (
          <div style={{ display: "flex", gap: 14, marginBottom: 32, flexWrap: "wrap" }}>
            {[
              { label: "Publicaciones generadas", value: stats.total, icon: "✨", color: BRAND.colors.primary },
              { label: "Slides creados", value: stats.slides, icon: "🖼", color: BRAND.colors.navy },
            ].map(({ label, value, icon, color }) => (
              <div key={label} style={{ background: BRAND.colors.white, borderRadius: 14, padding: "18px 24px", boxShadow: "0 2px 10px rgba(0,0,0,0.06)", flex: "1 1 160px", borderLeft: `4px solid ${color}` }}>
                <div style={{ fontSize: 28, fontWeight: 900, color }}>{icon} {value}</div>
                <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 2 }}>{label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Feature cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 20, marginBottom: 32 }}>
          {/* Feature 1 */}
          <Link href="/post/new" style={{ textDecoration: "none" }}>
            <div style={{ padding: 28, borderRadius: 20, background: BRAND.colors.white, boxShadow: "0 4px 20px rgba(0,0,0,0.07)", cursor: "pointer", borderTop: `5px solid ${BRAND.colors.primary}`, transition: "transform 0.15s, box-shadow 0.15s" }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.transform = "translateY(-3px)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 8px 28px rgba(0,0,0,0.12)"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.transform = ""; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 4px 20px rgba(0,0,0,0.07)"; }}>
              <div style={{ fontSize: 36, marginBottom: 14 }}>📸</div>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 8, margin: "0 0 8px" }}>Crear publicación</h2>
              <p style={{ fontSize: 13, color: BRAND.colors.gray, lineHeight: 1.6, marginBottom: 18, margin: "0 0 18px" }}>
                Texto → Carrusel Instagram + PDF LinkedIn + PPTX. 5 temas visuales, brand kit propio, análisis de tendencias.
              </p>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 18px", borderRadius: 9, background: `linear-gradient(135deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`, color: "#fff", fontSize: 13, fontWeight: 700 }}>
                Nueva publicación →
              </div>
            </div>
          </Link>

          {/* Feature 2 */}
          <Link href="/video/new" style={{ textDecoration: "none" }}>
            <div style={{ padding: 28, borderRadius: 20, background: BRAND.colors.white, boxShadow: "0 4px 20px rgba(0,0,0,0.07)", cursor: "pointer", borderTop: `5px solid ${BRAND.colors.navy}`, transition: "transform 0.15s, box-shadow 0.15s" }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.transform = "translateY(-3px)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 8px 28px rgba(0,0,0,0.12)"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.transform = ""; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 4px 20px rgba(0,0,0,0.07)"; }}>
              <div style={{ fontSize: 36, marginBottom: 14 }}>🎬</div>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 8, margin: "0 0 8px" }}>Editar video</h2>
              <p style={{ fontSize: 13, color: BRAND.colors.gray, lineHeight: 1.6, marginBottom: 18, margin: "0 0 18px" }}>
                Whisper transcribe, Gemini analiza, Remotion renderiza. Subtítulos animados, zoom, B&W, thumbnail con IA.
              </p>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 18px", borderRadius: 9, background: `linear-gradient(135deg, ${BRAND.colors.navy}, #1a1e5e)`, color: "#fff", fontSize: 13, fontWeight: 700 }}>
                Nuevo video →
              </div>
            </div>
          </Link>

          {/* Historial */}
          <Link href="/history" style={{ textDecoration: "none" }}>
            <div style={{ padding: 28, borderRadius: 20, background: BRAND.colors.white, boxShadow: "0 4px 20px rgba(0,0,0,0.07)", cursor: "pointer", borderTop: "5px solid #7C3AED", transition: "transform 0.15s, box-shadow 0.15s" }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.transform = "translateY(-3px)"; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 8px 28px rgba(0,0,0,0.12)"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.transform = ""; (e.currentTarget as HTMLDivElement).style.boxShadow = "0 4px 20px rgba(0,0,0,0.07)"; }}>
              <div style={{ fontSize: 36, marginBottom: 14 }}>📋</div>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 8, margin: "0 0 8px" }}>Historial</h2>
              <p style={{ fontSize: 13, color: BRAND.colors.gray, lineHeight: 1.6, marginBottom: 18, margin: "0 0 18px" }}>
                {stats.total > 0
                  ? `${stats.total} publicacion${stats.total > 1 ? "es" : ""} generada${stats.total > 1 ? "s" : ""} · ${stats.slides} slides en total. Buscá, descargá CSV o eliminá entradas.`
                  : "Todavía no generaste nada. Acá aparecerá tu historial de publicaciones."}
              </p>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 18px", borderRadius: 9, background: "linear-gradient(135deg, #5B21B6, #7C3AED)", color: "#fff", fontSize: 13, fontWeight: 700 }}>
                Ver historial →
              </div>
            </div>
          </Link>
        </div>

        {/* Última generación */}
        {stats.last && (
          <div style={{ background: BRAND.colors.white, borderRadius: 16, padding: 24, boxShadow: "0 2px 12px rgba(0,0,0,0.06)" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 14 }}>
              Última publicación generada
            </div>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
              <div style={{ fontSize: 28, flexShrink: 0 }}>{THEME_EMOJI[stats.last.themeId] ?? "🟠"}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: BRAND.colors.dark, marginBottom: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {stats.last.textSnippet}
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                  <span style={{ fontSize: 12, color: BRAND.colors.gray }}>{PLATFORM_LABEL[stats.last.platform] ?? stats.last.platform}</span>
                  <span style={{ fontSize: 12, color: BRAND.colors.gray }}>·</span>
                  <span style={{ fontSize: 12, color: BRAND.colors.gray }}>{stats.last.slidesCount} slides</span>
                  <span style={{ fontSize: 12, color: BRAND.colors.gray }}>·</span>
                  <span style={{ fontSize: 12, color: BRAND.colors.gray }}>
                    {new Date(stats.last.timestamp).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })}
                  </span>
                </div>
                <p style={{ fontSize: 13, color: BRAND.colors.dark, lineHeight: 1.5, margin: 0, maxHeight: 60, overflow: "hidden" }}>
                  {stats.last.caption}
                </p>
              </div>
              <Link href="/post/new" style={{ flexShrink: 0, padding: "8px 14px", borderRadius: 9, background: `${BRAND.colors.primary}15`, color: BRAND.colors.primaryDark, fontSize: 12, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap" }}>
                Nueva →
              </Link>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
