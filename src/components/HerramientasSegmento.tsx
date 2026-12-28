"use client";

import { useState } from "react";
import { BRAND } from "@/lib/brand";
import type { FuenteBusqueda, Hallazgo } from "@/lib/busqueda";
import { ANIMACIONES, PLANTILLAS_3D, validarEscena, type Animacion, type Escena } from "@/lib/escena3d";
import { CAMARAS, TRANSICIONES } from "@/lib/movimiento";
import type { CamaraImagen, TopVisual, Transicion } from "@/lib/video-types";
import { Galeria } from "./AsistentePanel";

const caja: React.CSSProperties = { padding: "5px 8px", fontSize: 12, borderRadius: 6, border: `1px solid ${BRAND.colors.lightGray}`, color: BRAND.colors.dark, background: BRAND.colors.white };
const boton: React.CSSProperties = { ...caja, fontWeight: 700, cursor: "pointer", borderColor: BRAND.colors.primary, color: BRAND.colors.primaryDark };

/** Buscar en internet para ESTE segmento y elegir entre varias opciones. */
export function BuscadorSegmento({ visual, sugerida, onElegir }: { visual: TopVisual; sugerida: string; onElegir: (h: Hallazgo) => void }) {
  const [consulta, setConsulta] = useState(visual.query ?? sugerida);
  const [estado, setEstado] = useState<{ cargando?: FuenteBusqueda; hallazgos?: Hallazgo[]; error?: string }>({});
  const buscar = async (fuente: FuenteBusqueda) => {
    if (!consulta.trim()) return;
    setEstado({ cargando: fuente });
    try {
      const res = await fetch("/api/video/buscar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ consulta, fuente }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setEstado({ hallazgos: d.hallazgos, error: d.hallazgos.length === 0 ? `No encontré nada. ${d.motivos.join(" · ")}` : undefined });
    } catch (e) { setEstado({ error: `BuscadorSegmento → buscar: ${String(e)}` }); }
  };
  return (
    <div data-qa="buscador" style={{ marginBottom: 8, padding: 8, borderRadius: 8, background: `${BRAND.colors.primary}10` }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        <input value={consulta} aria-label="Qué buscar" onChange={(e) => setConsulta(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void buscar("video"); }} placeholder="Qué buscar, en castellano o inglés" style={{ ...caja, flex: "1 1 160px", fontSize: 13 }} />
        {([["video", "🎬 Videos"], ["foto", "🌄 Fotos"], ["gif", "🎞 GIF"], ["wiki", "🔬 Ciencia"]] as const).map(([f, l]) => (
          <button type="button" key={f} disabled={!!estado.cargando} onClick={() => void buscar(f)} style={boton}>{estado.cargando === f ? "Buscando…" : l}</button>
        ))}
      </div>
      {estado.error && <div style={{ marginTop: 6, fontSize: 12, color: "#b3261e" }}>{estado.error}</div>}
      {estado.hallazgos && estado.hallazgos.length > 0 && <div style={{ marginTop: 8 }}><Galeria hallazgos={estado.hallazgos} actual={visual} onElegir={onElegir} /></div>}
    </div>
  );
}

const NOMBRE_CAMARA: Record<CamaraImagen, string> = { quieta: "Quieta", acercar: "Acercar", alejar: "Alejar", recorrer: "Recorrer", detalle: "Meterse en un detalle" };
const NOMBRE_TRANSICION: Record<Transicion, string> = { corte: "Corte seco", fundido: "Fundido", zoom: "Zoom a la otra imagen", deslizar: "Deslizar", giro3d: "Cubo 3D" };

/** Zoom de la imagen y cómo entra el segmento. */
export function MovimientoSegmento({ visual, esImagen, primero, onChange }: { visual: TopVisual; esImagen: boolean; primero: boolean; onChange: (p: Partial<TopVisual>) => void }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 6, fontSize: 11, color: BRAND.colors.gray }}>
      {esImagen && (
        <label>zoom{" "}
          <select value={visual.camara ?? ""} onChange={(e) => onChange({ camara: (e.target.value || undefined) as CamaraImagen | undefined })} style={caja}>
            <option value="">Automático</option>
            {CAMARAS.map((c) => <option key={c} value={c}>{NOMBRE_CAMARA[c]}</option>)}
          </select>
        </label>
      )}
      {!primero && (
        <label>entra con{" "}
          <select value={visual.transicion ?? ""} onChange={(e) => onChange({ transicion: (e.target.value || undefined) as Transicion | undefined })} style={caja}>
            <option value="">Automático</option>
            {TRANSICIONES.map((c) => <option key={c} value={c}>{NOMBRE_TRANSICION[c]}</option>)}
          </select>
        </label>
      )}
      {esImagen && <span>Tocá la miniatura donde querés que vaya el zoom.</span>}
    </div>
  );
}

