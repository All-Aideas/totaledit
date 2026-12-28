// ─── Mezcla: que siempre pase algo distinto arriba ───────────────────────────
//
// Pedido de César (28/12/2026): "me gustaba la parte que iba a buscar videos e
// imágenes, no me achiques el scope". El día anterior las tarjetas dibujadas
// habían quedado con prioridad sobre la búsqueda y casi no aparecían videos.
//
// Regla: buscar es la BASE del video; 3D, tarjetas y texto son el condimento.
// La IA propone y esta función garantiza la mezcla. Pura, sin IA ni red.

import { normalizar } from "./explicadores.ts";
import { plantillaPara } from "./escena3d.ts";
import type { TopStrategy, TopVisual } from "./video-types";

/** Techo de cada cosa que NO es material buscado, como parte de los segmentos. */
export const TECHO: Partial<Record<TopStrategy, number>> = { escena3d: 0.2, explicador: 0.2, kinetic: 0.12 };
const BUSCADAS: TopStrategy[] = ["stock", "wiki", "unsplash"];

export interface Decision { tratamiento: TopStrategy; importancia?: "alta" | "media" | "baja"; tieneNombre?: boolean; texto: string }

/**
 * Ajusta los tratamientos: recorta lo que pasa del techo (primero lo menos
 * importante), corta las repeticiones y suma al menos una escena 3D si el tema
 * da. Lo que sale se reemplaza por algo buscado. Devuelve sólo los tratamientos.
 */
export function mezclar(ds: Decision[], disponibles: TopStrategy[]): TopStrategy[] {
  const out = ds.map((d) => d.tratamiento);
  const buscadas = BUSCADAS.filter((b) => disponibles.includes(b));
  if (buscadas.length === 0 || ds.length === 0) return out;

  /** Buscada distinta de los vecinos. Lo que tiene nombre propio va a Wikimedia. */
  const reemplazo = (i: number): TopStrategy => {
    if (ds[i].tieneNombre && buscadas.includes("wiki") && out[i - 1] !== "wiki") return "wiki";
    const vecinas = [out[i - 1], out[i + 1]];
    const orden = i % 3 === 2 ? ["unsplash", "stock", "wiki"] : ["stock", "unsplash", "wiki"];
    const ops = orden.filter((b): b is TopStrategy => buscadas.includes(b as TopStrategy) && (b !== "wiki" || !!ds[i].tieneNombre));
    return ops.find((b) => !vecinas.includes(b)) ?? ops[0] ?? buscadas[0];
  };
  const peso = { baja: 0, media: 1, alta: 2 } as const;

  // 1) Techos.
  for (const [k, parte] of Object.entries(TECHO) as [TopStrategy, number][]) {
    const cupo = Math.max(1, Math.round(ds.length * parte));
    const son = out.map((t, i) => ({ t, i })).filter((x) => x.t === k);
    son.sort((a, b) => peso[ds[a.i].importancia ?? "media"] - peso[ds[b.i].importancia ?? "media"] || b.i - a.i);
    // Todos los de más, y también los pegados entre sí.
    const sobran = son.slice(0, Math.max(0, son.length - cupo)).map((x) => x.i);
    for (const i of sobran) out[i] = reemplazo(i);
    for (let i = 1; i < out.length; i++) if (out[i] === k && out[i - 1] === k) out[i] = reemplazo(i);
  }
  // 2) Que haya 3D donde el tema da y no lo propuso la IA: uno cada ~8 segmentos.
  if (disponibles.includes("escena3d")) {
    const quiero = Math.max(1, Math.floor(ds.length / 8));
    let hay = out.filter((t) => t === "escena3d").length;
    for (let i = 1; i < ds.length && hay < quiero; i++) {
      const cerca = out.slice(Math.max(0, i - 4), i + 5).includes("escena3d");
      if (!cerca && BUSCADAS.includes(out[i]) && plantillaPara(ds[i].texto)) { out[i] = "escena3d"; hay++; }
    }
  }
  // 3) Nunca tres seguidas de la misma fuente.
  for (let i = 2; i < out.length; i++) {
    if (out[i] === out[i - 1] && out[i] === out[i - 2] && BUSCADAS.includes(out[i])) {
      const otra = buscadas.find((b) => b !== out[i] && (b !== "wiki" || ds[i].tieneNombre));
      if (otra) out[i] = otra;
    }
  }
  return out;
}

