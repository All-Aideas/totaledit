#!/usr/bin/env node
// Pruebas de explicadores, subtítulos, aire, versiones cortas y control previo.
// Sin keys, sin red, sin servidor:  npm run qa:logica
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aplicarExplicadores, detectarExplicadores, leerNumero, validarExplicador } from "../src/lib/explicadores.ts";
import { dirigirAire, encuadreAuto, huecoArriba, partirSubtitulos, revisarEdicion, sugerirVersiones, ySubtituloCara } from "../src/lib/edicion.ts";
import { aplicarCortes, applyTrim, layoutEn, progresoPantalla } from "../src/lib/video-trim.ts";

const caso = JSON.parse(readFileSync(new URL("./casos/kuramoto.json", import.meta.url), "utf8"));
/** Texto → palabras de 0,3 s. "|" es una pausa de 0,8 s. */
const T = (texto) => {
  let t = 0; const words = [];
  for (const w of texto.split(/\s+/)) { if (w === "|") { t += 0.8; continue; } words.push({ word: w, start: +t.toFixed(2), end: +(t + 0.28).toFixed(2) }); t += 0.3; }
  return { words, text: texto.replace(/\|/g, ""), duration: t + 6, language: "es" };
};
const tipos = (texto) => detectarExplicadores(T(texto)).map((d) => d.explicador.tipo);
const uno = (texto) => detectarExplicadores(T(texto))[0]?.explicador;

let ok = 0; const fallas = [];
const prueba = (nombre, f) => { try { f(); ok++; console.log(`  ✓ ${nombre}`); } catch (e) { fallas.push(nombre); console.log(`  ✗ ${nombre}\n      ${String(e.message).split("\n").slice(0, 6).join("\n      ")}`); } };

console.log("\nExplicadores");
prueba("video real: encuentra la sincronización y los 100 °C, y nada inventado", () => {
  const d = detectarExplicadores(caso);
  assert.deepEqual(d.map((x) => x.explicador.tipo), ["sincronizacion", "sincronizacion", "dato"]);
  assert.deepEqual(d[2].explicador, { tipo: "dato", valor: 100, unidad: "°C", etiqueta: "Si llega a ese valor, suena una alarma" });
});
prueba("dato: porcentaje, número en palabras y miles", () => {
  assert.equal(uno("el 80% de los proyectos fracasa").unidad, "%");
  assert.equal(uno("el treinta por ciento de las empresas usa sensores").valor, 30);
  assert.equal(leerNumero("1.500"), 1500); assert.equal(leerNumero("3,5"), 3.5); assert.equal(leerNumero("hola"), null);
});
prueba("dato: sin unidad, sin referente, negado o hipotético no aparece", () => {
  for (const t of ["tengo 3 y listo entonces", "eran como 100 grados", "no son 100 grados de temperatura", "ponele que llega a 50 grados el horno"]) assert.deepEqual(tipos(t), [], t);
});
prueba("dato: la misma cifra no se repite", () => assert.equal(tipos("llega a 100 grados el horno | bueno | llega a 100 grados el horno").length, 1));
prueba("proceso: pasos en orden", () => {
  assert.deepEqual(uno("primero medís los sensores | después buscás el patrón | finalmente avisás la falla").pasos, ["Medís los sensores", "Buscás el patrón", "Avisás la falla"]);
});
prueba("proceso: 'un segundo' no es el paso dos, y un paso solo no alcanza", () => assert.deepEqual(tipos("primero esperá un segundo que te muestro"), []));
prueba("comparación: necesita los dos lados", () => {
  assert.deepEqual(uno("la diferencia entre alarma fija y aviso anticipado"), { tipo: "comparacion", a: "Alarma fija", b: "Aviso anticipado" });
  assert.deepEqual(tipos("hay una diferencia muy grande en todo esto"), []);
});
prueba("definición: tema repetido y explicación con contenido", () => {
  assert.equal(uno("Kuramoto es un modelo matemático que explica osciladores acoplados | por eso Kuramoto sirve").concepto, "Kuramoto");
  assert.deepEqual(tipos("esto es una cosa importante para todos nosotros | esto sirve"), []);
});
prueba("nombrar Kuramoto no dispara ningún dibujo", () => assert.deepEqual(tipos("hoy vamos a hablar de Kuramoto | Kuramoto me parece muy interesante"), []));
prueba("IA: se descarta la cifra o la etiqueta que no se dijo", () => {
  const ctx = "si llega a 100 grados centígrados suena una alarma en la planta";
  assert.equal(validarExplicador({ tipo: "dato", valor: 100, unidad: "°C", etiqueta: "Suena una alarma" }, ctx).ok, true);
  assert.equal(validarExplicador({ tipo: "dato", valor: 80, unidad: "%", etiqueta: "Suena una alarma" }, ctx).ok, false);
  assert.equal(validarExplicador({ tipo: "definicion", concepto: "Blockchain", texto: "Registro distribuido inmutable" }, ctx).ok, false);
  assert.equal(validarExplicador({ tipo: "proceso", pasos: ["uno"] }, ctx).ok, false);
  for (const basura of [null, undefined, "x", {}, { tipo: "otro" }, { tipo: "proceso", pasos: "no" }]) assert.equal(validarExplicador(basura, ctx).ok, false);
});
prueba("no pisa bloqueados ni material propio, y no deja huecos", () => {
  const vs = [{ atSec: 0, durationSec: 16, kind: "stock", text: "" }, { atSec: 16, durationSec: 6, kind: "stock", text: "", locked: true }, { atSec: 22, durationSec: 70, kind: "kinetic", text: "" }, { atSec: 92, durationSec: 83, kind: "stock", text: "" }];
  const out = aplicarExplicadores(vs, detectarExplicadores(caso));
  assert.ok(out.some((v) => v.locked && v.atSec === 16 && v.durationSec === 6));
  assert.equal(out.filter((v) => v.kind === "explicador").length, 2);
  let c = 0; for (const v of out) { assert.ok(Math.abs(v.atSec - c) < 0.03, `hueco en ${c}`); c = v.atSec + v.durationSec; }
  assert.ok(Math.abs(c - 175) < 0.1);
});

