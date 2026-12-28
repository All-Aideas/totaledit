// ─── Escenas 3D declarativas ─────────────────────────────────────────────────
//
// Una escena es un JSON: qué objetos hay, cómo se acomodan y cómo se mueven. La
// puede escribir César, el bot o una plantilla. NUNCA se ejecuta código que venga
// de una IA: se leen datos y se dibujan (src/remotion/video/Escena3D.tsx).
//
// Todo sale del tiempo: el mismo segundo da siempre el mismo dibujo, así el
// preview y el export son idénticos. Prohibido Math.random() y Date.now().

export const FORMAS = ["esfera", "cubo", "cilindro", "cono", "anillo", "gema", "capsula"] as const;
export const DISPOSICIONES = ["punto", "fila", "circulo", "esfera", "grilla", "capas", "helice", "torre", "galaxia", "barras", "nube", "embudo"] as const;
export const ANIMACIONES = ["quieta", "girar", "flotar", "latir", "orbitar", "ola", "crecer", "fluir", "sincronizar", "explotar", "juntar", "caer"] as const;
export const CAMARAS_3D = ["quieta", "orbitar", "acercar", "alejar", "subir", "atravesar"] as const;

export type Forma = (typeof FORMAS)[number];
export type Disposicion = (typeof DISPOSICIONES)[number];
export type Animacion = (typeof ANIMACIONES)[number];
export type Camara3D = (typeof CAMARAS_3D)[number];
export type Vec3 = [number, number, number];

export interface Objeto3D {
  forma: Forma;
  /** "primario", "secundario", "blanco" siguen la paleta del video; o un #rrggbb. */
  color: string;
  /** Un número, o [ancho, alto, profundidad]. */
  tamano: number | Vec3;
  pos: Vec3;
  cantidad: number;
  disposicion: Disposicion;
  animacion: Animacion;
  /** Qué tan abierto queda el grupo. */
  separacion: number;
  /** Une con líneas cada elemento con sus vecinos (redes, moléculas). */
  conexiones: boolean;
  /** Qué tan rápido se mueve. 1 = normal. */
  velocidad: number;
}
export interface Escena {
  camara: Camara3D;
  objetos: Objeto3D[];
  fondo?: string;
  etiqueta?: string;
}

export const MAX_OBJETOS = 8;
export const MAX_ELEMENTOS = 160;

// ─── Movimiento ──────────────────────────────────────────────────────────────

/** Azar repetible: el mismo número da siempre el mismo valor entre 0 y 1. */
export function azar(i: number, sal = 0): number {
  const x = Math.sin(i * 127.1 + sal * 311.7 + 74.7) * 43758.5453;
  return x - Math.floor(x);
}
const TAU = Math.PI * 2;
const aureo = Math.PI * (3 - Math.sqrt(5));
const suave = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/** Cuántas neuronas por capa: 3-5-5-3 y parecidos. */
export function capasDe(n: number): number[] {
  const k = n <= 6 ? 2 : n <= 14 ? 3 : n <= 26 ? 4 : 5;
  const pesos = Array.from({ length: k }, (_, c) => 1 + 0.8 * Math.sin((Math.PI * (c + 0.5)) / k));
  const suma = pesos.reduce((a, b) => a + b, 0);
  const out = pesos.map((p) => Math.max(1, Math.round((p / suma) * n)));
  out[Math.floor(k / 2)] += n - out.reduce((a, b) => a + b, 0);
  return out;
}

