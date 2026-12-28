// ─── Zoom y transiciones del panel de arriba ─────────────────────────────────
// Funciones puras: del tiempo salen los estilos. Las comparten preview y export.

import type { CamaraImagen, TopVisual, Transicion, VideoForm } from "./video-types";

export const CAMARAS: CamaraImagen[] = ["quieta", "acercar", "alejar", "recorrer", "detalle"];
export const TRANSICIONES: Transicion[] = ["corte", "fundido", "zoom", "deslizar", "giro3d"];
export const TRANSICION_SEC = 0.45;

const lim = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const suave = (x: number) => { const t = lim(x); return t * t * (3 - 2 * t); };
const sale = (x: number) => 1 - (1 - lim(x)) ** 3;

/** Sin elección a mano se alternan: nunca dos imágenes seguidas con el mismo movimiento. */
export function camaraDe(v: Pick<TopVisual, "camara">, indice: number): CamaraImagen {
  return v.camara ?? (["acercar", "recorrer", "detalle", "alejar"] as const)[((indice % 4) + 4) % 4];
}

/**
 * Transform de la imagen. `u` va de 0 a 1 a lo largo del segmento e `intensidad`
 * es el zoom máximo del form (1-1,3). El borde nunca se ve: el corrimiento está
 * atado a cuánto sobra de imagen con ese zoom.
 */
export function camaraImagen(c: CamaraImagen, u: number, intensidad: number, foco = { x: 50, y: 50 }): { transform: string; transformOrigin: string } {
  const z = Math.max(1, intensidad);
  const origen = `${foco.x}% ${foco.y}%`;
  switch (c) {
    case "quieta": return { transform: "none", transformOrigin: origen };
    case "acercar": return { transform: `scale(${(1 + (z - 1) * suave(u)).toFixed(4)})`, transformOrigin: origen };
    case "alejar": return { transform: `scale(${(z - (z - 1) * suave(u)).toFixed(4)})`, transformOrigin: origen };
    case "recorrer": {
      const s = Math.max(1.12, z);
      const margen = ((s - 1) / s) * 50;
      return { transform: `scale(${s.toFixed(4)}) translateX(${(margen * (1 - 2 * suave(u))).toFixed(3)}%)`, transformOrigin: "50% 50%" };
    }
    case "detalle": {
      // Primero se entiende la imagen entera; después se mete en el detalle.
      const s = 1 + (0.55 + (z - 1) * 3.2) * suave((u - 0.28) / 0.42);
      return { transform: `scale(${s.toFixed(4)})`, transformOrigin: origen };
    }
  }
}

/** Qué transición corresponde al segmento `indice`. */
export function transicionDe(visuals: TopVisual[], indice: number, form: Pick<VideoForm, "transiciones">): Transicion {
  const v = visuals[indice], prev = visuals[indice - 1];
  if (!v || !prev || v.atSec - (prev.atSec + prev.durationSec) > 0.1) return "corte";
  if (v.transicion) return v.transicion;
  const g = form.transiciones ?? "mezcla";
  if (g !== "mezcla") return g;
  // Entre dos imágenes o videos, casi siempre zoom de una hacia la otra.
  const esMedia = (x: TopVisual) => !!(x.videoUrl || x.imageUrl || x.assetId);
  if (esMedia(v) && esMedia(prev)) return (["zoom", "zoom", "giro3d", "zoom", "deslizar"] as const)[indice % 5];
  return (["zoom", "deslizar", "fundido"] as const)[indice % 3];
}

export interface Capa { transform: string; opacity: number; transformOrigin?: string }

/**
 * Estilo de la imagen que se va y de la que llega. `p` va de 0 a 1 durante la
 * transición; en 1 la que llega queda exacta, sin escala ni corrimiento.
 */
export function capasTransicion(t: Transicion, p: number, focoSaliente = { x: 50, y: 50 }): { sale: Capa; entra: Capa } {
  const q = lim(p);
  switch (t) {
    case "corte": return { sale: { transform: "none", opacity: 0 }, entra: { transform: "none", opacity: 1 } };
    case "fundido": return { sale: { transform: "none", opacity: 1 }, entra: { transform: "none", opacity: suave(q) } };
    case "zoom": {
      // Se atraviesa la imagen vieja por su foco y aparece la nueva, que llega de lejos.
      const e = sale(q);
      return {
        sale: { transform: `scale(${(1 + 2.1 * q * q).toFixed(4)})`, opacity: 1 - suave((q - 0.3) / 0.55), transformOrigin: `${focoSaliente.x}% ${focoSaliente.y}%` },
        entra: { transform: `scale(${(0.72 + 0.28 * e).toFixed(4)})`, opacity: suave((q - 0.12) / 0.45) },
      };
    }
    case "deslizar": { const e = sale(q); return { sale: { transform: `translateX(${(-100 * e).toFixed(2)}%)`, opacity: 1 }, entra: { transform: `translateX(${(100 * (1 - e)).toFixed(2)}%)`, opacity: 1 } }; }
    case "giro3d": {
      // Cubo que gira: las dos caras comparten el eje del medio.
      const a = suave(q) * 90;
      return {
        sale: { transform: `perspective(1800px) translateZ(-540px) rotateY(${(-a).toFixed(2)}deg) translateZ(540px)`, opacity: a < 89.9 ? 1 : 0 },
        entra: { transform: `perspective(1800px) translateZ(-540px) rotateY(${(90 - a).toFixed(2)}deg) translateZ(540px)`, opacity: 1 },
      };
    }
  }
}