console.log("\nSubtítulos por frases");
prueba("no pierde ni repite palabras, entra en 2 líneas y no se pisa", () => {
  const f = partirSubtitulos(caso.words);
  assert.equal(f.flatMap((x) => x.words).length, caso.words.length);
  for (const x of f) { const n = x.words.map((w) => w.word).join(" ").length; assert.ok(n <= 36 || x.words.length === 1, `${n} letras`); }
  for (let i = 1; i < f.length; i++) assert.ok(f[i].start >= f[i - 1].end - 0.31);
});
prueba("casi nunca cierra en un conector", () => {
  const malas = partirSubtitulos(T("nos ayuda a entender que este fenómeno de cuerpos que van por la planta se ordena de a poco en el tiempo").words).slice(0, -1).filter((x) => /^(de|que|la|el|a|y|por|se|en)$/.test(x.words.at(-1).word));
  assert.equal(malas.length, 0);
});
prueba("al quitar silencios no pega dos frases distintas", () => {
  const cortes = [{ startSec: 14.2, endSec: 15.3, motivo: "silencio" }];
  const { transcription } = aplicarCortes(caso, { title: "", caption: "", hashtags: [], effects: [] }, {}, cortes);
  const f = partirSubtitulos(transcription.words).map((x) => x.words.map((w) => w.word).join(" "));
  assert.ok(f.some((x) => x.startsWith("fíjense")), f.slice(0, 10).join(" / "));
});
prueba("sin palabras no rompe", () => assert.deepEqual(partirSubtitulos([]), []));