export function lugar(d: Disposicion, i: number, n: number, s: number): Vec3 {
  const u = n > 1 ? i / (n - 1) : 0.5;
  switch (d) {
    case "punto": return [0, 0, 0];
    case "fila": return [(i - (n - 1) / 2) * s, 0, 0];
    case "barras": return [(i - (n - 1) / 2) * s, 0, 0];
    case "circulo": { const a = (i / n) * TAU; return [Math.cos(a) * s * 1.6, 0, Math.sin(a) * s * 1.6]; }
    case "esfera": { const y = n > 1 ? 1 - 2 * ((i + 0.5) / n) : 0; const r = Math.sqrt(1 - y * y); const a = aureo * i; return [Math.cos(a) * r * s * 1.6, y * s * 1.6, Math.sin(a) * r * s * 1.6]; }
    case "grilla": { const c = Math.ceil(Math.sqrt(n)); const f = Math.ceil(n / c); return [((i % c) - (c - 1) / 2) * s, 0, (Math.floor(i / c) - (f - 1) / 2) * s]; }
    case "capas": {
      const cs = capasDe(n); let c = 0, j = i;
      while (c < cs.length - 1 && j >= cs[c]) { j -= cs[c]; c++; }
      return [(c - (cs.length - 1) / 2) * s * 1.7, (j - (cs[c] - 1) / 2) * s * 0.8, (azar(i, 3) - 0.5) * s * 0.7];
    }
    case "helice": { const a = Math.floor(i / 2) * 0.55 + (i % 2) * Math.PI; return [Math.cos(a) * s, (u - 0.5) * s * 4.4, Math.sin(a) * s]; }
    case "torre": return [0, (i - (n - 1) / 2) * s, 0];
    case "galaxia": { const r = Math.sqrt((i + 0.5) / n) * s * 2.4; const a = r * 1.5 + (i % 3) * (TAU / 3); return [Math.cos(a) * r, (azar(i, 1) - 0.5) * 0.35 * s, Math.sin(a) * r]; }
    case "nube": return [(azar(i, 1) - 0.5) * s * 4, (azar(i, 2) - 0.5) * s * 2.6, (azar(i, 3) - 0.5) * s * 2.6];
    case "embudo": { const r = (1.9 * (1 - u) + 0.18) * s; const a = aureo * i; return [Math.cos(a) * r, (0.5 - u) * s * 3, Math.sin(a) * r]; }
  }
}

export interface Pose { pos: Vec3; rot: Vec3; escala: number; escalaY: number; brillo: number }

