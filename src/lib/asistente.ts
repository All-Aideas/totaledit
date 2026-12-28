// ─── Bot del editor: de una orden hablada a cambios en el video ──────────────
//
// 1. entenderLocal() resuelve las órdenes comunes sin IA (gratis, al instante).
// 2. Lo que no entiende va a la IA (/api/video/asistente), que devuelve
//    operaciones de una lista CERRADA. Nunca código.
// 3. validarOps() revisa cada una y aplicarOps() cambia el proyecto. Puras.
//
// Los segmentos se numeran desde 1, como en pantalla, pero cada operación queda
// atada al `id`: si borra el 3, "el 5" de la misma orden sigue siendo el mismo.

import { acabadoDicho, EFECTOS, leerNivel, nivelesDe, NOMBRE_EFECTO, todos, type Efecto } from "./acabado.ts";
import { LIMITES, normalizar, resumenExplicador } from "./explicadores.ts";
import { PLANTILLAS_3D, validarEscena, type Escena } from "./escena3d.ts";
import { CAMARAS, TRANSICIONES } from "./movimiento.ts";
import { reflowTopVisuals } from "./video-trim.ts";
import type { FuenteBusqueda, Hallazgo } from "./busqueda";
import type { CamaraImagen, Explicador, PantallaSegmento, TopVisual, Transicion, VideoForm } from "./video-types";

type Donde = { n: number } | { n: "todos" };
export type Op =
  | ({ op: "buscar"; fuente: FuenteBusqueda; consulta: string; opcion?: number; hallazgo?: Hallazgo } & Donde)
  | ({ op: "texto"; texto: string } & Donde)
  | ({ op: "explicador"; explicador: Explicador } & Donde)
  | ({ op: "escena3d"; escena: Escena } & Donde)
  | ({ op: "pantalla"; pantalla: PantallaSegmento | null } & Donde)
  | ({ op: "zoom"; camara: CamaraImagen; foco?: { x: number; y: number } } & Donde)
  | ({ op: "transicion"; transicion: Transicion } & Donde)
  | ({ op: "bloquear"; valor: boolean } & Donde)
  | ({ op: "borrar" } & Donde)
  | { op: "duplicar"; n: number }
  | { op: "dividir"; n: number }
  | { op: "mover"; n: number; a: number }
  | { op: "duracion"; n: number; atSec?: number; durationSec?: number }
  | { op: "agregar"; atSec: number; durationSec: number; texto: string }
  | { op: "ajuste"; campo: CampoAjuste; valor: string | number | boolean | null }
  | { op: "acabado"; efecto: Efecto | "todos"; valor: number }
  | { op: "deshacer"; veces?: number } | { op: "rehacer" } | { op: "regenerar" };

// ─── Ajustes generales que el bot puede tocar ────────────────────────────────

type Regla = readonly string[] | "si_no" | { min: number; max: number } | "texto";
export const AJUSTES = {
  layout: ["split", "single", "aire"],
  subtitleStyle: ["frases", "highlighted", "sentence", "word-by-word", "none"],
  subtitlePosition: ["top", "middle", "bottom"],
  palette: ["allAideas", "bw", "vibrant", "pastel", "custom"],
  topFilter: ["none", "bw", "sepia", "vintage", "cool", "warm", "vivid", "muted", "noir"],
  bottomFilter: ["none", "bw", "sepia", "vintage", "cool", "warm", "vivid", "muted", "noir"],
  transiciones: ["mezcla", ...TRANSICIONES],
  introOutroMode: ["none", "intro", "outro", "both"],
  format: ["9:16", "16:9"],
  quitarSilencios: "si_no", portada: "si_no", kenBurns: "si_no", showWatermark: "si_no", showLowerThird: "si_no",
  silencioMinSec: { min: 0.3, max: 2 }, kenBurnsIntensity: { min: 1, max: 1.3 }, trimStartSec: { min: 0, max: 7200 }, trimEndSec: { min: 0.5, max: 7200 },
  gancho: "texto", speakerName: "texto", speakerHandle: "texto",
} as const satisfies Partial<Record<keyof VideoForm, Regla>>;
export type CampoAjuste = keyof typeof AJUSTES;

/** null = volver al valor automático. undefined = no vale. */
function valorAjuste(campo: CampoAjuste, v: unknown): string | number | boolean | null | undefined {
  if (v === null) return null;
  const r: Regla = AJUSTES[campo];
  if (r === "si_no") return typeof v === "boolean" ? v : undefined;
  if (r === "texto") return typeof v === "string" ? v.trim().slice(0, 90) : undefined;
  if ("min" in r) return typeof v === "number" && Number.isFinite(v) ? Math.max(r.min, Math.min(r.max, v)) : undefined;
  return typeof v === "string" && r.includes(v) ? v : undefined;
}

// ─── Validación ──────────────────────────────────────────────────────────────

const cadena = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);

