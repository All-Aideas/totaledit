"use client";

import { useState, useEffect } from "react";
import { BRAND } from "@/lib/brand";
import type { HistoryEntry } from "@/app/api/history/route";

function exportCSV(entries: HistoryEntry[]) {
  const header = ["Fecha", "Plataforma", "Objetivo", "Tono", "Tema", "Texto", "Slides", "Caption", "Hashtags"];
  const rows = entries.map((e) => [
    new Date(e.timestamp).toLocaleString("es-AR"),
    e.platform,
    e.objective,
    e.tone,
    e.themeId,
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

export default function HistoryPage() {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/history")
      .then((r) => r.json())
      .then((data) => { setEntries(data); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  async function handleDelete(id: string) {
    if (!confirm("¿Eliminar esta entrada del historial?")) return;
    await fetch(`/api/history?id=${id}`, { method: "DELETE" });
    setEntries((prev) => prev.filter((e) => e.id !== id));
  }

  const filtered = filter.trim()
    ? entries.filter((e) =>
        e.textSnippet.toLowerCase().includes(filter.toLowerCase()) ||
        e.caption.toLowerCase().includes(filter.toLowerCase()) ||
        e.platform.includes(filter.toLowerCase())
      )
    : entries;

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
          <a href="/" style={{ fontSize: 13, color: BRAND.colors.gray, textDecoration: "none" }}>← Inicio</a>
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

        {/* Search */}
        <div style={{ marginBottom: 20 }}>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Buscar por texto, caption o plataforma..."
            style={{
              width: "100%", padding: "12px 16px", borderRadius: 10, fontSize: 14,
              border: `2px solid ${BRAND.colors.lightGray}`, outline: "none", boxSizing: "border-box",
            }}
            onFocus={(e) => (e.target.style.borderColor = BRAND.colors.primary)}
            onBlur={(e) => (e.target.style.borderColor = BRAND.colors.lightGray)}
          />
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
                    <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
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
      </div>
    </div>
  );
}
