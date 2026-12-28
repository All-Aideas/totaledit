"use client";

import { BRAND } from "@/lib/brand";
import { EFECTOS, NIVEL_MAX, NOMBRE_EFECTO, nivelesDe, todos, type Acabado } from "@/lib/acabado";

const TONOS = [["Fuerte", 1.6], ["Normal", 1], ["Suave", 0.5], ["Sin efectos", 0]] as const;

/** Los efectos de imagen: un botón para todos y un control para cada uno. */
export function AcabadoPanel({ valor, onChange }: { valor?: Acabado; onChange: (a: Acabado) => void }) {
  const n = nivelesDe(valor);
  const prendidos = EFECTOS.filter((e) => n[e] > 0).length;
  return (
    <div data-qa="acabado" style={{ marginTop: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.dark }}>Efectos de imagen <span style={{ fontWeight: 500, color: BRAND.colors.gray }}>· {prendidos} de {EFECTOS.length}</span></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
        {TONOS.map(([nombre, v]) => {
          const activo = EFECTOS.every((e) => n[e] === v);
          return <button type="button" key={nombre} aria-pressed={activo} onClick={() => onChange(todos(v))} style={{ padding: "8px 13px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1.5px solid ${activo ? BRAND.colors.primary : BRAND.colors.lightGray}`, background: activo ? BRAND.colors.primary : BRAND.colors.white, color: activo ? BRAND.colors.white : BRAND.colors.dark }}>{nombre}</button>;
        })}
      </div>
      <details style={{ marginTop: 8 }}>
        <summary style={{ fontSize: 12, fontWeight: 700, color: BRAND.colors.primaryDark, cursor: "pointer" }}>Ajustar uno por uno</summary>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "6px 18px", marginTop: 8 }}>
          {EFECTOS.map((e) => (
            <label key={e} style={{ fontSize: 12, color: n[e] > 0 ? BRAND.colors.dark : BRAND.colors.gray }}>
              {NOMBRE_EFECTO[e]}{n[e] === 0 ? " (apagado)" : ""}
              <input type="range" aria-label={NOMBRE_EFECTO[e]} min={0} max={NIVEL_MAX} step={0.1} value={n[e]} onChange={(ev) => onChange({ ...n, [e]: +ev.target.value })} style={{ display: "block", width: "100%", accentColor: BRAND.colors.primary }} />
            </label>
          ))}
        </div>
      </details>
      <div style={{ fontSize: 11, color: BRAND.colors.gray, marginTop: 5 }}>Van todos en las animaciones 3D. El resplandor, los tonos ACES y la corrección de color también en los videos y fotos de arriba. Tu cara no se toca.</div>
    </div>
  );
}