/** Forma de una tarjeta pedida por el usuario. Acá no se exige que lo haya dicho en el video: lo está pidiendo él. */
export function leerTarjeta(x: unknown): Explicador | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  switch (o.tipo) {
    case "dato": { const u = cadena(o.unidad, 14), e = cadena(o.etiqueta, LIMITES.etiqueta); return typeof o.valor === "number" && Number.isFinite(o.valor) && u && e ? { tipo: "dato", valor: o.valor, unidad: u, etiqueta: e } : null; }
    case "comparacion": { const a = cadena(o.a, LIMITES.lado), b = cadena(o.b, LIMITES.lado); return a && b ? { tipo: "comparacion", a, b, atributo: cadena(o.atributo, LIMITES.etiqueta) ?? undefined } : null; }
    case "proceso": { const p = Array.isArray(o.pasos) ? o.pasos.map((k) => cadena(k, LIMITES.paso)).filter((k): k is string => !!k).slice(0, LIMITES.pasos) : []; return p.length >= 2 ? { tipo: "proceso", pasos: p } : null; }
    case "definicion": { const c = cadena(o.concepto, LIMITES.concepto), t = cadena(o.texto, LIMITES.texto); return c && t ? { tipo: "definicion", concepto: c, texto: t } : null; }
    case "sincronizacion": { const a = cadena(o.antes, LIMITES.etiqueta), d = cadena(o.despues, LIMITES.etiqueta); return a && d ? { tipo: "sincronizacion", antes: a, despues: d } : null; }
    default: return null;
  }
}

const SIN_SEGMENTO = new Set(["agregar", "ajuste", "acabado", "deshacer", "rehacer", "regenerar"]);
const CON_TODOS = new Set(["pantalla", "zoom", "transicion", "bloquear"]);
export const MAX_OPS = 40;

/** Se queda con las operaciones que se pueden hacer y explica las que no. */
export function validarOps(crudas: unknown, total: number): { ops: Op[]; rechazos: string[] } {
  const ops: Op[] = [], rechazos: string[] = [];
  if (!Array.isArray(crudas)) return { ops, rechazos: ["la respuesta no trajo operaciones"] };
  for (const c of crudas.slice(0, MAX_OPS)) {
    if (!c || typeof c !== "object") continue;
    const o = c as Record<string, unknown>;
    const op = String(o.op);
    const no = (m: string) => { rechazos.push(m); };
    let donde: Donde = { n: 1 };
    if (!SIN_SEGMENTO.has(op)) {
      if (o.n === "todos" && CON_TODOS.has(op)) donde = { n: "todos" };
      else if (typeof o.n === "number" && Number.isInteger(o.n) && o.n >= 1 && o.n <= total) donde = { n: o.n };
      else { no(o.n === "todos" ? `"${op}" no se puede hacer en todos a la vez` : `no existe el segmento ${String(o.n)} (hay ${total})`); continue; }
    }
    const n = donde.n as number;
    const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
    switch (op) {
      case "buscar": {
        const consulta = cadena(o.consulta, 100);
        const fuente = (["video", "foto", "gif", "wiki"] as const).find((f) => f === o.fuente) ?? "video";
        if (!consulta) no("faltó decir qué buscar"); else ops.push({ op, n, fuente, consulta, ...(numero(o.opcion) ? { opcion: numero(o.opcion) } : {}) });
        break;
      }
      case "texto": { const t = cadena(o.texto, 160); if (t) ops.push({ op, n, texto: t }); else no("faltó el texto"); break; }
      case "explicador": { const e = leerTarjeta(o.explicador); if (e) ops.push({ op, n, explicador: e }); else no("a la tarjeta le faltan datos"); break; }
      case "escena3d": {
        const p = typeof o.plantilla === "string" ? PLANTILLAS_3D[o.plantilla] : undefined;
        const base = o.escena ?? p?.escena;
        const v = validarEscena(base && typeof base === "object" && cadena(o.etiqueta, 48) ? { ...base, etiqueta: o.etiqueta } : base);
        if (v.ok) ops.push({ op, n, escena: v.valor }); else no(v.motivo);
        break;
      }
      case "pantalla": if (o.pantalla === null || ["dividida", "visual", "cara"].includes(o.pantalla as string)) ops.push({ op, ...donde, pantalla: o.pantalla as PantallaSegmento | null } as Op); else no("no entendí qué pantalla"); break;
      case "zoom": {
        const camara = CAMARAS.find((k) => k === o.camara);
        const f = o.foco as { x?: unknown; y?: unknown } | undefined;
        const foco = typeof f?.x === "number" && typeof f?.y === "number" ? { x: Math.max(0, Math.min(100, f.x)), y: Math.max(0, Math.min(100, f.y)) } : undefined;
        if (camara) ops.push({ op, ...donde, camara, ...(foco ? { foco } : {}) } as Op); else no("no conozco ese zoom");
        break;
      }
      case "transicion": { const t = TRANSICIONES.find((k) => k === o.transicion); if (t) ops.push({ op, ...donde, transicion: t } as Op); else no("no conozco esa transición"); break; }
      case "bloquear": ops.push({ op, ...donde, valor: o.valor !== false } as Op); break;
      case "borrar": case "duplicar": case "dividir": ops.push({ op, n }); break;
      case "mover": if (typeof o.a === "number" && Number.isFinite(o.a)) ops.push({ op, n, a: Math.max(1, Math.min(total, Math.round(o.a))) }); else no("faltó a qué posición"); break;
      case "duracion": { const a = numero(o.atSec), d = numero(o.durationSec); if (a === undefined && d === undefined) no("faltó el tiempo nuevo"); else ops.push({ op, n, ...(a !== undefined ? { atSec: a } : {}), ...(d !== undefined ? { durationSec: Math.max(0.5, d) } : {}) }); break; }
      case "agregar": ops.push({ op, atSec: numero(o.atSec) ?? 0, durationSec: Math.max(1, numero(o.durationSec) ?? 4), texto: cadena(o.texto, 160) ?? "Segmento nuevo" }); break;
      case "ajuste": {
        const campo = Object.keys(AJUSTES).find((k) => k === o.campo) as CampoAjuste | undefined;
        const v = campo && valorAjuste(campo, o.valor);
        if (!campo || v === undefined) no(`no puedo cambiar "${String(o.campo)}" a "${String(o.valor)}"`); else ops.push({ op, campo, valor: v });
        break;
      }
      case "acabado": {
        const efecto = o.efecto === "todos" ? "todos" : EFECTOS.find((e) => e === o.efecto);
        const v = leerNivel(o.valor);
        if (!efecto || v === null) no(`no conozco el efecto "${String(o.efecto)}"`); else ops.push({ op, efecto, valor: v });
        break;
      }
      case "deshacer": { const v = numero(o.veces); ops.push({ op, ...(v && v > 1 ? { veces: Math.min(20, Math.round(v)) } : {}) }); break; }
      case "rehacer": case "regenerar": ops.push({ op }); break;
      default: no(`no sé hacer "${op}"`);
    }
  }
  return { ops, rechazos };
}