/** Editor de la animación 3D: plantilla, controles y el "código" (JSON) a la vista. */
export function EditorEscena({ valor, onChange }: { valor: Escena; onChange: (e: Escena) => void }) {
  const [codigo, setCodigo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cambiarObjeto = (i: number, p: Partial<Escena["objetos"][number]>) => onChange({ ...valor, objetos: valor.objetos.map((o, k) => (k === i ? { ...o, ...p } : o)) });
  const guardar = () => {
    try {
      const v = validarEscena(JSON.parse(codigo ?? ""));
      if (!v.ok) { setError(v.motivo); return; }
      onChange(v.valor);
      setError(v.avisos.length ? v.avisos.join(" · ") : null);
      setCodigo(v.avisos.length ? JSON.stringify(v.valor, null, 1) : null);
    } catch (e) { setError(`El texto no es JSON válido: ${e instanceof Error ? e.message : e}`); }
  };
  return (
    <div data-qa="editor-escena" style={{ marginBottom: 8, padding: 8, borderRadius: 8, background: `${BRAND.colors.primary}10`, fontSize: 11, color: BRAND.colors.gray }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <select aria-label="Plantilla 3D" value="" onChange={(e) => { const p = PLANTILLAS_3D[e.target.value]; if (p) { onChange({ ...p.escena, etiqueta: valor.etiqueta }); setCodigo(null); setError(null); } }} style={boton}>
          <option value="">🧊 Cambiar por…</option>
          {Object.entries(PLANTILLAS_3D).map(([k, p]) => <option key={k} value={k}>{p.nombre}</option>)}
        </select>
        <input aria-label="Texto sobre la animación" value={valor.etiqueta ?? ""} maxLength={48} placeholder="Texto arriba (opcional)" onChange={(e) => onChange({ ...valor, etiqueta: e.target.value || undefined })} style={{ ...caja, flex: "1 1 130px" }} />
        <button type="button" onClick={() => { setCodigo(codigo === null ? JSON.stringify(valor, null, 1) : null); setError(null); }} style={boton}>{codigo === null ? "Ver código" : "Cerrar código"}</button>
      </div>
      {codigo === null ? valor.objetos.map((o, i) => (
        <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 6 }}>
          <span style={{ minWidth: 62 }}>{o.cantidad > 1 ? `${o.cantidad} × ` : ""}{o.forma}</span>
          <input type="color" aria-label={`Color de ${o.forma}`} value={o.color.startsWith("#") ? o.color : o.color === "blanco" ? "#f4f7fb" : o.color === "secundario" ? BRAND.colors.primaryDark : BRAND.colors.primary} onChange={(e) => cambiarObjeto(i, { color: e.target.value })} style={{ width: 34, height: 26, padding: 0, border: "none", background: "none", cursor: "pointer" }} />
          <select aria-label={`Movimiento de ${o.forma}`} value={o.animacion} onChange={(e) => cambiarObjeto(i, { animacion: e.target.value as Animacion })} style={caja}>{ANIMACIONES.map((a) => <option key={a}>{a}</option>)}</select>
          <label style={{ display: "flex", alignItems: "center", gap: 4 }}>velocidad<input type="range" min={0} max={3} step={0.1} value={o.velocidad} onChange={(e) => cambiarObjeto(i, { velocidad: +e.target.value })} style={{ width: 84, accentColor: BRAND.colors.primary }} /></label>
        </div>
      )) : (
        <>
          <textarea aria-label="Código de la escena" value={codigo} spellCheck={false} onChange={(e) => setCodigo(e.target.value)} style={{ width: "100%", height: 220, marginTop: 8, padding: 10, fontSize: 12, lineHeight: 1.45, fontFamily: "ui-monospace, Consolas, monospace", borderRadius: 8, border: `1px solid ${BRAND.colors.gray}`, background: "#0E1319", color: "#E4EAF2", resize: "vertical" }} />
          <button type="button" onClick={guardar} style={{ ...boton, marginTop: 6, background: BRAND.colors.primary, color: "#fff" }}>Aplicar código</button>
        </>
      )}
      {error && <div style={{ marginTop: 6, fontSize: 12, color: "#b3261e" }}>{error}</div>}
    </div>
  );
}
