// ─── Explicadores: motor local ───────────────────────────────────────────────
//
// Lee la transcripción (palabras con tiempos) y encuentra los momentos que se
// pueden DIBUJAR: un dato, una comparación, un proceso, una definición o algo
// que se sincroniza. No llama a ninguna API ni cuesta nada.
//
// Regla madre (acordada en el debate Claude / Astra del 27/12/2026): ante la
// duda NO se pone tarjeta. Una tarjeta equivocada es peor que ver la cara.
//   · nunca se inventa una cifra, una etiqueta ni una relación
//   · se vetan negaciones, hipótesis y frases vacías ("lo que pasa", "algo")
//   · nombrar un tema no alcanza: tiene que estar EXPLICADO
//
// Funciones puras: las usan el front, el backend y scripts/qa.mjs.

import type { Explicador, TopVisual, TranscribedWord, TranscriptionResult } from "./video-types";

export interface Deteccion {
  atSec: number;
  durationSec: number;
  explicador: Explicador;
  motivo: string; // se muestra en el editor como "por qué"
}

/** Segundos mínimos en pantalla para que se llegue a leer. */
export const DURACION_MIN: Record<Explicador["tipo"], number> = {
  dato: 2.5, definicion: 3.5, comparacion: 4, proceso: 5, sincronizacion: 5,
};
const DURACION_MAX = 9;

export const LIMITES = { etiqueta: 48, lado: 32, paso: 34, concepto: 28, texto: 90, pasos: 4 };

// ─── Texto ───────────────────────────────────────────────────────────────────

export const normalizar = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9%°.,\s-]/g, " ").replace(/[.,]+(?=\s|$)/g, "").replace(/\s+/g, " ").trim();

const VACIAS = new Set(
  ("el la los las un una unos unas de del al a en y e o u que como mas es son ser esta estan este estos estas ese esa eso esto por para con sin sobre " +
   "yo tu ella nosotros ustedes ellos ellas mi mis su sus nos lo le les me te se si no ni pero porque cuando donde ya muy tan todo todos toda todas " +
   "entonces bueno eh ehh em o sea digamos tipo asi aca ahi alla hay fue era ha he han muchas muchos mucho mucha cosa cosas algo tambien ahora despues " +
   "era eran fue fueron sera seran estan estaba estaban tengo tenes tiene tienen dije dijo digo creo listo llega llegan habia habian " +
   "luego hoy cada uno otro otra otros otras cual cuales quien va van ir hace hacer puede pueden").split(" "),
);
/** Palabras que dejan una frase colgada si quedan al final. */
const COLGANTES = new Set(
  "el la los las un una unos unas de del al a en y e o u que como por para con sin sobre mi tu su sus nos se si no pero porque cuando donde muy mas es son lo le les me te cada entre hasta desde esta este esa ese ya ni sea".split(" "),
);
const VAGO = /\b(lo que pasa|que es lo|lo mismo|algo|cosas?|eso|esto|nada|importante|asi|re|obvio|un tema)\b/;

const palabrasUtiles = (s: string) => normalizar(s).split(" ").filter((w) => w.length > 2 && !VACIAS.has(w));

function recortarBordes(ws: string[]): string[] {
  let a = 0, b = ws.length;
  while (a < b && /^(y|e|o|u|que|pero|entonces|bueno|eh|se|a|de|en|la|el|los|las|un|una|si|ya|es|hay)$/.test(normalizar(ws[a]))) a++;
  while (b > a && COLGANTES.has(normalizar(ws[b - 1]))) b--;
  return ws.slice(a, b);
}
const limpio = (ws: string[]) => ws.join(" ").replace(/^[\s.,;:¿¡]+|[\s.,;:]+$/g, "");
/** Corta en palabra entera, sin dejar un conector colgado. */
function acortar(s: string, max: number): string {
  if (s.length <= max) return s;
  const ws = s.slice(0, max + 1).split(" ").slice(0, -1);
  while (ws.length > 1 && COLGANTES.has(normalizar(ws[ws.length - 1]))) ws.pop();
  return ws.join(" ");
}
/** Las muletillas de arranque ("bueno", "entonces") marcan que empezó otra idea. */
function hastaMuletilla(ws: string[]): string[] {
  const k = ws.findIndex((w, i) => i > 0 && /^(bueno|entonces|eh|ehh|digamos|pero|porque)$/.test(normalizar(w)));
  return k > 0 ? ws.slice(0, k) : ws;
}
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ─── Frases por pausa ────────────────────────────────────────────────────────
// Whisper no siempre trae puntuación en las palabras, así que las frases se
// cortan por pausas además de por puntos.