// ─── Aplicar ─────────────────────────────────────────────────────────────────

let contador = 0;
export const nuevoId = () => `v${Date.now().toString(36)}${(contador++).toString(36)}`;
/** Todos con su id, y ninguno repetido (al partir un segmento en dos, la copia lo hereda). */
export function conIds(vs: TopVisual[]): TopVisual[] {
  const vistos = new Set<string>();
  let cambio = false;
  const out = vs.map((v) => {
    if (v.id && !vistos.has(v.id)) { vistos.add(v.id); return v; }
    cambio = true;
    return { ...v, id: nuevoId() };
  });
  return cambio ? out : vs;
}

/** Saca lo que se veía antes, para que no queden restos del visual anterior. */
export const limpiarVisual = (v: TopVisual): TopVisual => ({
  ...v, assetId: undefined, imageUrl: undefined, videoUrl: undefined, credit: undefined, query: undefined, explicador: undefined, escena: undefined, foco: undefined, clipOffsetSec: undefined, clipDurationSec: undefined,
});

export function ponerHallazgo(v: TopVisual, h: Hallazgo, razon = "Lo elegiste vos."): TopVisual {
  return { ...limpiarVisual(v), kind: h.kind, videoUrl: h.videoUrl, imageUrl: h.imageUrl, credit: h.credit, query: h.query, clipDurationSec: h.clipDurationSec, ...(h.videoUrl ? { clipOffsetSec: 0 } : {}), razon };
}

/**
 * Aplica las operaciones. `ids` son los segmentos en el orden que veía el usuario
 * al dar la orden: así el número sigue valiendo aunque la lista haya cambiado
 * mientras se buscaba. deshacer/rehacer/regenerar los resuelve la página.
 */