// ─── Sin IA ──────────────────────────────────────────────────────────────────

const VACIAS = new Set(("el la los las un una unos unas de del al a en y e o u que como mas es son ser esta estan este estos esa eso esto por para con sin sobre yo tu ella nosotros ustedes ellos mi mis su sus nos lo le les me te se si no ni pero porque cuando donde ya muy tan todo todos toda todas entonces bueno eh em sea digamos tipo asi aca ahi alla hay fue era ha he han mucho mucha muchos muchas cosa cosas algo tambien ahora despues tengo tienen dije dijo creo listo hacer hace puede pueden vamos voy ver mira gente parte forma manera ejemplo realmente siempre nunca cada otro otra primero segundo hoy dia llega valor suena").split(" "));

/** Temas de sus videos → búsqueda que en un banco de videos trae algo bueno. */
const TEMAS: [RegExp, string][] = [
  [/luciernaga/, "fireflies night forest"], [/planta industrial|plantas industriales|refineria|industria/, "industrial plant"], [/fabrica|produccion/, "factory production line"],
  [/inteligencia artificial|\bia\b|algoritmo/, "artificial intelligence technology"], [/robot/, "robot arm"], [/datos|informacion/, "data center servers"], [/sensor|medicion/, "sensor control panel"],
  [/alarma/, "warning light alarm"], [/temperatura|calor|grados/, "thermometer heat"], [/energia|electric/, "power lines energy"], [/petroleo|combustible|nafta/, "oil refinery"], [/camion|cisterna/, "tanker truck road"],
  [/corazon|latido/, "heartbeat monitor"], [/cerebro|neurona/, "brain scan"], [/aplaud|aplauso/, "crowd clapping"], [/reloj|tiempo/, "clock timelapse"], [/puente/, "bridge"], [/musica|orquesta/, "orchestra"],
  [/ventas|cliente|negocio/, "business meeting"], [/dinero|plata\b|precio/, "money counting"], [/ciudad|calle/, "city street timelapse"], [/campo|trigo|agro|cosecha/, "wheat field harvest"], [/alimento|comida/, "food production"],
  [/estudi|universidad|alumno/, "students university"], [/codigo|programa/, "programming code screen"], [/celular|redes sociales/, "person using smartphone"], [/agua|rio|mar\b/, "water waves"], [/salud|medic|hospital/, "doctor hospital"],
  [/ciencia|cientific|investiga|experimento/, "scientist laboratory"], [/futuro|innova/, "futuristic technology"], [/equipo|trabaj/, "team working office"],
];
/** Cosas con nombre: van a Wikimedia, que tiene la simulación o la foto real. */
const NOMBRADAS: [RegExp, string][] = [[/kuramoto/, "Kuramoto model"], [/sincroniz/, "metronome synchronization"], [/red neuronal|redes neuronales/, "neural network animation"], [/electrolisis/, "electrolysis"], [/corrosion/, "corrosion metal"]];

/** Qué buscar para un texto, sin IA: tema conocido o las dos palabras con más peso. */
export function consultaLocal(texto: string): { query: string; nombre: boolean } {
  const s = normalizar(texto);
  const n = NOMBRADAS.find(([r]) => r.test(s));
  if (n) return { query: n[1], nombre: true };
  const t = TEMAS.find(([r]) => r.test(s));
  if (t) return { query: t[1], nombre: false };
  const ws = [...new Set(s.split(" ").filter((w) => w.length > 4 && !VACIAS.has(w)))].sort((a, b) => b.length - a.length).slice(0, 2);
  return { query: ws.join(" ") || "abstract technology background", nombre: false };
}

/** Los explicadores del motor local no pueden comerse el video: hasta el techo, los primeros de cada zona. */
export function limitarExplicadores<T extends { atSec: number }>(ds: T[], visuals: TopVisual[]): T[] {
  const ya = visuals.filter((v) => v.kind === "explicador").length;
  const cupo = Math.max(3, Math.round(visuals.length * (TECHO.explicador ?? 0.2))) - ya;
  return ds.slice(0, Math.max(0, cupo));
}