interface Frase { ini: number; fin: number } // índices de palabra, fin exclusivo

function frases(words: TranscribedWord[], pausa = 0.45): Frase[] {
  const out: Frase[] = [];
  let ini = 0;
  for (let i = 0; i < words.length; i++) {
    const sig = words[i + 1];
    if (!sig || sig.start - words[i].end >= pausa || /[.!?…]$/.test(words[i].word.trim())) {
      out.push({ ini, fin: i + 1 });
      ini = i + 1;
    }
  }
  return out;
}

// ─── Números ─────────────────────────────────────────────────────────────────

const UNIDADES: [RegExp, string][] = [
  [/^(grados|grado|°c?|ºc?)$/, "°"],
  [/^(%|porciento)$/, "%"],
  [/^(millones|millon)$/, "millones"],
  [/^(kilos|kilogramos|kg)$/, "kg"],
  [/^(kilometros|km)$/, "km"],
  [/^(metros|mts)$/, "metros"],
  [/^(litros)$/, "litros"],
  [/^(dolares|usd)$/, "dólares"],
  [/^(pesos)$/, "pesos"],
  [/^(euros)$/, "euros"],
  [/^(anos)$/, "años"], [/^(meses)$/, "meses"], [/^(semanas)$/, "semanas"], [/^(dias)$/, "días"],
  [/^(horas)$/, "horas"], [/^(minutos)$/, "minutos"], [/^(segundos)$/, "segundos"],
  [/^(veces)$/, "veces"], [/^(personas)$/, "personas"], [/^(empresas)$/, "empresas"],
  [/^(usuarios)$/, "usuarios"], [/^(clientes)$/, "clientes"], [/^(vistas)$/, "vistas"], [/^(empleados)$/, "empleados"],
];
const NUMEROS: Record<string, number> = {
  dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15,
  veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100,
  doscientos: 200, quinientos: 500, mil: 1000,
};

/** "1.500" → 1500 · "3,5" → 3.5 · "cien" → 100 · null si no es número. */
export function leerNumero(w: string): number | null {
  const n = normalizar(w).replace(/[%°$]/g, "");
  if (n in NUMEROS) return NUMEROS[n];
  if (/^\d{1,3}(\.\d{3})+$/.test(n)) return Number(n.replace(/\./g, ""));
  if (/^\d+([.,]\d+)?$/.test(n)) return Number(n.replace(",", "."));
  return null;
}
const numerosDe = (texto: string) => texto.split(/\s+/).map(leerNumero).filter((n): n is number => n !== null);

const HIPOTESIS = /\b(supongamos|ponele|imaginate|imaginense|como si|digamos que|por decir)\b/;

// ─── Detectores ──────────────────────────────────────────────────────────────