export function aplicarOps(visuals: TopVisual[], form: VideoForm, ops: Op[], ids: string[], total: number): { visuals: TopVisual[]; form: VideoForm; hechos: string[]; fallas: string[] } {
  let vs = conIds(visuals).map((v) => ({ ...v }));
  let f = form;
  const hechos: string[] = [], fallas: string[] = [];
  let reacomodar = false;
  const cambiar = (n: number | "todos", g: (v: TopVisual) => TopVisual): boolean => {
    if (n === "todos") { vs = vs.map(g); return true; }
    const i = vs.findIndex((v) => v.id === ids[n - 1]);
    if (i < 0) { fallas.push(`el segmento ${n} ya no está`); return false; }
    vs[i] = g(vs[i]);
    return true;
  };
  const cual = (n: number | "todos") => (n === "todos" ? "todos" : `el ${n}`);
  for (const o of ops) {
    switch (o.op) {
      case "buscar": if (!o.hallazgo) fallas.push(`no encontré "${o.consulta}" para el ${o.n}`); else if (cambiar(o.n, (v) => ponerHallazgo(v, o.hallazgo!, `Se lo pediste al bot: “${o.consulta}”.`))) hechos.push(`${o.hallazgo.videoUrl ? "video" : /\.gif/i.test(o.hallazgo.imageUrl ?? "") ? "GIF" : "foto"} de “${o.consulta}” en ${cual(o.n)}`); break;
      case "texto": if (cambiar(o.n, (v) => ({ ...limpiarVisual(v), kind: "kinetic", text: o.texto, razon: "Se lo pediste al bot." }))) hechos.push(`texto en ${cual(o.n)}`); break;
      case "explicador": if (cambiar(o.n, (v) => ({ ...limpiarVisual(v), kind: "explicador", explicador: o.explicador, text: resumenExplicador(o.explicador), razon: "Se lo pediste al bot." }))) hechos.push(`tarjeta en ${cual(o.n)}`); break;
      case "escena3d": if (cambiar(o.n, (v) => ({ ...limpiarVisual(v), kind: "escena3d", escena: o.escena, razon: "Se lo pediste al bot." }))) hechos.push(`3D en ${cual(o.n)}`); break;
      case "pantalla": if (cambiar(o.n, (v) => ({ ...v, pantalla: o.pantalla ?? undefined }))) hechos.push(`pantalla ${o.pantalla ?? "normal"} en ${cual(o.n)}`); break;
      case "zoom": if (cambiar(o.n, (v) => ({ ...v, camara: o.camara, ...(o.foco ? { foco: o.foco } : {}) }))) hechos.push(`zoom “${o.camara}” en ${cual(o.n)}`); break;
      case "transicion": if (cambiar(o.n, (v) => ({ ...v, transicion: o.transicion }))) hechos.push(`transición “${o.transicion}” en ${cual(o.n)}`); break;
      case "bloquear": if (cambiar(o.n, (v) => ({ ...v, locked: o.valor }))) hechos.push(`${o.valor ? "fijé" : "solté"} ${cual(o.n)}`); break;
      case "borrar": { const antes = vs.length; vs = vs.filter((v) => v.id !== ids[(o.n as number) - 1]); if (vs.length < antes) { hechos.push(`borré ${cual(o.n)}`); reacomodar = true; } else fallas.push(`el segmento ${o.n} ya no está`); break; }
      case "duplicar": case "dividir": {
        const i = vs.findIndex((v) => v.id === ids[o.n - 1]);
        if (i < 0) { fallas.push(`el segmento ${o.n} ya no está`); break; }
        const v = vs[i];
        if (v.durationSec < 1.2) { fallas.push(`el ${o.n} dura muy poco para partirlo`); break; }
        const d = +(v.durationSec / 2).toFixed(2);
        vs.splice(i, 1, { ...v, durationSec: d }, { ...v, id: nuevoId(), atSec: +(v.atSec + d).toFixed(2), durationSec: +(v.durationSec - d).toFixed(2) });
        hechos.push(o.op === "dividir" ? `partí ${cual(o.n)} en dos` : `dupliqué ${cual(o.n)}`);
        break;
      }
      case "mover": {
        const i = vs.findIndex((v) => v.id === ids[o.n - 1]);
        if (i < 0) { fallas.push(`el segmento ${o.n} ya no está`); break; }
        // Viaja el contenido; los horarios de cada lugar no se mueven.
        const horas = vs.map((v) => ({ atSec: v.atSec, durationSec: v.durationSec }));
        const cont = [...vs];
        const [m] = cont.splice(i, 1);
        cont.splice(Math.min(cont.length, o.a - 1), 0, m);
        vs = cont.map((v, k) => ({ ...v, ...horas[k] }));
        hechos.push(`pasé el ${o.n} al lugar ${o.a}`);
        break;
      }
      case "duracion": {
        // Se fija un instante mientras los vecinos se acomodan: no quedan huecos.
        const i = vs.findIndex((v) => v.id === ids[o.n - 1]);
        if (i < 0) { fallas.push(`el segmento ${o.n} ya no está`); break; }
        const era = vs[i].locked;
        const at = Math.max(0, Math.min(total - 0.5, o.atSec ?? vs[i].atSec));
        const id = vs[i].id;
        vs[i] = { ...vs[i], atSec: +at.toFixed(2), durationSec: +Math.max(0.5, Math.min(total - at, o.durationSec ?? vs[i].durationSec)).toFixed(2), locked: true };
        vs = reflowTopVisuals(vs, total).map((v) => (v.id === id ? { ...v, locked: era } : v));
        hechos.push(`tiempo nuevo en ${cual(o.n)}`);
        break;
      }
      case "agregar": {
        const at = Math.max(0, Math.min(total - 1, o.atSec));
        const id = nuevoId();
        vs = reflowTopVisuals([...vs, { id, atSec: at, durationSec: Math.min(o.durationSec, total - at), kind: "kinetic", text: o.texto, razon: "Se lo pediste al bot." }], total);
        hechos.push(`agregué un segmento en ${at.toFixed(0)} s`);
        break;
      }
      case "ajuste": f = { ...f, [o.campo]: o.valor === null ? undefined : o.valor }; hechos.push(`${o.campo}: ${o.valor === null ? "automático" : o.valor === true ? "sí" : o.valor === false ? "no" : o.valor}`); break;
      case "acabado":
        f = { ...f, acabado: o.efecto === "todos" ? todos(o.valor) : { ...nivelesDe(f.acabado), [o.efecto]: o.valor } };
        hechos.push(`${o.efecto === "todos" ? `los ${EFECTOS.length} efectos` : NOMBRE_EFECTO[o.efecto].toLowerCase()}: ${o.valor === 0 ? "apagado" : o.valor < 1 ? "suave" : o.valor > 1 ? "fuerte" : "normal"}`);
        break;
      case "deshacer": case "rehacer": case "regenerar": break;
    }
  }
  if (reacomodar) vs = reflowTopVisuals(vs, total);
  return { visuals: vs.sort((a, b) => a.atSec - b.atSec), form: f, hechos, fallas };
}

