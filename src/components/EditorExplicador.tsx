"use client";

import { BRAND } from "@/lib/brand";
import { LIMITES } from "@/lib/explicadores";
import type { Explicador, TipoExplicador } from "@/lib/video-types";

const TIPOS: { v: TipoExplicador; l: string }[] = [
  { v: "dato", l: "🔢 Dato con número" },
  { v: "comparacion", l: "⚖️ Comparación" },
  { v: "proceso", l: "🪜 Pasos" },
  { v: "definicion", l: "📖 Definición" },
  { v: "sincronizacion", l: "✨ Se sincroniza" },
];

/** Cambia de plantilla conservando los textos que se puedan aprovechar. */
export function convertirExplicador(e: Explicador, tipo: TipoExplicador): Explicador {
  if (e.tipo === tipo) return e;
  const [a = "", b = ""] =
    e.tipo === "dato" ? [e.etiqueta] : e.tipo === "comparacion" ? [e.a, e.b] : e.tipo === "proceso" ? e.pasos : e.tipo === "definicion" ? [e.concepto, e.texto] : [e.antes, e.despues];
  switch (tipo) {
    case "dato": return { tipo, valor: 0, unidad: "%", etiqueta: a };
    case "comparacion": return { tipo, a: a.slice(0, LIMITES.lado), b: b.slice(0, LIMITES.lado) };
    case "proceso": return { tipo, pasos: [a.slice(0, LIMITES.paso), b.slice(0, LIMITES.paso)] };
    case "definicion": return { tipo, concepto: a.slice(0, LIMITES.concepto), texto: b || a };
    case "sincronizacion": return { tipo, antes: a || "Cada uno a su ritmo", despues: b || "Todos sincronizados" };
  }
}

export function EditorExplicador({ valor, onChange }: { valor: Explicador; onChange: (e: Explicador) => void }) {
  const campo = (nombre: string, texto: string, max: number, set: (s: string) => void) => (
    <label key={nombre} style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 10, color: BRAND.colors.gray, flex: "1 1 130px" }}>
      {nombre}
      <input value={texto} maxLength={max} onChange={(e) => set(e.target.value)} style={{ padding: "5px 8px", fontSize: 12, borderRadius: 6, border: `1px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.dark }} />
    </label>
  );
  const v = valor;
  return (
    <div data-qa="editor-explicador" style={{ marginTop: 6, padding: 8, borderRadius: 8, background: `${BRAND.colors.primary}12`, border: `1px solid ${BRAND.colors.primary}55` }}>
      <select aria-label="Plantilla de la tarjeta" value={v.tipo} onChange={(e) => onChange(convertirExplicador(v, e.target.value as TipoExplicador))} style={{ padding: "4px 6px", fontSize: 12, borderRadius: 6, border: `1px solid ${BRAND.colors.primary}`, background: BRAND.colors.white, color: BRAND.colors.primaryDark, fontWeight: 700 }}>
        {TIPOS.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
      </select>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
        {v.tipo === "dato" && [
          <label key="n" style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 10, color: BRAND.colors.gray, width: 90 }}>
            Número
            <input type="number" value={v.valor} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange({ ...v, valor: n }); }} style={{ padding: "5px 8px", fontSize: 12, borderRadius: 6, border: `1px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.dark }} />
          </label>,
          campo("Unidad", v.unidad, 14, (s) => onChange({ ...v, unidad: s })),
          campo("A qué se refiere", v.etiqueta, LIMITES.etiqueta, (s) => onChange({ ...v, etiqueta: s })),
        ]}
        {v.tipo === "comparacion" && [
          campo("Un lado", v.a, LIMITES.lado, (s) => onChange({ ...v, a: s })),
          campo("El otro", v.b, LIMITES.lado, (s) => onChange({ ...v, b: s })),
        ]}
        {v.tipo === "proceso" && [
          ...v.pasos.map((p, i) => campo(`Paso ${i + 1}`, p, LIMITES.paso, (s) => onChange({ ...v, pasos: v.pasos.map((x, k) => (k === i ? s : x)) }))),
          <div key="mas" style={{ display: "flex", gap: 6, alignItems: "end" }}>
            {v.pasos.length < LIMITES.pasos && <button type="button" onClick={() => onChange({ ...v, pasos: [...v.pasos, ""] })} style={{ fontSize: 11, padding: "5px 8px", borderRadius: 6, border: `1px solid ${BRAND.colors.primary}`, background: BRAND.colors.white, color: BRAND.colors.primaryDark, cursor: "pointer" }}>+ paso</button>}
            {v.pasos.length > 2 && <button type="button" onClick={() => onChange({ ...v, pasos: v.pasos.slice(0, -1) })} style={{ fontSize: 11, padding: "5px 8px", borderRadius: 6, border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.gray, cursor: "pointer" }}>− paso</button>}
          </div>,
        ]}
        {v.tipo === "definicion" && [
          campo("Qué es", v.concepto, LIMITES.concepto, (s) => onChange({ ...v, concepto: s })),
          campo("Explicación", v.texto, LIMITES.texto, (s) => onChange({ ...v, texto: s })),
        ]}
        {v.tipo === "sincronizacion" && [
          campo("Al principio", v.antes, LIMITES.etiqueta, (s) => onChange({ ...v, antes: s })),
          campo("Al final", v.despues, LIMITES.etiqueta, (s) => onChange({ ...v, despues: s })),
        ]}
      </div>
    </div>
  );
}
