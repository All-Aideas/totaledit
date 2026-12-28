// ─── Acabado: los 16 efectos de imagen ───────────────────────────────────────
//
// Cada efecto tiene un nivel: 0 = apagado, 1 = normal, 2 = el máximo. Los dibuja
// src/remotion/video/acabado3d.ts en las escenas 3D. "aces", "resplandor"
// y "color" también se aplican a los videos y fotos buscados (FiltroCine).

export const EFECTOS = ["ruido", "normales", "rugosidad", "oclusion", "sombras", "subsuperficie", "reflejo", "causticas", "borde", "niebla", "resplandor", "aces", "instancias", "pbr", "luz", "color"] as const;
export type Efecto = (typeof EFECTOS)[number];
export type Niveles = Record<Efecto, number>;
export type Acabado = Partial<Niveles>;

export const NOMBRE_EFECTO: Record<Efecto, string> = {
  ruido: "Ruido procedural", normales: "Mapa de normales", rugosidad: "Mapa de rugosidad", oclusion: "Oclusión ambiental",
  sombras: "Sombras suaves", subsuperficie: "Dispersión subsuperficial", reflejo: "Reflexión planar", causticas: "Cáusticas del agua",
  borde: "Luz de borde Fresnel", niebla: "Niebla volumétrica", resplandor: "Resplandor emisivo", aces: "Tonos ACES",
  instancias: "Instancias procedurales", pbr: "Texturas PBR", luz: "Luz volumétrica", color: "Corrección de color",
};
export const NIVEL_MAX = 2;

export function leerNivel(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(NIVEL_MAX, v)) : null;
}
/** Lo que no se tocó va en 1: los videos salen con todos prendidos. */
export function nivelesDe(a?: Acabado | null): Niveles {
  return Object.fromEntries(EFECTOS.map((e) => [e, leerNivel(a?.[e]) ?? 1])) as Niveles;
}
export const todos = (nivel: number): Niveles => Object.fromEntries(EFECTOS.map((e) => [e, nivel])) as Niveles;
export const estaApagado = (n: Niveles): boolean => EFECTOS.every((e) => n[e] === 0);

/** Curva ACES (ajuste de Narkowicz), de 0–1 a 0–1. Es la que se usa en cine. */
export function aces(x: number): number {
  return Math.max(0, Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
}
const aLineal = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const aPantalla = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/**
 * La curva para un video o una foto que YA viene procesado: se aplica a medias y
 * se lleva el blanco a blanco, si no todo queda gris y lavado.
 */
export function tablaAces(nivel: number, pasos = 17): number[] {
  const mezcla = 0.5 * Math.min(NIVEL_MAX, nivel) / 1;
  const blanco = aces(1);
  return Array.from({ length: pasos }, (_, i) => {
    const x = i / (pasos - 1);
    const y = aPantalla(Math.min(1, aces(aLineal(x)) / blanco) * (0.88 + 0.12 * x));
    // Tope de aclarado: una foto con cielo o guardapolvos blancos no se tiene que quemar.
    return +Math.max(0, Math.min(1, x + Math.min(0.015, (y - x) * Math.min(1, mezcla)))).toFixed(4);
  });
}

/**
 * Corrección de color por canal: sombras un poco azules, luces un poco cálidas y
 * más contraste en el medio. Negro y blanco no se mueven.
 */
export function tablaColor(nivel: number, canal: "r" | "g" | "b", pasos = 17): number[] {
  const k = Math.min(NIVEL_MAX, nivel);
  const [sombra, luz] = canal === "r" ? [-0.035, 0.03] : canal === "b" ? [0.045, -0.035] : [0, 0.004];
  return Array.from({ length: pasos }, (_, i) => {
    const x = i / (pasos - 1);
    const ese = x * x * (3 - 2 * x) - x;
    const y = x + k * (0.15 * ese + sombra * 4 * x * (1 - x) ** 2 + luz * 4 * x * x * (1 - x));
    return +Math.max(0, Math.min(1, y)).toFixed(4);
  });
}

// ─── Pedidos hablados ────────────────────────────────────────────────────────

const DICHOS: [RegExp, Efecto][] = [
  [/\bruido\b/, "ruido"], [/\bnormales\b|\brelieve\b/, "normales"], [/rugosidad|\btextura\b/, "rugosidad"], [/oclusion/, "oclusion"],
  [/\bsombras?\b/, "sombras"], [/subsuperfici|traslucid/, "subsuperficie"], [/reflejos?\b|reflexion|\bespejo\b/, "reflejo"], [/causticas?/, "causticas"],
  [/fresnel|luz de borde|contraluz/, "borde"], [/niebla|neblina|\bhumo\b|bruma/, "niebla"], [/resplandor|\bbloom\b|\bbrillos?\b/, "resplandor"], [/\baces\b|mapeo de tonos/, "aces"],
  [/instancias|particulas|\bpolvo\b|piedritas/, "instancias"], [/\bpbr\b|\bmateriales\b/, "pbr"], [/luz volumetrica|haz de luz|rayos de luz/, "luz"], [/correccion de color|colorimetria|etalonaje/, "color"],
];
/** Recibe el texto ya en minúscula y sin acentos. null = no habla de esto. */
export function acabadoDicho(s: string): { efecto: Efecto | "todos"; valor: number } | null {
  const hallados = DICHOS.filter(([r]) => r.test(s)).map(([, e]) => e);
  const general = /\b(los )?(16|dieciseis|12|doce)? ?efectos (3d|visuales|de imagen)\b|\bacabado\b/.test(s);
  if (hallados.length > 1 || (hallados.length === 0 && !general)) return null;
  const efecto = hallados[0] ?? "todos";
  if (/\b(sin|saca\w*|quita\w*|apaga\w*|no quiero)\b/.test(s)) return { efecto, valor: 0 };
  if (/\b(menos|baja\w*|suave|poquito|apenas)\b/.test(s)) return { efecto, valor: 0.5 };
  if (/\b(mas|subi\w*|mucho|mucha|fuerte|al maximo)\b/.test(s)) return { efecto, valor: 1.7 };
  if (/\b(pone\w*|prende\w*|activa\w*|agrega\w*|con|normal)\b/.test(s)) return { efecto, valor: 1 };
  return null;
}