/** Dónde está, cómo gira, qué tamaño y cuánto brilla el elemento i de n en el segundo t. */
export function transformar(anim: Animacion, i: number, n: number, t: number, disposicion: Disposicion, separacion = 1): Pose {
  const b = lugar(disposicion, i, n, separacion);
  const p: Pose = { pos: [...b], rot: [0, 0, 0], escala: 1, escalaY: 1, brillo: 0.25 };
  if (disposicion === "barras") p.escalaY = 0.5 + 2.1 * (n > 1 ? i / (n - 1) : 1) ** 1.35;
  const fase = azar(i, 7) * TAU;
  switch (anim) {
    case "quieta": break;
    case "girar": p.rot = [t * 0.35, t * 0.9 + i * 0.2, 0]; break;
    case "flotar": p.pos[1] += Math.sin(t * 1.4 + fase) * 0.22 * separacion; p.rot = [Math.sin(t * 0.6 + fase) * 0.3, t * 0.4 + fase, 0]; break;
    case "latir": { const k = 0.5 + 0.5 * Math.sin(t * 4.2 - i * 0.35); p.escala = 0.88 + 0.26 * k; p.brillo = 0.15 + 0.85 * k; break; }
    case "orbitar": { const a = t * 0.8; const [x, , z] = b; p.pos = [x * Math.cos(a) - z * Math.sin(a), b[1] + Math.sin(t * 1.1 + fase) * 0.06, x * Math.sin(a) + z * Math.cos(a)]; p.rot = [0, -a, 0]; break; }
    case "ola": { const k = Math.sin(t * 2.6 - (b[0] + b[2]) * 0.9); p.pos[1] += k * 0.38 * separacion; p.brillo = 0.2 + 0.6 * Math.max(0, k); break; }
    case "crecer": { const k = suave((t - 0.12 * i) / 0.8); p.escala = disposicion === "barras" ? 1 : Math.max(0.001, k); p.escalaY *= disposicion === "barras" ? Math.max(0.001, k) : 1; p.brillo = 0.2 + 0.5 * k; break; }
    case "fluir": {
      // Muchos chiquitos ondulan; pocos grandes van derecho (una cinta).
      // Recorre el camino completo y vuelve a empezar sin que se note el salto.
      const k = (((i + 0.5) / n + t * 0.16) % 1 + 1) % 1;
      p.pos = disposicion === "fila" || disposicion === "punto" ? [(k - 0.5) * separacion * 7, n > 10 ? Math.sin(k * TAU * 1.5) * 0.35 : 0, 0]
        : disposicion === "embudo" ? (() => { const r = (1.9 * (1 - k) + 0.16) * separacion; const a = aureo * i + k * 5; return [Math.cos(a) * r, (0.5 - k) * separacion * 3, Math.sin(a) * r] as Vec3; })()
        : [b[0], b[1], b[2]];
      const borde = Math.min(1, k * 8, (1 - k) * 8);
      p.escala = Math.max(0.001, borde); p.brillo = 0.4 + 0.5 * k;
      break;
    }
    case "sincronizar": {
      // Cada uno late a su ritmo y de a poco se acompasan (modelo de Kuramoto).
      const orden = suave((t - 0.6) / 2.2);
      const f = (1 - orden) * (fase + (azar(i, 9) - 0.5) * 3 * t);
      const k = Math.max(0, Math.sin(t * 4.4 + f)) ** 3;
      p.escala = 0.8 + 0.5 * k; p.brillo = 0.06 + 1.1 * k;
      break;
    }
    case "explotar": { const k = 1 - (1 - Math.min(1, t / 1.3)) ** 3; p.pos = [b[0] * k, b[1] * k, b[2] * k]; p.rot = [t * 1.2 + fase, t + fase, 0]; p.escala = 0.35 + 0.65 * k; p.brillo = 1 - 0.7 * k; break; }
    case "juntar": { const k = 1 + 1.9 * (1 - suave(t / 1.8)); p.pos = [b[0] * k, b[1] * k, b[2] * k]; p.rot = [0, (k - 1) * 2, 0]; p.brillo = 0.2 + 0.6 * suave(t / 1.8); break; }
    case "caer": { const k = Math.max(0, t - i * 0.09); const alto = Math.max(0, 4 - 9 * k * k); const rebote = alto > 0 ? 0 : Math.abs(Math.sin((k - 0.667) * 7)) * 0.5 * Math.exp(-(k - 0.667) * 4); p.pos[1] += alto + rebote; p.escala = k > 0 ? 1 : 0.001; break; }
  }
  return p;
}

export function posicionCamara(c: Camara3D, t: number, dur: number): Vec3 {
  const u = suave(t / Math.max(0.5, dur));
  switch (c) {
    case "quieta": return [0, 1.3, 8.4];
    case "orbitar": { const a = -0.5 + (t / Math.max(1, dur)) * 1.3; return [Math.sin(a) * 8.4, 1.7, Math.cos(a) * 8.4]; }
    case "acercar": return [0.9 * (1 - u), 1.5 - 0.5 * u, 10.6 - 4.6 * u];
    case "alejar": return [0.6 * u, 0.7 + 1.3 * u, 5.2 + 5 * u];
    case "subir": return [0.8, -1.4 + 4.6 * u, 8.2];
    case "atravesar": return [Math.sin(u * 2) * 0.5, 0.5, 9.5 - 7.6 * u];
  }
}

/** Altura del piso: justo debajo del objeto más bajo, sin tapar la cámara. */
export function pisoDe(e: Escena): number {
  let min = 0;
  for (const o of e.objetos) {
    const [ax, ay] = typeof o.tamano === "number" ? [o.tamano, o.tamano] : o.tamano;
    const cano = o.forma === "cilindro" && o.cantidad === 1 && ay > ax * 10;
    const medio = o.forma === "anillo" ? 0.1 : cano ? ax : o.forma === "esfera" || o.forma === "gema" || o.forma === "capsula" ? ay : ay / 2;
    for (let i = 0; i < o.cantidad; i++) for (const t of [0.8, 2.5, 4.5]) {
      const p = transformar(o.animacion, i, o.cantidad, t * o.velocidad, o.disposicion, o.separacion);
      min = Math.min(min, o.pos[1] + p.pos[1] - (o.disposicion === "barras" ? 0 : medio * p.escala * p.escalaY));
    }
  }
  return +Math.max(-2.9, Math.min(-1.1, min - 0.02)).toFixed(3);
}