// ─── Sin IA: las órdenes de todos los días ───────────────────────────────────

const NUMEROS: Record<string, number> = { un: 1, uno: 1, una: 1, primer: 1, primero: 1, primera: 1, dos: 2, segundo: 2, segunda: 2, tres: 3, tercer: 3, tercero: 3, cuatro: 4, cuarto: 4, cinco: 5, quinto: 5, seis: 6, sexto: 6, siete: 7, septimo: 7, ocho: 8, octavo: 8, nueve: 9, noveno: 9, diez: 10, decimo: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, veinte: 20, treinta: 30 };
const aNumero = (s: string) => (/^\d+$/.test(s) ? parseInt(s, 10) : NUMEROS[s] ?? null);

/** De qué segmento habla. `cabezal` = segundo donde está parado el video. */
export function segmentoDe(orden: string, visuals: Pick<TopVisual, "atSec" | "durationSec">[], cabezal: number): number | "todos" | null {
  const s = normalizar(orden);
  if (visuals.length === 0) return null;
  if (/\b(todos|todas|todo el video|en general|siempre)\b/.test(s)) return "todos";
  if (/\b(ultimo|ultima|al final)\b/.test(s)) return visuals.length;
  const enSegundo = (t: number) => { const i = visuals.findIndex((v) => t >= v.atSec && t < v.atSec + v.durationSec); return i >= 0 ? i + 1 : null; };
  const reloj = orden.match(/\b(\d{1,2}):([0-5]\d)\b/);
  if (reloj) return enSegundo(+reloj[1] * 60 + +reloj[2]);
  const min = s.match(/\bminuto (\d+|[a-z]+)(?: (?:y |con )?(\d+))?/);
  if (min) { const m = aNumero(min[1]); if (m !== null) return enSegundo(m * 60 + (min[2] ? +min[2] : 0)); }
  const seg = s.match(/\b(?:segundo|seg) (\d+)\b/) ?? s.match(/\b(\d+) segundos?\b(?!.*\bsegmento)/);
  if (seg && !/\b(dure|dura|duren|duracion|largo|alarga|acorta)\b/.test(s)) return enSegundo(+seg[1]);
  const num = s.match(/\b(?:segmento|numero|nro|parte|escena|toma|pedazo|imagen|el|la|del|al) (\d+)\b/) ?? s.match(/\b(?:segmento|numero|parte|escena|toma) ([a-z]+)\b/) ?? s.match(/\b(?:en|a|de|del|al|borra\w*|saca\w*|que)(?: el| la)? (dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\b(?! segundos)/) ?? s.match(/\b(primer|primero|primera|segunda|tercer|tercero|tercera|cuarto|quinto|sexto) ?(?:segmento|parte|escena|toma|imagen|video|foto)?\b/);
  if (num) { const n = aNumero(num[1]); if (n !== null) return n >= 1 && n <= visuals.length ? n : null; }
  if (/\b(este|esta|esto|aca|ahi|ahora|actual|aqui)\b/.test(s)) return enSegundo(cabezal);
  return null;
}

const FUENTE_DICHA: [RegExp, FuenteBusqueda][] = [[/\b[gy]ifs?\b/, "gif"], [/\bwiki(media|pedia)?\b/, "wiki"], [/\b(fotos?|imagen|imagenes)\b/, "foto"], [/\b(videos?|clips?|filmacion)\b/, "video"]];
const TEXTO_DE_BUSQUEDA = /\b(?:videos?|clips?|fotos?|imagen(?:es)?|[gy]ifs?(?: animados?)?|algo|material)\s+(?:de|del|con|sobre|donde (?:haya|se vea[n]?|este[n]?))\s+(?:(?:un|una|unos|unas|el|la|los|las)\s+)?(.+)$/;

/** Saca del final de la frase dónde va ("… en el segmento 3", "ahí"). */
const sinLugar = (s: string) => s.replace(/\s*\b(?:en|para|al|del|en el|en la)?\s*\b(?:el |la )?(?:segmento|segundo|minuto|numero|parte|escena|toma)\b.*$/, "").replace(/\s*\b(?:en el|en la|en|al) (?:\d+(?::\d+)?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|ultimo|ultima|primero|primera|principio|final)\b.*$/, "").replace(/\s+(?:aca|ahi|aqui|ahora|por favor|dale|che|porfa|arriba)\b.*$/, "").trim();

/**
 * Entiende las órdenes frecuentes. Devuelve null si hay algo que no entiende: es
 * mejor preguntarle a la IA que hacer la mitad.
 */
export function entenderLocal(orden: string, visuals: Pick<TopVisual, "atSec" | "durationSec">[], cabezal: number): Op[] | null {
  const s = normalizar(orden).replace(/^(che|dale|bueno|ok|a ver|flaco|hola|por favor|porfa|eh|mira)[ ,]+/g, "").trim();
  if (!s) return null;
  if (/^(deshace(r|lo)?|volve(r)? (para )?atras|atras|deja(lo|la)? como estaba|ctrl z|cancela( eso)?)$/.test(s)) return [{ op: "deshacer" }];
  const varios = s.match(/\b(?:volve|deshace)\w*\b.*\b(?:ultimos?|ultimas?) (\d+|[a-z]+) (?:cambios?|cosas?|pasos?)\b/);
  if (varios) { const v = aNumero(varios[1]); if (v) return [{ op: "deshacer", veces: v }]; }
  if (/^(rehace(r|lo)?|volve(r)? a ponerlo|adelante)$/.test(s)) return [{ op: "rehacer" }];
  if (/^(regenera(r)?|busca(r)? todo de nuevo|arma(r)?lo de nuevo|cambia todo)( (los )?visuales)?( todo)?$/.test(s)) return [{ op: "regenerar" }];

  // Dos pedidos en una frase ("… y después …") los separa mejor la IA.
  if (/\b(y (despues|tambien|ademas|en el|poneme|saca|borra|busca)|ademas)\b/.test(s)) return null;

  // Ajustes generales.
  const no = /\b(sin|saca(r|le|me)?|quita(r|le|me)?|apaga(r)?|no quiero)\b/.test(s);
  if (/subtitul/.test(s) && !/\d/.test(s)) {
    if (no) return [{ op: "ajuste", campo: "subtitleStyle", valor: "none" }];
    if (/abajo/.test(s)) return [{ op: "ajuste", campo: "subtitlePosition", valor: "bottom" }];
    if (/arriba/.test(s)) return [{ op: "ajuste", campo: "subtitlePosition", valor: "top" }];
    if (/medio|centro/.test(s)) return [{ op: "ajuste", campo: "subtitlePosition", valor: "middle" }];
    if (/frase/.test(s)) return [{ op: "ajuste", campo: "subtitleStyle", valor: "frases" }];
    return null;
  }
  if (/silencio|pausa|muletilla/.test(s) && /\b(saca|quita|corta|elimina|sin|limpia)/.test(s)) return [{ op: "ajuste", campo: "quitarSilencios", valor: !/\bno (saques|quites|cortes)/.test(s) }];
  if (/marca de agua|\blogo\b/.test(s) && no) return [{ op: "ajuste", campo: "showWatermark", valor: false }];
  const gancho = orden.match(/\b(?:gancho|portada|t[ií]tulo)\b[^:"“]*[:"“]\s*(.+?)["”]?\s*$/i);
  if (gancho) return [{ op: "ajuste", campo: "gancho", valor: gancho[1].trim().slice(0, 90) }];

  if (!TEXTO_DE_BUSQUEDA.test(s) && !/\b3 ?d\b/.test(s.replace(/efectos 3 ?d/, ""))) {
    const a = acabadoDicho(s);
    if (a) return [{ op: "acabado", ...a }];
  }

  const n = segmentoDe(orden, visuals, cabezal);
  const uno = typeof n === "number" ? n : null;

  // Pantalla, zoom y transiciones.
  if (/pantalla (completa|entera)|a pantalla/.test(s) && n) return [{ op: "pantalla", n, pantalla: /\b(mi cara|yo|a mi|mi)\b/.test(s) ? "cara" : "visual" } as Op];
  if (/(pantalla )?dividida|mitad y mitad/.test(s) && n) return [{ op: "pantalla", n, pantalla: "dividida" } as Op];
  if (/transicion|pas(e|ar) de una|entre (una )?imagen/.test(s)) {
    const t: Transicion | null = /zoom/.test(s) ? "zoom" : /3d|cubo|gir/.test(s) ? "giro3d" : /desliz|costado/.test(s) ? "deslizar" : /fundid|suave/.test(s) ? "fundido" : /\bsin\b|corte|seca/.test(s) ? "corte" : null;
    if (t) return uno ? [{ op: "transicion", n: uno, transicion: t }] : [{ op: "ajuste", campo: "transiciones", valor: t }];
    return null;
  }
  if (/\bzoom\b|acerca(te|r|lo)?\b|aleja(te|r|lo)?\b/.test(s) && !/\b(video|foto|gif|imagen) de\b/.test(s)) {
    const c: CamaraImagen = no || /\bquiet/.test(s) ? "quieta" : /aleja|para atras/.test(s) ? "alejar" : /detalle|bien cerca|mucho|mas/.test(s) ? "detalle" : /recorr|costado/.test(s) ? "recorrer" : "acercar";
    return [{ op: "zoom", n: n ?? "todos", camara: c } as Op];
  }

  if (/\b(borra(r|me|lo|la)?|elimina(r|me|lo)?|saca(r|me|lo|la)?|quita(r|me|lo)?)\b/.test(s) && uno && !TEXTO_DE_BUSQUEDA.test(s)) return [{ op: "borrar", n: uno }];
  if (/\b(fija(r|lo|me)?|bloquea(r|lo|me)?|no (me )?(lo )?toques)\b/.test(s) && n) return [{ op: "bloquear", n, valor: true } as Op];
  if (/\bduplica/.test(s) && uno) return [{ op: "duplicar", n: uno }];
  if (/\b(parti|partilo|dividi|dividilo)\b/.test(s) && uno) return [{ op: "dividir", n: uno }];
  const dur = s.match(/\b(?:dure|dura|duracion|largo|que este)\D{0,14}(\d+(?:[.,]\d+)?|[a-z]+) segundos?\b/);
  if (dur && uno) { const d = /\d/.test(dur[1]) ? parseFloat(dur[1].replace(",", ".")) : aNumero(dur[1]); if (d) return [{ op: "duracion", n: uno, durationSec: d }]; }
  const mov = s.match(/\b(?:move|mover|pasa|lleva)\w*\b.*?(\d+).*?\b(?:al?|a la|al lugar|a la posicion) (\d+)\b/);
  if (mov && +mov[1] <= visuals.length) return [{ op: "mover", n: +mov[1], a: +mov[2] }];

  // 3D con plantilla.
  if (/\b3 ?d\b|tres d\b|tridimensional/.test(s) && uno) {
    const p = Object.values(PLANTILLAS_3D).find((x) => x.cuando.test(s));
    return p ? [{ op: "escena3d", n: uno, escena: p.escena }] : null;
  }

  // Buscar: "poneme un video de camiones en el segundo 12".
  const b = s.match(TEXTO_DE_BUSQUEDA);
  if (b && uno) {
    const fuente = FUENTE_DICHA.find(([r]) => r.test(s))?.[1] ?? "video";
    const consulta = sinLugar(b[1]);
    if (consulta.length >= 3) return [{ op: "buscar", n: uno, fuente, consulta }];
  }
  const txt = orden.match(/\b(?:texto|que diga|escrib[ií])\b[^:"“]*?[:"“]\s*(.+?)["”]?\s*$/i) ?? orden.match(/\bque diga\s+(.+)$/i);
  if (txt && uno) return [{ op: "texto", n: uno, texto: txt[1].trim() }];
  return null;
}

// ─── Lo que ve la IA ─────────────────────────────────────────────────────────

export interface PedidoBot {
  orden: string;
  cabezal: number;
  total: number;
  segmentos: { n: number; de: number; a: number; dice: string; muestra: string; escena?: Escena; explicador?: Explicador; fijo?: boolean; pantalla?: string }[];
  ajustes: Partial<Record<CampoAjuste | "acabado", unknown>>;
  historial: { orden: string; respuesta: string; ops: unknown[] }[];
}

export function promptBot(p: PedidoBot): string {
  const segs = p.segmentos.map((s) => `${s.n}. [${s.de.toFixed(1)}–${s.a.toFixed(1)}s] dice: "${s.dice.slice(0, 160)}" | arriba se ve: ${s.muestra}${s.pantalla ? ` | pantalla ${s.pantalla}` : ""}${s.fijo ? " | FIJO" : ""}`).join("\n");
  const actual = p.segmentos.find((s) => p.cabezal >= s.de && p.cabezal < s.a);
  const detalle = p.segmentos.filter((s) => s.escena || s.explicador).slice(0, 14).map((s) => `${s.n}: ${JSON.stringify(s.escena ?? s.explicador)}`).join("\n");
  const plantillas = Object.entries(PLANTILLAS_3D).map(([k, v]) => `${k} (${v.nombre})`).join(", ");
  return `Sos el asistente de un editor de videos verticales. La persona habla a cámara en la mitad de abajo; en la mitad de ARRIBA van visuales que cambian según lo que dice. Te dictan órdenes en castellano rioplatense, a veces mal transcriptas. Traducilas a operaciones.

SEGMENTOS DEL PANEL DE ARRIBA (${p.segmentos.length}, el video dura ${p.total.toFixed(1)}s):
${segs}

El video está parado en ${p.cabezal.toFixed(1)}s${actual ? `, o sea en el segmento ${actual.n}: "este", "acá" y "ahí" son ese` : ""}.
AJUSTES ACTUALES: ${JSON.stringify(p.ajustes)}
${detalle ? `ESCENAS Y TARJETAS ACTUALES (para modificarlas mandá el objeto COMPLETO con el cambio):\n${detalle}\n` : ""}${p.historial.length ? `ÚLTIMOS PEDIDOS (para "más rápido", "eso mismo en el 5", "dejá la anterior"):\n${p.historial.map((h) => `- "${h.orden}" → ${JSON.stringify(h.ops).slice(0, 700)}`).join("\n")}\n` : ""}
PEDIDO: """${p.orden}"""

Devolvé SOLO este JSON: {"respuesta":"una frase corta y natural, en rioplatense, de lo que hacés","operaciones":[...]}

OPERACIONES (n = número de segmento; las de pantalla, zoom, transicion y bloquear aceptan "todos"):
{"op":"buscar","n":3,"fuente":"video|foto|gif|wiki","consulta":"2 a 4 palabras EN INGLÉS, concretas y filmables"}  → busca en internet. video = bancos de stock; foto = fotos; gif = GIF animados; wiki = lo técnico, científico o con nombre propio
{"op":"texto","n":3,"texto":"..."}
{"op":"explicador","n":3,"explicador":{"tipo":"dato","valor":80,"unidad":"%","etiqueta":"..."} | {"tipo":"comparacion","a":"...","b":"..."} | {"tipo":"proceso","pasos":["...","..."]} | {"tipo":"definicion","concepto":"...","texto":"..."} | {"tipo":"sincronizacion","antes":"...","despues":"..."}}
{"op":"escena3d","n":3,"plantilla":"id"}  o  {"op":"escena3d","n":3,"escena":{...}}  → animación 3D
{"op":"pantalla","n":3,"pantalla":"visual|cara|dividida"|null}
{"op":"zoom","n":3,"camara":"acercar|alejar|recorrer|detalle|quieta","foco":{"x":0-100,"y":0-100}}
{"op":"transicion","n":4,"transicion":"zoom|giro3d|deslizar|fundido|corte"}  → n es el segmento que LLEGA: "de la 3 a la 4" es n=4
{"op":"duracion","n":3,"atSec":12,"durationSec":5}  {"op":"agregar","atSec":12,"durationSec":4,"texto":"..."}
{"op":"borrar","n":3}  {"op":"duplicar","n":3}  {"op":"dividir","n":3}  {"op":"mover","n":3,"a":7}  {"op":"bloquear","n":3,"valor":true}
{"op":"ajuste","campo":"...","valor":...}  campos: ${Object.entries(AJUSTES).map(([k, r]) => `${k}=${Array.isArray(r) ? r.join("|") : typeof r === "string" ? r : `${(r as { min: number }).min}..${(r as { max: number }).max}`}`).join("; ")}
{"op":"acabado","efecto":"${EFECTOS.join("|")}|todos","valor":0..2}  → efectos de imagen de TODAS las escenas 3D (0 apaga, 1 normal, 2 fuerte). resplandor, aces y color también en videos y fotos
{"op":"deshacer","veces":1}  {"op":"rehacer"}  {"op":"regenerar"} (vuelve a armar todos los visuales)

ESCENAS 3D. Plantillas: ${plantillas}.
Si pide algo que no es una plantilla, INVENTALA con este formato, aprovechando varios objetos juntos:
{"camara":"orbitar|acercar|alejar|subir|atravesar|quieta","fondo":"#0C1119","etiqueta":"opcional, máx 48 letras","objetos":[{"forma":"esfera|cubo|cilindro|cono|anillo|gema|capsula","color":"primario|secundario|blanco|#rrggbb","tamano":0.3 o [x,y,z],"pos":[x,y,z],"cantidad":1,"disposicion":"punto|fila|circulo|esfera|grilla|capas|helice|torre|galaxia|barras|nube|embudo","animacion":"quieta|girar|flotar|latir|orbitar|ola|crecer|fluir|sincronizar|explotar|juntar|caer","separacion":1,"conexiones":false,"velocidad":1}]}
Elegí la animación por lo que cuenta: llenarse o crecer = crecer; moverse por un caño o una cinta = fluir; ponerse de acuerdo = sincronizar.
El espacio visible va de -3 a 3 en x y de -2.4 a 2.4 en y. Máximo 8 objetos y 160 elementos sumando cantidades.

REGLAS:
1. Hacé TODO lo que pide, con todas las operaciones que haga falta. Si dice "en todos los que hablo de X", una operación por cada segmento que corresponda.
2. Los números se refieren a la lista de arriba, sin correrse aunque borres alguno.
3. No toques lo que no pidió ni los segmentos FIJO, salvo que los nombre.
4. Si pide un video o una foto, usá "buscar", no texto ni 3D.
5. No inventes cifras ni datos en tarjetas o etiquetas: sólo lo que dijo en el video o en el pedido.
6. Si no se entiende o no se puede hacer con estas operaciones, "operaciones":[] y en "respuesta" una sola pregunta corta o qué sí podés hacer.`;
}

/** Descripción corta de lo que se ve en un segmento. */
export function queMuestra(v: TopVisual, archivo?: string): string {
  switch (v.kind) {
    case "stock": return `video buscado: ${v.query ?? ""}`;
    case "unsplash": return `foto buscada: ${v.query ?? ""}`;
    case "wiki": return `${v.videoUrl ? "video" : "imagen"} de Wikimedia: ${v.query ?? ""}`;
    case "imagen": return "imagen generada con IA";
    case "oficial": return `material oficial: ${v.query ?? ""}`;
    case "asset": return `archivo propio: ${archivo ?? "?"}`;
    case "escena3d": return `animación 3D${v.escena?.etiqueta ? `: ${v.escena.etiqueta}` : ""}`;
    case "explicador": return `tarjeta: ${v.text}`;
    default: return `texto animado: ${v.text.slice(0, 60)}`;
  }
}