console.log("\nAire y portada");
const rostro = { aspecto: 0.5625, muestras: Array.from({ length: 10 }, (_, i) => ({ t: i * 5, x: 0.2, y: 0.48, w: 0.6, h: 0.34 })) };
const alta = { aspecto: 0.5625, muestras: [{ t: 0, x: 0.2, y: 0.2, w: 0.6, h: 0.34 }] };
prueba("la tarjeta termina arriba del pelo", () => {
  const h = huecoArriba(rostro, 0, 5);
  assert.ok(h && h.top + h.height <= (0.48 - 0.34 * 0.36) * 1920 - 59);
});
prueba("sin lugar o sin cara, no hay tarjeta flotante", () => { assert.equal(huecoArriba(alta, 0, 5), null); assert.equal(huecoArriba(undefined, 0, 5), null); });
prueba("director: explicador y texto → cara; foto → dividida; lo del usuario manda", () => {
  const v = (kind, extra = {}) => ({ atSec: 0, durationSec: 4, kind, text: "", ...extra });
  assert.deepEqual(dirigirAire([v("explicador"), v("kinetic"), v("stock"), v("kinetic", { pantalla: "dividida" })], rostro).map((x) => x.pantalla), ["cara", "cara", undefined, "dividida"]);
  assert.equal(dirigirAire([v("explicador")], alta)[0].pantalla, undefined);
});
prueba("el cuadro 0 arranca en su lugar, sin media animación", () => {
  const vs = [{ atSec: 0, durationSec: 5, kind: "kinetic", text: "", pantalla: "cara" }];
  assert.equal(progresoPantalla(0, vs, "cara"), 1); assert.ok(progresoPantalla(4.9, vs, "cara") < 1);
  assert.equal(layoutEn(0, vs, { layout: "aire" }), "split");
});
prueba("subtítulo dentro de la zona que TikTok no tapa", () => assert.ok(ySubtituloCara(rostro) <= 1560));
prueba("pantalla dividida: centra la cara en el panel", () => { assert.equal(encuadreAuto(undefined), null); const y = encuadreAuto(rostro); assert.ok(y > 60 && y < 85, String(y)); });
prueba("el rostro acompaña al recorte y a los cortes", () => {
  const a = { title: "x", caption: "", hashtags: [], effects: [], rostro };
  const r = applyTrim({ ...caso }, a, { trimStartSec: 10, trimEndSec: 40 });
  assert.equal(r.analysis.rostro.muestras[0].t, 0);
  const c = aplicarCortes(r.transcription, r.analysis, {}, [{ startSec: 0, endSec: 5, motivo: "silencio" }]);
  assert.equal(c.analysis.rostro.muestras.at(-1).t, 25);
});

console.log("\nVersiones cortas y control previo");
prueba("30/60/90 s dentro del video y sin arrancar en un conector", () => {
  const vs = aplicarExplicadores([{ atSec: 0, durationSec: 174.98, kind: "kinetic", text: "" }], detectarExplicadores(caso));
  const v = sugerirVersiones(caso, vs);
  assert.deepEqual(v.map((x) => x.objetivo), [30, 60, 90]);
  for (const x of v) { const d = x.endSec - x.startSec; assert.ok(d >= x.objetivo * 0.8 && d <= x.objetivo * 1.1 + 0.5 && x.endSec <= caso.duration); assert.ok(!/^(y|pero|entonces|bueno)\b/i.test(x.arranca), x.arranca); }
});
prueba("un video corto no ofrece versiones más largas que él", () => assert.deepEqual(sugerirVersiones({ ...T("hola que tal"), duration: 20 }), []));
prueba("control: marca portada apagada, huecos y falta de cara", () => {
  const form = { objective: "virality", tone: "conversational", format: "9:16", layout: "aire", subtitleStyle: "frases", effects: [], portada: false };
  const a = { title: "Título", caption: "", hashtags: [], effects: [], topVisuals: [{ atSec: 5, durationSec: 10, kind: "kinetic", text: "" }] };
  const t = revisarEdicion(caso, a, form).filter((x) => x.nivel === "aviso").map((x) => x.texto).join(" ");
  assert.match(t, /portada/); assert.match(t, /hueco/); assert.match(t, /cara/);
  const bien = revisarEdicion({ ...caso, duration: 60, words: caso.words.filter((w) => w.end < 60) }, { ...a, rostro, topVisuals: [{ atSec: 0, durationSec: 60, kind: "kinetic", text: "" }] }, { ...form, portada: true });
  assert.ok(bien.every((x) => x.nivel === "ok"), JSON.stringify(bien));
});

console.log(`\n${ok} ok · ${fallas.length} fallas\n`);
process.exit(fallas.length ? 1 : 0);
