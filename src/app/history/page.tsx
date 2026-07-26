"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import type { HistoryEntry } from "@/app/api/history/route";
import type { VideoHistoryEntry } from "@/app/api/video/history/route";

function exportCSV(entries: HistoryEntry[]) {
  const header = ["Fecha", "Plataforma", "Objetivo", "Tono", "Tema", "BrandKit", "Texto", "Slides", "Caption", "Hashtags"];
  const rows = entries.map((e) => [
    new Date(e.timestamp).toLocaleString("es-AR"),
    e.platform,
    e.objective,
    e.tone,
    e.themeId,
    `"${(e.brandKitName ?? "").replace(/"/g, '""')}"`,
    `"${e.textSnippet.replace(/"/g, '""')}"`,
    String(e.slidesCount),
    `"${e.caption.replace(/"/g, '""')}"`,
    `"${e.hashtags.join(" ")}"`,
  ]);
  const csv = [header, ...rows].map((r) => r.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `historial-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PLATFORM_LABELS: Record<string, string> = {
  instagram: "📸 Instagram",
  linkedin: "💼 LinkedIn",
  both: "✨ Ambos",
};

const OBJECTIVE_LABELS: Record<string, string> = {
  virality: "🚀 Viralidad",
  educational: "📚 Educativo",
  promotional: "💡 Promocional",
  inspirational: "✨ Inspiracional",
};

const THEME_EMOJIS: Record<string, string> = {
  allaideas: "🟠",
  dark: "🟣",
  light: "🔵",
  bold: "🟢",
  minimal: "⚫",
};

const OBJECTIVE_VIDEO_LABELS: Record<string, string> = {
  virality: "🚀 Viralidad",
  educational: "📚 Educativo",
  promotional: "💡 Promocional",
  inspirational: "✨ Inspiracional",
};

const FORMAT_LABELS: Record<string, string> = {
  "9:16": "📱 9:16 Vertical",
  "16:9": "🖥 16:9 Horizontal",
  both: "✨ Ambos",
};

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default function HistoryPage() {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState<string>("");
  const [expanded, setExpanded] = useState<string | null>(null);

  // Historial de videos
  const [videoEntries, setVideoEntries] = useState<VideoHistoryEntry[]>([]);
  const [videoLoading, setVideoLoading] = useState(true);

  useEffect(() => {
    fetch("/api/history")
      .then((r) => r.json())
      .then((data) => { setEntries(data); setLoading(false); })
      .catch(() => setLoading(false));
    fetch("/api/video/history")
      .then((r) => r.json())
      .then((data) => { setVideoEntries(data); setVideoLoading(false); })
      .catch(() => setVideoLoading(false));
  }, []);

  async function handleDelete(id: string) {
    if (!confirm("¿Eliminar esta entrada del historial?")) return;
    await fetch(`/api/history?id=${id}`, { method: "DELETE" });
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }

  async function handleDeleteVideo(id: string) {
    if (!confirm("¿Eliminar esta entrada del historial de video?")) return;
    await fetch(`/api/video/history?id=${id}`, { method: "DELETE" });
    setVideoEntries((prev) => prev.filter((e) => e.id !== id));
  }

  // Lista única de brand kits presentes en el historial
  const brandKitOptions = Array.from(
    new Set(entries.map((e) => e.brandKitName).filter((b): b is string => !!b))
  ).sort();

  const filtered = entries.filter((e) => {
    if (brandFilter === "__none__") {
      if (e.brandKitName) return false;
    } else if (brandFilter) {
      if (e.brandKitName !== brandFilter) return false;
    }
    if (filter.trim()) {
      const q = filter.toLowerCase();
      return (
        e.textSnippet.toLowerCase().includes(q) ||
        e.caption.toLowerCase().includes(q) ||
        e.platform.includes(q)
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen" style={{ background: BRAND.colors.lightGray, fontFamily: `${BRAND.fonts.body}, sans-serif` }}>
      {/* Header */}
      <header style={{ background: BRAND.colors.white, borderBottom: `3px solid ${BRAND.colors.primary}`, padding: "16px 32px", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 8, height: 32, background: `linear-gradient(180deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`, borderRadius: 4 }} />
        <span style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy }}>All Aideas</span>
        <span style={{ color: BRAND.colors.gray, margin: "0 8px" }}>·</span>
        <span style={{ fontSize: 16, color: BRAND.colors.dark }}>Historial de generaciones</span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>
          {entries.length > 0 && (
            <button
              onClick={() => exportCSV(filtered)}
              title="Descarga el historial como archivo CSV para Excel o Google Sheets"
              style={{ padding: "6px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, border: `1px solid ${BRAND.colors.primary}`, background: BRAND.colors.white, color: BRAND.colors.primaryDark, cursor: "pointer" }}>
              📥 Exportar CSV
            </button>
          )}
          <Link href="/" style={{ fontSize: 13, color: BRAND.colors.gray, textDecoration: "none" }}>← Inicio</Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto p-8">
        {/* Stats */}
        <div style={{ display: "flex", gap: 16, marginBottom: 24, flexWrap: "wrap" }}>
          {[
            { label: "Total generaciones", value: entries.length, color: BRAND.colors.navy },
            { label: "Slides generados", value: entries.reduce((a, e) => a + e.slidesCount, 0), color: BRAND.colors.primary },
            { label: "Filtrados", value: filtered.length, color: BRAND.colors.gray },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ background: BRAND.colors.white, borderRadius: 12, padding: "16px 24px", boxShadow: "0 2px 8px rgba(0,0,0,0.06)", flex: "1 1 150px" }}>
              <div style={{ fontSize: 28, fontWeight: 900, color }}>{value}</div>
              <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 2 }}>{label}</div>
            </div>
          ))}
        </div>

        {/* Search + brand filter */}
        <div style={{ marginBottom: 20, display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Buscar por texto, caption o plataforma..."
            style={{
              flex: "1 1 280px", padding: "12px 16px", borderRadius: 10, fontSize: 14,
              border: `2px solid ${BRAND.colors.lightGray}`, outline: "none", boxSizing: "border-box",
            }}
            onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
            onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
          />
          {(brandKitOptions.length > 0 || entries.some((e) => !e.brandKitName)) && (
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              title="Filtrar historial por cliente / brand kit"
              style={{
                padding: "12px 16px", borderRadius: 10, fontSize: 14, minWidth: 200,
                border: `2px solid ${BRAND.colors.lightGray}`, outline: "none", background: BRAND.colors.white, cursor: "pointer",
              }}>
              <option value="">🎨 Todos los clientes</option>
              <option value="__none__">— Sin brand kit —</option>
              {brandKitOptions.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          )}
        </div>

        {/* Table */}
        {loading ? (
          <div style={{ textAlign: "center", padding: 48, color: BRAND.colors.gray, fontSize: 16 }}>
            ⏳ Cargando historial...
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: 48, background: BRAND.colors.white, borderRadius: 16, color: BRAND.colors.gray }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>📭</div>
            <div style={{ fontSize: 18, fontWeight: 600 }}>
              {entries.length === 0 ? "Todavía no generaste nada" : "Sin resultados para esta búsqueda"}
            </div>
            {entries.length === 0 && (
              <div style={{ marginTop: 8, fontSize: 14 }}>
                <a href="/post/new" style={{ color: BRAND.colors.primary, textDecoration: "none", fontWeight: 600 }}>
                  Crear tu primer carrusel →
                </a>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filtered.map((entry) => (
              <div key={entry.id} style={{ background: BRAND.colors.white, borderRadius: 12, boxShadow: "0 2px 8px rgba(0,0,0,0.06)", overflow: "hidden" }}>
                {/* Row header */}
                <div
                  onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}
                  style={{ padding: "14px 20px", display: "flex", alignItems: "center", gap: 14, cursor: "pointer" }}>
                  {/* Tema emoji */}
                  <span style={{ fontSize: 20, flexShrink: 0 }}>{THEME_EMOJIS[entry.themeId] ?? "🟠"}</span>

                  {/* Fecha */}
                  <div style={{ flexShrink: 0, minWidth: 130 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray }}>
                      {new Date(entry.timestamp).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })}
                    </div>
                    <div style={{ fontSize: 11, color: BRAND.colors.gray }}>
                      {new Date(entry.timestamp).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>

                  {/* Texto snippet */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.dark, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {entry.textSnippet}
                    </div>
                    <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 2 }}>
                      {PLATFORM_LABELS[entry.platform] ?? entry.platform} · {OBJECTIVE_LABELS[entry.objective] ?? entry.objective}
                    </div>
                  </div>

                  {/* Brand kit chip */}
                  {entry.brandKitName && (
                    <div
                      title={`Brand kit: ${entry.brandKitName}`}
                      style={{ flexShrink: 0, padding: "4px 10px", borderRadius: 20, background: `${BRAND.colors.navy}12`, color: BRAND.colors.navy, fontSize: 11, fontWeight: 700, maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      🎨 {entry.brandKitName}
                    </div>
                  )}

                  {/* Slides badge */}
                  <div style={{ flexShrink: 0, padding: "4px 10px", borderRadius: 20, background: `${BRAND.colors.primary}15`, color: BRAND.colors.primaryDark, fontSize: 12, fontWeight: 700 }}>
                    {entry.slidesCount} slides
                  </div>

                  {/* Expand chevron */}
                  <span style={{ fontSize: 14, color: BRAND.colors.gray, flexShrink: 0 }}>
                    {expanded === entry.id ? "▲" : "▼"}
                  </span>
                </div>

                {/* Expanded content */}
                {expanded === entry.id && (
                  <div style={{ padding: "0 20px 16px", borderTop: `1px solid ${BRAND.colors.lightGray}` }}>
                    {/* Caption */}
                    <div style={{ marginTop: 14 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>Caption generado</div>
                      <p style={{ fontSize: 13, color: BRAND.colors.dark, lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap" }}>{entry.caption}</p>
                    </div>

                    {/* Hashtags */}
                    {entry.hashtags.length > 0 && (
                      <div style={{ marginTop: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Hashtags</div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {entry.hashtags.map((h, i) => (
                            <span key={i} onClick={() => navigator.clipboard.writeText(h)}
                              style={{ padding: "3px 10px", borderRadius: 20, background: `${BRAND.colors.primary}15`, color: BRAND.colors.primaryDark, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                              title="Click para copiar">
                              {h}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Actions */}
                    <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <a
                        href={`/post/new?template=${entry.id}`}
                        title="Carga el formulario con todos los datos de esta publicación (texto, plataforma, tono, brand kit...) para regenerar o ajustar"
                        style={{ padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 700, border: "none", background: BRAND.colors.primary, color: BRAND.colors.white, textDecoration: "none", cursor: "pointer" }}>
                        ↻ Usar como plantilla
                      </a>
                      <a
                        href={`/post/new`}
                        style={{ padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: `1px solid ${BRAND.colors.primary}`, background: BRAND.colors.white, color: BRAND.colors.primaryDark, textDecoration: "none", cursor: "pointer" }}>
                        ✨ Nueva generación
                      </a>
                      <button
                        onClick={() => handleDelete(entry.id)}
                        style={{ padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: "1px solid #FECACA", background: "#FEF2F2", color: "#DC2626", cursor: "pointer" }}>
                        🗑 Eliminar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {/* ─── Historial de Videos ─────────────────────────────────────── */}
        <div style={{ marginTop: 48 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: BRAND.colors.navy, margin: 0 }}>
              🎬 Historial de Videos Exportados
            </h2>
            <a href="/video/new" style={{ fontSize: 13, color: BRAND.colors.primary, textDecoration: "none", fontWeight: 600 }}>
              + Nuevo video →
            </a>
          </div>

          {videoLoading ? (
            <div style={{ textAlign: "center", padding: 32, color: BRAND.colors.gray }}>⏳ Cargando...</div>
          ) : videoEntries.length === 0 ? (
            <div style={{ textAlign: "center", padding: 32, background: BRAND.colors.white, borderRadius: 16, color: BRAND.colors.gray }}>
              <div style={{ fontSize: 40, marginBottom: 8 }}>📹</div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>Todavía no exportaste ningún video</div>
              <div style={{ marginTop: 8, fontSize: 13 }}>
                <a href="/video/new" style={{ color: BRAND.colors.primary, textDecoration: "none", fontWeight: 600 }}>
                  Crear tu primer video →
                </a>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {videoEntries.map((entry) => (
                <div key={entry.id} style={{ background: BRAND.colors.white, borderRadius: 12, padding: "14px 20px", boxShadow: "0 2px 8px rgba(0,0,0,0.06)", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 22, flexShrink: 0 }}>🎬</span>

                  {/* Fecha */}
                  <div style={{ flexShrink: 0, minWidth: 120 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.gray }}>
                      {new Date(entry.timestamp).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })}
                    </div>
                    <div style={{ fontSize: 11, color: BRAND.colors.gray }}>
                      {new Date(entry.timestamp).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>

                  {/* Título */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: BRAND.colors.dark, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {entry.title}
                    </div>
                    <div style={{ fontSize: 12, color: BRAND.colors.gray, marginTop: 2 }}>
                      {entry.filename}
                    </div>
                  </div>

                  {/* Duración */}
                  <div style={{ flexShrink: 0, padding: "4px 10px", borderRadius: 20, background: `${BRAND.colors.navy}12`, color: BRAND.colors.navy, fontSize: 12, fontWeight: 700 }}>
                    ⏱ {fmtDuration(entry.durationSec)}
                  </div>

                  {/* Formato */}
                  <div style={{ flexShrink: 0, padding: "4px 10px", borderRadius: 20, background: `${BRAND.colors.primary}15`, color: BRAND.colors.primaryDark, fontSize: 12, fontWeight: 700 }}>
                    {FORMAT_LABELS[entry.format] ?? entry.format}
                  </div>

                  {/* Objetivo */}
                  <div style={{ flexShrink: 0, fontSize: 12, color: BRAND.colors.gray }}>
                    {OBJECTIVE_VIDEO_LABELS[entry.objective] ?? entry.objective}
                  </div>

                  {/* Eliminar */}
                  <button
                    onClick={() => handleDeleteVideo(entry.id)}
                    title="Eliminar esta entrada del historial"
                    style={{ flexShrink: 0, padding: "5px 12px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: "1px solid #FECACA", background: "#FEF2F2", color: "#DC2626", cursor: "pointer" }}>
                    🗑
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