function detectarDatos(words: TranscribedWord[], fs: Frase[]): Deteccion[] {
  const out: Deteccion[] = [];
  const vistos = new Set<string>();
  for (const f of fs) {
    for (let i = f.ini; i < f.fin; i++) {
      const valor = leerNumero(words[i].word);
      if (valor === null) continue;
      let j = i + 1;
      let u = /%$/.test(words[i].word) ? "%" : /[°º]c?$/i.test(words[i].word) ? "°" : "";
      if (!u && j < f.fin) {
        const n1 = normalizar(words[j].word);
        if (n1 === "por" && j + 1 < f.fin && normalizar(words[j + 1].word) === "ciento") { u = "%"; j += 2; }
        else { u = UNIDADES.find(([re]) => re.test(n1))?.[1] ?? ""; if (u) j++; }
      }
      if (!u) continue; // sin unidad explícita no hay dato
      if (u === "°") {
        const esc = j < f.fin ? normalizar(words[j].word) : "";
        if (/^(centigrados|celsius|c)$/.test(esc)) { u = "°C"; j++; }
        else if (/^(fahrenheit|f)$/.test(esc)) { u = "°F"; j++; }
      }
      const antes = words.slice(Math.max(f.ini, i - 6), i).map((w) => w.word);
      const antesN = normalizar(antes.join(" "));
      if (/\b(no|ni|tampoco|nunca)\b/.test(normalizar(antes.slice(-3).join(" "))) || HIPOTESIS.test(antesN)) continue;
      // Referente: lo que sigue; si no dice nada, lo que venía antes.
      const despues = recortarBordes(hastaMuletilla(words.slice(j, Math.min(f.fin, j + 7)).map((w) => w.word)));
      const previo = recortarBordes(antes.slice(-5));
      const cola = palabrasUtiles(despues.join(" ")).length > 0 ? despues : previo;
      if (palabrasUtiles(cola.join(" ")).length === 0 || VAGO.test(normalizar(cola.join(" ")))) continue;
      const clave = `${valor}|${u}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      const condicion = cola === despues && /\bsi (llega|pasa|supera|baja|sube)\b/.test(antesN);
      const etiqueta = condicion ? `Si llega a ese valor, ${limpio(despues)}` : mayus(limpio(cola));
      out.push({
        atSec: words[i].start,
        durationSec: Math.max(DURACION_MIN.dato, words[f.fin - 1].end - words[i].start + 0.6),
        explicador: { tipo: "dato", valor, unidad: u, etiqueta: acortar(etiqueta, LIMITES.etiqueta) },
        motivo: `Dijiste un número con su unidad: ${limpio(words.slice(i, j).map((w) => w.word))}.`,
      });
    }
  }
  return out;
}

function detectarSincronizacion(words: TranscribedWord[], fs: Frase[]): Deteccion[] {
  const out: Deteccion[] = [];
  const texto = fs.map((f) => normalizar(words.slice(f.ini, f.fin).map((w) => w.word).join(" ")));
  for (let k = 0; k < fs.length; k++) {
    if (!/\b(sincroniz\w*|orquestad\w*|se acompasan|al unisono)\b/.test(texto[k]) || /\bno (se )?sincroniz/.test(texto[k])) continue;
    // Tiene que haberse explicado el ANTES: cada uno por su lado.
    let p = -1;
    for (let q = k; q >= 0 && words[fs[k].fin - 1].end - words[fs[q].ini].start < 16; q--) {
      if (/\b(propio ritmo|aleatori\w*|desfasad\w*|por su lado|desordenad\w*)\b/.test(texto[q])) { p = q; break; }
    }
    if (p < 0) continue;
    const ini = words[fs[p].ini].start;
    const fin = words[fs[k].fin - 1].end;
    if (out.length > 0 && ini - (out[out.length - 1].atSec + out[out.length - 1].durationSec) < 15) continue;
    out.push({
      atSec: ini,
      durationSec: Math.min(DURACION_MAX, Math.max(DURACION_MIN.sincronizacion, fin - ini + 0.8)),
      explicador: {
        tipo: "sincronizacion",
        antes: /propio ritmo/.test(texto[p]) ? "Cada uno a su ritmo" : /aleatori/.test(texto[p]) ? "Parece aleatorio" : "Cada uno por su lado",
        despues: "Todos sincronizados",
      },
      motivo: "Explicaste cómo algo que arranca desordenado termina sincronizado.",
    });
  }
  return out;
}

const MARCA_PASO = /^(primero|segundo|tercero|cuarto|luego|despues|finalmente|ultimo)$/;

function detectarProcesos(words: TranscribedWord[]): Deteccion[] {
  const out: Deteccion[] = [];
  for (let i = 0; i < words.length; i++) {
    if (normalizar(words[i].word) !== "primero") continue;
    const marcas = [i];
    for (let j = i + 1; j < words.length && words[j].start - words[marcas[marcas.length - 1]].start < 12 && words[j].start - words[i].start < 30; j++) {
      const n = normalizar(words[j].word);
      // "10 segundos" / "un segundo" no son el paso dos.
      if (n === "segundo" && /^(un|el|cada|por)$/.test(normalizar(words[j - 1].word))) continue;
      if (MARCA_PASO.test(n) && n !== "primero") marcas.push(j);
    }
    if (marcas.length < 2) continue;
    const pasos: string[] = [];
    for (let k = 0; k < Math.min(marcas.length, LIMITES.pasos); k++) {
      const desde = marcas[k] + 1;
      let hasta = Math.min(words.length, marcas[k + 1] ?? words.length, desde + 6);
      for (let q = desde; q < hasta - 1; q++) if (words[q + 1].start - words[q].end > 0.45 || /[.,;]$/.test(words[q].word)) { hasta = q + 1; break; }
      const t = limpio(recortarBordes(words.slice(desde, hasta).map((w) => w.word)));
      if (palabrasUtiles(t).length === 0 || VAGO.test(normalizar(t)) || /\bno\b/.test(normalizar(t))) break;
      pasos.push(acortar(mayus(t), LIMITES.paso));
    }
    if (pasos.length < 2) continue;
    const ultima = marcas[pasos.length - 1];
    out.push({
      atSec: words[i].start,
      durationSec: Math.min(DURACION_MAX, Math.max(DURACION_MIN.proceso, words[ultima].end - words[i].start + 2)),
      explicador: { tipo: "proceso", pasos },
      motivo: `Enumeraste ${pasos.length} pasos en orden.`,
    });
    i = ultima;
  }
  return out;
}

function detectarComparaciones(words: TranscribedWord[], fs: Frase[]): Deteccion[] {
  const out: Deteccion[] = [];
  const lado = (ws: string[]) => {
    const t = limpio(recortarBordes(ws));
    return palabrasUtiles(t).length > 0 && !VAGO.test(normalizar(t)) ? acortar(mayus(t), LIMITES.lado) : null;
  };
  for (const f of fs) {
    const ws = words.slice(f.ini, f.fin).map((w) => w.word);
    const ns = ws.map(normalizar);
    let a: string | null = null, b: string | null = null, k = -1;
    const d = ns.findIndex((n, i) => n === "diferencia" && ns[i + 1] === "entre");
    if (d >= 0) {
      const y = ns.findIndex((n, i) => i > d + 2 && (n === "y" || n === "e"));
      if (y > 0) { a = lado(ws.slice(d + 2, y).slice(0, 4)); b = lado(ws.slice(y + 1, y + 5)); k = d; }
    } else {
      const v = ns.findIndex((n, i) => i > 0 && (n === "versus" || n === "vs"));
      if (v > 0) { a = lado(ws.slice(Math.max(0, v - 3), v)); b = lado(ws.slice(v + 1, v + 4)); k = Math.max(0, v - 3); }
    }
    if (!a || !b || k < 0 || normalizar(a) === normalizar(b)) continue;
    const at = words[f.ini + k].start;
    out.push({
      atSec: at,
      durationSec: Math.min(DURACION_MAX, Math.max(DURACION_MIN.comparacion, words[f.fin - 1].end - at + 0.8)),
      explicador: { tipo: "comparacion", a, b },
      motivo: "Comparaste dos cosas nombrándolas.",
    });
  }
  return out;
}

function detectarDefiniciones(words: TranscribedWord[], fs: Frase[]): Deteccion[] {
  const out: Deteccion[] = [];
  const todo = normalizar(words.map((w) => w.word).join(" "));
  const vistos = new Set<string>();
  for (const f of fs) {
    const ws = words.slice(f.ini, f.fin).map((w) => w.word);
    const ns = ws.map(normalizar);
    for (let i = 1; i < ns.length; i++) {
      const dos = `${ns[i]} ${ns[i + 1] ?? ""}`;
      const salto = /^(es un|es una|son un|son una|significa que|sirve para|consiste en)$/.test(dos) ? (/^(es|son) /.test(dos) ? 1 : 2) : 0;
      if (!salto) continue;
      // Concepto: la palabra pegada al verbo. No puede ser vacía ni un pronombre,
      // y tiene que ser tema del video (nombre propio o repetido).
      const c = ns[i - 1];
      if (VACIAS.has(c) || c.length < 3 || leerNumero(c) !== null) continue;
      if (/^(no|nunca|tampoco)$/.test(ns[i - 2] ?? "")) continue;
      const propio = i - 1 > 0 && /^[A-ZÁÉÍÓÚÑ]/.test(ws[i - 1]);
      if (!propio && todo.split(" ").filter((w) => w === c).length < 2) continue;
      if (vistos.has(c)) continue;
      const exp = ws.slice(i + salto, i + salto + 13);
      while (exp.length && COLGANTES.has(normalizar(exp[exp.length - 1]))) exp.pop();
      const t = limpio(exp);
      if (palabrasUtiles(t).length < 3 || VAGO.test(normalizar(t)) || t.length > LIMITES.texto) continue;
      vistos.add(c);
      const at = words[f.ini + i - 1].start;
      out.push({
        atSec: at,
        durationSec: Math.min(DURACION_MAX, Math.max(DURACION_MIN.definicion, words[f.fin - 1].end - at + 0.8)),
        explicador: { tipo: "definicion", concepto: mayus(limpio([ws[i - 1]])).slice(0, LIMITES.concepto), texto: mayus(t) },
        motivo: `Definiste “${limpio([ws[i - 1]])}”.`,
      });
      break;
    }
  }
  return out;
}

/** Todos los momentos dibujables, sin pisarse. Si dos chocan gana el más explicativo. */
export function detectarExplicadores(t: Pick<TranscriptionResult, "words" | "duration">): Deteccion[] {
  const words = t.words ?? [];
  if (words.length < 4) return [];
  const fs = frases(words);
  const orden = [
    ...detectarSincronizacion(words, fs),
    ...detectarProcesos(words),
    ...detectarComparaciones(words, fs),
    ...detectarDatos(words, fs),
    ...detectarDefiniciones(words, fs),
  ];
  const total = t.duration || words[words.length - 1].end;
  const elegidas: Deteccion[] = [];
  for (const d of orden) {
    const dur = Math.min(d.durationSec, DURACION_MAX, total - d.atSec);
    if (dur < DURACION_MIN[d.explicador.tipo] * 0.8) continue;
    if (elegidas.some((e) => d.atSec < e.atSec + e.durationSec && d.atSec + dur > e.atSec)) continue;
    elegidas.push({ ...d, atSec: +d.atSec.toFixed(2), durationSec: +dur.toFixed(2) });
  }
  return elegidas.sort((a, b) => a.atSec - b.atSec);
}

// ─── Validación (también para lo que proponga una IA) ────────────────────────

const str = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  return s.length > 0 && s.length <= max ? s : null;
};

/**
 * Acepta un explicador sólo si está completo, entra en la tarjeta y sale de lo
 * que se dijo (`contexto`): cada cifra tiene que estar dicha y al menos la
 * mitad de las palabras con contenido también. Devuelve el motivo del rechazo.
 */
export function validarExplicador(e: unknown, contexto: string): { ok: true; valor: Explicador } | { ok: false; motivo: string } {
  const no = (motivo: string) => ({ ok: false as const, motivo });
  if (!e || typeof e !== "object") return no("la IA no mandó los datos de la tarjeta");
  const o = e as Record<string, unknown>;
  let valor: Explicador;
  let textos: string[];
  switch (o.tipo) {
    case "dato": {
      const unidad = str(o.unidad, 14), etiqueta = str(o.etiqueta, LIMITES.etiqueta);
      if (typeof o.valor !== "number" || !Number.isFinite(o.valor) || !unidad || !etiqueta) return no("al dato le falta número, unidad o a qué se refiere");
      if (!numerosDe(contexto).includes(o.valor)) return no(`la cifra ${o.valor} no se dijo en el video`);
      valor = { tipo: "dato", valor: o.valor, unidad, etiqueta }; textos = [etiqueta];
      break;
    }
    case "comparacion": {
      const a = str(o.a, LIMITES.lado), b = str(o.b, LIMITES.lado);
      if (!a || !b || normalizar(a) === normalizar(b)) return no("la comparación necesita dos lados distintos y cortos");
      valor = { tipo: "comparacion", a, b, atributo: str(o.atributo, LIMITES.etiqueta) ?? undefined }; textos = [a, b];
      break;
    }
    case "proceso": {
      const pasos = Array.isArray(o.pasos) ? o.pasos.map((p) => str(p, LIMITES.paso)) : [];
      if (pasos.length < 2 || pasos.length > LIMITES.pasos || pasos.some((p) => !p)) return no(`el proceso necesita de 2 a ${LIMITES.pasos} pasos cortos`);
      valor = { tipo: "proceso", pasos: pasos as string[] }; textos = pasos as string[];
      break;
    }
    case "definicion": {
      const concepto = str(o.concepto, LIMITES.concepto), texto = str(o.texto, LIMITES.texto);
      if (!concepto || !texto) return no("a la definición le falta el concepto o la explicación, o es muy larga");
      valor = { tipo: "definicion", concepto, texto }; textos = [concepto, texto];
      break;
    }
    case "sincronizacion": {
      if (!/sincroniz|orquest|a la (misma )?vez|unison/.test(normalizar(contexto))) return no("no se habla de algo que se sincroniza");
      const antes = str(o.antes, LIMITES.etiqueta), despues = str(o.despues, LIMITES.etiqueta);
      if (!antes || !despues) return no("falta el antes o el después");
      return { ok: true, valor: { tipo: "sincronizacion", antes, despues } };
    }
    default: return no("tipo de tarjeta desconocido");
  }
  const raices = new Set(palabrasUtiles(contexto).map((w) => w.slice(0, 5)));
  const dichos = textos.flatMap(palabrasUtiles);
  const cifras = numerosDe(textos.join(" "));
  const dichas = numerosDe(contexto);
  if (cifras.some((n) => !dichas.includes(n))) return no("la tarjeta tiene una cifra que no se dijo");
  if (dichos.length === 0 || dichos.filter((w) => raices.has(w.slice(0, 5))).length / dichos.length < 0.5) return no("la tarjeta dice cosas que no se dijeron");
  return { ok: true, valor };
}

/** Lo que se dijo alrededor de un momento: el contexto contra el que se valida. */
export function contextoDe(words: TranscribedWord[], desde: number, hasta: number, margen = 8): string {
  return words.filter((w) => w.end >= desde - margen && w.start <= hasta + margen).map((w) => w.word).join(" ");
}

/** Texto corto del explicador, para la lista del editor y el respaldo. */
export function resumenExplicador(e: Explicador): string {
  switch (e.tipo) {
    case "dato": return `${e.valor.toLocaleString("es-AR")} ${e.unidad} · ${e.etiqueta}`;
    case "comparacion": return `${e.a} vs. ${e.b}`;
    case "proceso": return e.pasos.join(" → ");
    case "definicion": return `${e.concepto}: ${e.texto}`;
    case "sincronizacion": return `${e.antes} → ${e.despues}`;
  }
}

/**
 * Mete las detecciones en la línea de tiempo. No toca lo que fijó o subió el
 * usuario (bloqueados, material propio), ni el material oficial, ni otro
 * explicador: sólo reemplaza relleno (stock, fotos, texto).
 */
export function aplicarExplicadores(visuals: TopVisual[], detecciones: Deteccion[]): TopVisual[] {
  let out = visuals.map((v) => ({ ...v }));
  for (const d of detecciones) {
    const fin = d.atSec + d.durationSec;
    const intocable = out.some((v) => (v.locked || v.kind === "asset" || v.kind === "oficial" || v.kind === "explicador") && v.atSec < fin - 0.05 && v.atSec + v.durationSec > d.atSec + 0.05);
    if (intocable) continue;
    const nuevo: TopVisual[] = [];
    for (const v of out) {
      const vFin = v.atSec + v.durationSec;
      if (vFin <= d.atSec || v.atSec >= fin) { nuevo.push(v); continue; }
      if (v.atSec < d.atSec) nuevo.push({ ...v, durationSec: +(d.atSec - v.atSec).toFixed(2) });
      if (vFin > fin) nuevo.push({ ...v, atSec: +fin.toFixed(2), durationSec: +(vFin - fin).toFixed(2) });
    }
    nuevo.push({ atSec: d.atSec, durationSec: d.durationSec, kind: "explicador", explicador: d.explicador, text: resumenExplicador(d.explicador), importancia: "alta", razon: d.motivo });
    nuevo.sort((a, b) => a.atSec - b.atSec);
    // Los retazos de menos de 0,8 s parpadean: se los queda el vecino de antes.
    out = [];
    for (const v of nuevo) {
      const prev = out[out.length - 1];
      if (v.durationSec < 0.8 && prev && !v.locked) prev.durationSec = +(v.atSec + v.durationSec - prev.atSec).toFixed(2);
      else out.push(v);
    }
  }
  return out;
}