// ─── Validación ──────────────────────────────────────────────────────────────

const llano = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const NOMBRES: Record<string, string> = {
  naranja: "#FFA800", rojo: "#FF4D4D", verde: "#35D07F", azul: "#3D8BFF", celeste: "#5CC8FF", amarillo: "#FFD23F", violeta: "#9B6BFF", rosa: "#FF6FB5", negro: "#1B2027", gris: "#8B95A5", dorado: "#E8B84A",
};
export function leerColor(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = llano(v);
  if (["primario", "secundario", "blanco"].includes(s)) return s;
  if (/^#[0-9a-f]{6}$/i.test(v.trim())) return v.trim();
  return NOMBRES[s] ?? null;
}
const num = (v: unknown, min: number, max: number, def: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def);
function deLista<T extends string>(v: unknown, lista: readonly T[], def: T, que: string, avisos: string[]): T {
  if (v === undefined || v === null) return def;
  const s = typeof v === "string" ? llano(v) : "";
  const hallado = lista.find((x) => x === s);
  if (!hallado) avisos.push(`${que} "${String(v)}" no existe: usé "${def}"`);
  return hallado ?? def;
}

/**
 * Deja la escena lista para dibujar: completa lo que falta y recorta lo
 * exagerado. Sólo rechaza lo que no se puede dibujar. `avisos` dice qué cambió.
 */
export function validarEscena(x: unknown): { ok: true; valor: Escena; avisos: string[] } | { ok: false; motivo: string } {
  if (!x || typeof x !== "object" || Array.isArray(x)) return { ok: false, motivo: "la escena tiene que ser un objeto { camara, objetos }" };
  const o = x as Record<string, unknown>;
  if (!Array.isArray(o.objetos) || o.objetos.length === 0) return { ok: false, motivo: "la escena no tiene objetos" };
  const avisos: string[] = [];
  if (o.objetos.length > MAX_OBJETOS) avisos.push(`dejé los primeros ${MAX_OBJETOS} objetos`);
  let resto = MAX_ELEMENTOS;
  const objetos: Objeto3D[] = [];
  for (const crudo of o.objetos.slice(0, MAX_OBJETOS)) {
    if (!crudo || typeof crudo !== "object" || resto <= 0) continue;
    const q = crudo as Record<string, unknown>;
    const v3 = (v: unknown, lim: number): Vec3 | null => (Array.isArray(v) && v.length === 3 && v.every((k) => typeof k === "number" && Number.isFinite(k)) ? (v.map((k) => Math.max(-lim, Math.min(lim, k as number))) as Vec3) : null);
    const color = leerColor(q.color ?? "primario");
    if (!color) avisos.push(`no conozco el color "${String(q.color)}": usé el de tu marca`);
    const cantidad = Math.min(resto, Math.round(num(q.cantidad, 1, MAX_ELEMENTOS, 1)));
    resto -= cantidad;
    const t3 = v3(q.tamano, 6);
    objetos.push({
      forma: deLista(q.forma, FORMAS, "esfera", "la forma", avisos),
      color: color ?? "primario",
      tamano: t3 ? (t3.map((k) => Math.max(0.02, Math.abs(k))) as Vec3) : num(q.tamano, 0.03, 4, 0.4),
      pos: v3(q.pos, 8) ?? [0, 0, 0],
      cantidad,
      disposicion: deLista(q.disposicion, DISPOSICIONES, cantidad > 1 ? "esfera" : "punto", "la disposición", avisos),
      animacion: deLista(q.animacion, ANIMACIONES, "girar", "la animación", avisos),
      separacion: num(q.separacion, 0.1, 4, 1),
      conexiones: q.conexiones === true,
      velocidad: num(q.velocidad, 0, 4, 1),
    });
  }
  if (objetos.length === 0) return { ok: false, motivo: "ningún objeto de la escena se puede dibujar" };
  const cam = typeof o.camara === "object" && o.camara ? (o.camara as Record<string, unknown>).movimiento : o.camara;
  const fondo = typeof o.fondo === "string" && /^#[0-9a-f]{6}$/i.test(o.fondo) ? o.fondo : undefined;
  const etiqueta = typeof o.etiqueta === "string" && o.etiqueta.trim() ? o.etiqueta.trim().slice(0, 48) : undefined;
  return { ok: true, avisos, valor: { camara: deLista(cam, CAMARAS_3D, "orbitar", "la cámara", avisos), objetos, ...(fondo ? { fondo } : {}), ...(etiqueta ? { etiqueta } : {}) } };
}

/** Une cada elemento con los 2 más cercanos; en "capas", con toda la capa siguiente. */
export function paresConectados(o: Pick<Objeto3D, "disposicion" | "cantidad" | "separacion">): [number, number][] {
  const n = o.cantidad;
  const out: [number, number][] = [];
  if (o.disposicion === "capas") {
    let ini = 0;
    const cs = capasDe(n);
    for (let c = 0; c < cs.length - 1; c++) {
      for (let a = 0; a < cs[c]; a++) for (let b = 0; b < cs[c + 1]; b++) out.push([ini + a, ini + cs[c] + b]);
      ini += cs[c];
    }
    return out;
  }
  if (o.disposicion === "helice") {
    for (let i = 0; i < n; i++) { if (i % 2 === 0 && i + 1 < n) out.push([i, i + 1]); if (i + 2 < n) out.push([i, i + 2]); }
    return out;
  }
  const ps = Array.from({ length: n }, (_, i) => lugar(o.disposicion, i, n, o.separacion));
  const visto = new Set<string>();
  for (let i = 0; i < n; i++) {
    ps.map((p, j) => ({ j, d: Math.hypot(p[0] - ps[i][0], p[1] - ps[i][1], p[2] - ps[i][2]) })).filter((q) => q.j !== i).sort((a, b) => a.d - b.d).slice(0, 2)
      .forEach(({ j }) => { const k = i < j ? `${i}-${j}` : `${j}-${i}`; if (!visto.has(k)) { visto.add(k); out.push([Math.min(i, j), Math.max(i, j)]); } });
  }
  return out;
}

// ─── Plantillas ──────────────────────────────────────────────────────────────

const ob = (forma: Forma, color: string, tamano: number | Vec3, mas: Partial<Objeto3D> = {}): Objeto3D => ({
  forma, color, tamano, pos: [0, 0, 0], cantidad: 1, disposicion: "punto", animacion: "quieta", separacion: 1, conexiones: false, velocidad: 1, ...mas,
});

export interface Plantilla3D { nombre: string; cuando: RegExp; escena: Escena }

/** `cuando` se compara con el texto en minúscula y sin acentos. El orden importa: gana la primera. */
export const PLANTILLAS_3D: Record<string, Plantilla3D> = {
  luciernagas: { nombre: "Se sincronizan", cuando: /luciernaga|sincroniz|kuramoto|al unison|osciladores?/, escena: { camara: "orbitar", fondo: "#070B14", objetos: [
    ob("esfera", "#FFE27A", 0.13, { cantidad: 60, disposicion: "nube", animacion: "sincronizar", separacion: 1.5 }),
  ] } },
  agentes: { nombre: "Agentes de IA", cuando: /\bagentes?\b|orquesta|asistentes?\b|automatiza/, escena: { camara: "orbitar", objetos: [
    ob("gema", "primario", 0.95, { animacion: "latir" }),
    ob("capsula", "blanco", 0.32, { cantidad: 7, disposicion: "circulo", animacion: "orbitar", separacion: 1.7 }),
    ob("anillo", "secundario", 2.7, { animacion: "girar", velocidad: 0.4 }),
  ] } },
  red_neuronal: { nombre: "Red neuronal", cuando: /red(es)? neuronal|inteligencia artificial|deep learning|machine learning|modelos? de (ia|lenguaje)|entrenar|\bia\b|algoritmo/, escena: { camara: "orbitar", objetos: [
    ob("esfera", "primario", 0.24, { cantidad: 22, disposicion: "capas", animacion: "latir", conexiones: true, separacion: 0.98 }),
  ] } },
  cerebro: { nombre: "Cerebro / ideas", cuando: /cerebro|neuronas?|mente\b|pensamiento|memoria|aprend/, escena: { camara: "orbitar", objetos: [
    ob("esfera", "primario", 0.12, { cantidad: 80, disposicion: "esfera", animacion: "latir", conexiones: true, separacion: 1.35 }),
    ob("esfera", "secundario", 1.25, { animacion: "latir", velocidad: 0.5 }),
  ] } },
  datos: { nombre: "Datos que fluyen", cuando: /\bdatos\b|informacion|sensor|medicion|tiempo real|internet|nube|servidor/, escena: { camara: "acercar", objetos: [
    ob("cubo", "primario", 0.2, { cantidad: 26, disposicion: "fila", animacion: "fluir", pos: [0, 0.9, 0], separacion: 1.2 }),
    ob("cubo", "blanco", 0.16, { cantidad: 26, disposicion: "fila", animacion: "fluir", pos: [0, -0.1, 0.4], separacion: 1.2, velocidad: 1.4 }),
    ob("cubo", "secundario", 0.2, { cantidad: 26, disposicion: "fila", animacion: "fluir", pos: [0, -1.1, 0], separacion: 1.2, velocidad: 0.8 }),
  ] } },
  planta: { nombre: "Planta industrial", cuando: /planta|industria|fabrica|refineria|caldera|reactor|tanque|valvula|proceso industrial|maquina/, escena: { camara: "orbitar", objetos: [
    ob("cilindro", "#C9D1DB", [0.72, 2.3, 0.72], { cantidad: 3, disposicion: "fila", separacion: 1.9 }),
    ob("cono", "secundario", [0.78, 0.5, 0.78], { cantidad: 3, disposicion: "fila", separacion: 1.9, pos: [0, 1.4, 0] }),
    ob("cilindro", "primario", [0.1, 6, 0.1], { pos: [0, -0.55, 0.95] }),
    ob("esfera", "primario", 0.15, { cantidad: 9, disposicion: "fila", animacion: "fluir", separacion: 0.86, pos: [0, -0.55, 0.95] }),
    ob("cilindro", "#39424F", [3.4, 0.12, 1.7], { pos: [0, -1.22, 0] }),
  ] } },
  crecimiento: { nombre: "Crecimiento", cuando: /crec(e|io|imiento|er)|ventas|resultado|aument|subio|ganancia|factur|rendimiento/, escena: { camara: "orbitar", objetos: [
    ob("cubo", "primario", [0.62, 1, 0.62], { cantidad: 6, disposicion: "barras", animacion: "crecer", separacion: 0.95, pos: [0, -1.5, 0] }),
  ] } },
  embudo: { nombre: "Embudo", cuando: /embudo|clientes?\b|filtr|seleccion|convers|leads?\b/, escena: { camara: "orbitar", objetos: [
    ob("esfera", "primario", 0.16, { cantidad: 70, disposicion: "embudo", animacion: "fluir", separacion: 1.2 }),
    ob("anillo", "blanco", 2.3, { pos: [0, 1.8, 0] }), ob("anillo", "secundario", 0.45, { pos: [0, -1.8, 0] }),
  ] } },
  molecula: { nombre: "Molécula", cuando: /molecula|quimic|atomo|reaccion|electro|corrosion|material/, escena: { camara: "orbitar", objetos: [
    ob("esfera", "primario", 0.72, { animacion: "latir", velocidad: 0.6 }),
    ob("esfera", "blanco", 0.36, { cantidad: 6, disposicion: "esfera", animacion: "orbitar", separacion: 1.15 }),
    ob("anillo", "secundario", 2, { animacion: "girar" }),
  ] } },
  adn: { nombre: "ADN / biología", cuando: /\badn\b|genetic|biolog|celula|evolucion|mosquit/, escena: { camara: "subir", objetos: [
    ob("esfera", "primario", 0.2, { cantidad: 34, disposicion: "helice", animacion: "orbitar", conexiones: true, separacion: 1 }),
  ] } },
  planeta: { nombre: "Planeta", cuando: /mundo|planeta|global|paises|argentina|latinoamerica|satelite/, escena: { camara: "orbitar", objetos: [
    ob("esfera", "#2F6BFF", 1.5, { animacion: "girar", velocidad: 0.3 }),
    ob("esfera", "blanco", 0.07, { cantidad: 60, disposicion: "esfera", animacion: "orbitar", separacion: 1.02 }),
    ob("anillo", "primario", 2.3, { animacion: "girar", velocidad: 0.3 }),
  ] } },
  embeddings: { nombre: "Ideas parecidas se juntan", cuando: /embedding|vector|agrup|parecid|similar|segmenta/, escena: { camara: "orbitar", objetos: [
    ob("esfera", "primario", 0.14, { cantidad: 26, disposicion: "esfera", animacion: "juntar", separacion: 0.62, pos: [-1.9, 0.7, 0] }),
    ob("esfera", "blanco", 0.14, { cantidad: 26, disposicion: "esfera", animacion: "juntar", separacion: 0.62, pos: [1.9, 0.7, 0] }),
    ob("esfera", "secundario", 0.14, { cantidad: 26, disposicion: "esfera", animacion: "juntar", separacion: 0.62, pos: [0, -1.6, 0] }),
  ] } },
  documentos: { nombre: "Documentos", cuando: /documento|archivo|contrato|leyes?|papeles|rag|pdf/, escena: { camara: "acercar", objetos: [
    ob("cubo", "blanco", [1.7, 0.05, 2.2], { cantidad: 9, disposicion: "torre", animacion: "caer", separacion: 0.24, pos: [-1.3, -0.5, 0] }),
    ob("cubo", "primario", [1.7, 0.07, 2.2], { animacion: "flotar", pos: [1.5, 0.5, 0.6] }),
  ] } },
  produccion: { nombre: "Cinta de producción", cuando: /produccion|cinta|linea de montaje|logistic|envios?|paquetes?|cadena de/, escena: { camara: "quieta", objetos: [
    ob("cubo", "#2A3340", [9, 0.18, 1.5], { pos: [0, -0.75, 0] }),
    ob("cubo", "primario", [0.75, 0.75, 0.75], { cantidad: 6, disposicion: "fila", animacion: "fluir", separacion: 1.35, velocidad: 0.7 }),
    ob("cilindro", "blanco", [0.16, 1.5, 0.16], { cantidad: 6, disposicion: "fila", animacion: "girar", separacion: 1.6, pos: [0, -1.7, 0], velocidad: 0 }),
  ] } },
  idea: { nombre: "Explosión / idea", cuando: /\bidea\b|explot|innova|lanz|de golpe|descubr/, escena: { camara: "alejar", objetos: [
    ob("gema", "primario", 0.8, { animacion: "latir" }),
    ob("gema", "blanco", 0.17, { cantidad: 50, disposicion: "esfera", animacion: "explotar", separacion: 1.7 }),
  ] } },
};

const paraBuscar = (s: string) => llano(s).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ");
/** Qué plantilla corresponde a lo que se dijo. null = ninguna: no se fuerza. */
export function plantillaPara(texto: string): string | null {
  const s = paraBuscar(texto);
  return Object.entries(PLANTILLAS_3D).find(([, p]) => p.cuando.test(s))?.[0] ?? null;
}
