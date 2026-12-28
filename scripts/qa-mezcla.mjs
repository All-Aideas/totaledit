#!/usr/bin/env node
// Pruebas de la búsqueda, la mezcla, el 3D, el zoom y el bot. Sin keys, red ni servidor.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { acabadoDicho, aces, EFECTOS, nivelesDe, tablaAces, tablaColor, todos } from "../src/lib/acabado.ts";
import { aplicarOps, conIds, entenderLocal, promptBot, segmentoDe, validarOps } from "../src/lib/asistente.ts";
import { elegir, leerCommons, pareceCastellano } from "../src/lib/busqueda.ts";
import { ANIMACIONES, DISPOSICIONES, MAX_ELEMENTOS, PLANTILLAS_3D, paresConectados, pisoDe, plantillaPara, posicionCamara, transformar, validarEscena } from "../src/lib/escena3d.ts";
import { consultaLocal, limitarExplicadores, mezclar } from "../src/lib/mezcla.ts";
import { camaraDe, camaraImagen, CAMARAS, capasTransicion, TRANSICIONES, transicionDe } from "../src/lib/movimiento.ts";
import { mapearTiempo, sinColita, tiempoOriginal } from "../src/lib/video-trim.ts";

let ok = 0; const fallas = [];
const prueba = (n, f) => { try { f(); ok++; console.log(`  ✓ ${n}`); } catch (e) { fallas.push(n); console.log(`  ✗ ${n}\n      ${String(e.message).split("\n").slice(0, 12).join("\n      ")}`); } };
const TODAS = ["asset", "stock", "wiki", "unsplash", "escena3d", "explicador", "kinetic"];
const BUSCADAS = ["stock", "wiki", "unsplash"];
const D = (tratamiento, mas = {}) => ({ tratamiento, texto: "algo cualquiera", ...mas });

console.log("\nMezcla: buscar es la base");
prueba("si la IA manda todo a tarjetas, más de la mitad vuelve a ser video o foto", () => {
  const r = mezclar(Array.from({ length: 20 }, () => D("explicador")), TODAS);
  assert.ok(r.filter((t) => BUSCADAS.includes(t)).length >= 12, r.join());
  assert.ok(r.filter((t) => t === "explicador").length <= 4, r.join());
});
prueba("nunca tres seguidos de la misma fuente ni dos tarjetas pegadas", () => {
  for (const k of ["stock", "kinetic", "escena3d", "unsplash"]) {
    const r = mezclar(Array.from({ length: 24 }, () => D(k)), TODAS);
    r.forEach((t, i) => { if (i > 1) assert.ok(!(t === r[i - 1] && t === r[i - 2]), r.join()); if (i && !BUSCADAS.includes(t)) assert.notEqual(t, r[i - 1]); });
  }
});
prueba("suma 3D cuando el tema da, y no cuando no da", () => {
  assert.ok(mezclar(Array.from({ length: 16 }, () => D("stock", { texto: "la inteligencia artificial aprende" })), TODAS).includes("escena3d"));
  assert.ok(!mezclar(Array.from({ length: 16 }, () => D("stock", { texto: "ayer salí a caminar" })), TODAS).includes("escena3d"));
});
prueba("lo que tiene nombre propio va a Wikimedia, no a un banco genérico", () => {
  const r = mezclar([D("stock"), D("explicador", { tieneNombre: true }), D("explicador", { tieneNombre: true }), D("stock")], TODAS);
  assert.equal(r.filter((t) => t === "wiki").length, 1, r.join());
});
prueba("si sólo prendió texto y tarjetas, se respeta", () => assert.deepEqual(mezclar([D("kinetic"), D("kinetic")], ["kinetic", "explicador"]), ["kinetic", "kinetic"]));
prueba("sin IA igual sabe qué buscar", () => {
  assert.deepEqual(consultaLocal("esto lo explica el modelo de Kuramoto"), { query: "Kuramoto model", nombre: true });
  assert.equal(consultaLocal("en la planta industrial hay sensores").query, "industrial plant");
  assert.ok(consultaLocal("y entonces bueno").query.length > 3);
});
prueba("los explicadores locales tienen techo", () => {
  const vs = Array.from({ length: 20 }, (_, i) => ({ atSec: i, durationSec: 1, kind: "stock", text: "" }));
  assert.equal(limitarExplicadores(Array.from({ length: 12 }, (_, i) => ({ atSec: i })), vs).length, 4);
});

console.log("\nWikimedia");
const commons = JSON.parse(readFileSync(new URL("./casos/commons.json", import.meta.url), "utf8"));
prueba("lee GIF, video e imagen, con crédito y sin rastreo", () => {
  const r = leerCommons(commons, "Kuramoto model", "wiki");
  assert.deepEqual(r.map((h) => (h.videoUrl ?? h.imageUrl).split("?")[0].split(".").pop()), ["gif", "webm", "png"]);
  assert.ok(r[0].imageUrl.endsWith(".gif")); assert.equal(r[1].credit, "TjeerdB · CC BY 3.0 · Wikimedia"); assert.equal(r[1].clipDurationSec, 18.33);
});
prueba("descarta licencias no comerciales y lo que no nombra el tema", () => assert.ok(!leerCommons(commons, "Kuramoto model", "foto").some((h) => /privada|Otra/.test(h.titulo))));
prueba("si pide GIF, sólo GIF; si pide video, sólo video", () => {
  assert.equal(leerCommons(commons, "Kuramoto", "gif").length, 1); assert.equal(leerCommons(commons, "Kuramoto", "video").length, 1);
});
prueba("no repite un clip en el mismo video y prefiere el que alcanza", () => {
  const l = [{ videoUrl: "a", clipDurationSec: 2 }, { videoUrl: "b", clipDurationSec: 9 }, { videoUrl: "c", clipDurationSec: 9 }]; const u = new Set();
  assert.deepEqual([elegir(l, 4, u).videoUrl, elegir(l, 4, u).videoUrl, elegir(l, 4, u).videoUrl], ["b", "c", "a"]);
});
prueba("detecta el idioma de la búsqueda", () => { assert.ok(pareceCastellano("camiones en la ciudad")); assert.ok(!pareceCastellano("industrial plant")); });

console.log("\n3D");
prueba("todas las animaciones y disposiciones dan números finitos y repetibles", () => {
  for (const a of ANIMACIONES) for (const d of DISPOSICIONES) for (const t of [0, 0.03, 0.7, 2.5, 9]) for (const i of [0, 3, 10]) {
    const p = transformar(a, i, 11, t, d, 1.2);
    assert.ok([...p.pos, ...p.rot, p.escala, p.escalaY, p.brillo].every(Number.isFinite), `${a}/${d}/${t}`); assert.ok(p.escala > 0, `${a}/${d}`);
    assert.deepEqual(p, transformar(a, i, 11, t, d, 1.2));
  }
});
prueba("las plantillas son válidas, sin avisos, y entran en cuadro", () => {
  for (const [k, p] of Object.entries(PLANTILLAS_3D)) {
    const v = validarEscena(p.escena); assert.ok(v.ok && v.avisos.length === 0, `${k}: ${JSON.stringify(v.avisos ?? v.motivo)}`);
    for (const o of p.escena.objetos) paresConectados(o).forEach(([a, b]) => assert.ok(a < o.cantidad && b < o.cantidad && a !== b, k));
    assert.ok(posicionCamara(p.escena.camara, 2, 4).every(Number.isFinite));
  }
});
prueba("sincronizar: al final laten todos juntos", () => {
  const b = (t) => { const v = Array.from({ length: 30 }, (_, i) => transformar("sincronizar", i, 30, t, "nube").brillo); return Math.max(...v) - Math.min(...v); };
  assert.ok(Math.max(b(0.2), b(0.5)) > 0.5); assert.ok(b(4) < 0.01 && b(4.7) < 0.01);
});
prueba("una escena de IA rota se arregla o se rechaza, nunca explota", () => {
  const v = validarEscena({ camara: { movimiento: "loquesea" }, objetos: [{ forma: "DRAGÓN", color: "verde", cantidad: 99999, tamano: -5, pos: ["a"], animacion: "ola" }] });
  assert.ok(v.ok); assert.equal(v.valor.objetos[0].cantidad, MAX_ELEMENTOS); assert.equal(v.valor.objetos[0].forma, "esfera"); assert.ok(v.avisos.length >= 2);
  for (const x of [null, [], {}, { objetos: [] }, { objetos: [null] }, "x"]) assert.equal(validarEscena(x).ok, false);
});
prueba("elige la plantilla por lo que se dice, y no fuerza", () => {
  assert.equal(plantillaPara("las luciérnagas se sincronizan"), "luciernagas"); assert.equal(plantillaPara("una red neuronal"), "red_neuronal"); assert.equal(plantillaPara("la planta industrial"), "planta"); assert.equal(plantillaPara("hola qué tal"), null);
});

console.log("\nZoom y transiciones");
prueba("la transición termina exacta: sin escala ni transparencia de más", () => {
  for (const t of TRANSICIONES) { const { entra, sale } = capasTransicion(t, 1); assert.equal(entra.opacity, 1, t); assert.ok(/none|scale\(1\.0000\)|translateX\(0\.00%\)|rotateY\(0\.00deg\)/.test(entra.transform), `${t} ${entra.transform}`); if (t === "zoom") assert.equal(sale.opacity, 0); }
});
prueba("ningún zoom muestra el borde de la imagen", () => {
  for (const c of CAMARAS) for (const z of [1, 1.08, 1.3]) for (const u of [0, 0.3, 0.5, 1]) {
    const { transform } = camaraImagen(c, u, z, { x: 0, y: 100 });
    const s = +(transform.match(/scale\(([\d.]+)\)/)?.[1] ?? 1), x = +(transform.match(/translateX\((-?[\d.]+)%\)/)?.[1] ?? 0);
    assert.ok(s >= 1 && Math.abs(x) * s <= (s - 1) * 50 + 0.01, `${c} ${transform}`);
  }
});
prueba("entre imágenes va casi siempre zoom; con un hueco, corte; lo elegido a mano manda", () => {
  const vs = Array.from({ length: 11 }, (_, i) => ({ atSec: i * 4, durationSec: 4, kind: "stock", text: "", videoUrl: "x" + i }));
  const ts = vs.map((_, i) => transicionDe(vs, i, {}));
  assert.equal(ts[0], "corte"); assert.ok(ts.filter((t) => t === "zoom").length >= 5, ts.join());
  assert.equal(transicionDe([vs[0], { ...vs[1], atSec: 9 }], 1, {}), "corte"); assert.equal(transicionDe([vs[0], { ...vs[1], transicion: "giro3d" }], 1, { transiciones: "corte" }), "giro3d");
  assert.notEqual(camaraDe({}, 1), camaraDe({}, 2));
});
prueba("el cabezal vuelve al tiempo original aunque haya silencios cortados", () => {
  const tr = [{ desdeSec: 0, hastaSec: 5, salidaSec: 0 }, { desdeSec: 8, hastaSec: 12, salidaSec: 5 }];
  for (const t of [0, 3, 8.5, 11]) assert.ok(Math.abs(tiempoOriginal(mapearTiempo(t, tr), tr) - t) < 0.01, String(t));
});

console.log("\nBot");
const VS = conIds(Array.from({ length: 10 }, (_, i) => ({ atSec: i * 4, durationSec: 4, kind: "stock", text: `s${i + 1}`, videoUrl: `v${i + 1}` })));
const ids = VS.map((v) => v.id); const F = { layout: "split" };
const L = (o) => entenderLocal(o, VS, 13); // parado en el 4
const uno = (o, e) => { const r = L(o); assert.ok(r, `no entendió: ${o}`); assert.equal(r.length, 1); for (const [k, v] of Object.entries(e)) assert.deepEqual(r[0][k], v, `${o} → ${JSON.stringify(r[0])}`); };
prueba("órdenes dictadas de todos los días, sin IA", () => {
  uno("che poneme un video de camiones acá", { op: "buscar", n: 4, fuente: "video", consulta: "camiones" });
  uno("En el segmento 3 buscá una foto de una refinería", { op: "buscar", n: 3, fuente: "foto", consulta: "refineria" });
  uno("poné un video de gente trabajando en el segundo 21", { op: "buscar", n: 6, consulta: "gente trabajando" });
  uno("metele un yif de un robot pensando en el 5", { op: "buscar", n: 5, fuente: "gif", consulta: "robot pensando" });
  uno("quiero un 3d de una red neuronal acá", { op: "escena3d", n: 4 });
  uno("borrá el 7", { op: "borrar", n: 7 }); uno("sacame la seis", { op: "borrar", n: 6 });
  uno("más zoom en todas las fotos", { op: "zoom", n: "todos", camara: "detalle" });
  uno("ponelo a pantalla completa este", { op: "pantalla", n: 4, pantalla: "visual" });
  uno("en el último quiero mi cara a pantalla completa", { op: "pantalla", n: 10, pantalla: "cara" });
  uno("que el 4 dure 6 segundos", { op: "duracion", n: 4, durationSec: 6 });
  uno("mové el 8 al 5", { op: "mover", n: 8, a: 5 });
  uno("sacá los subtítulos", { op: "ajuste", campo: "subtitleStyle", valor: "none" });
  uno("todas las transiciones con zoom", { op: "ajuste", campo: "transiciones", valor: "zoom" });
  uno("sacá los silencios", { op: "ajuste", campo: "quitarSilencios", valor: true });
  uno("deshacé", { op: "deshacer" }); uno("quedó horrible volvé para atrás los últimos dos cambios", { op: "deshacer", veces: 2 });
});
prueba("lo dudoso o compuesto NO lo adivina: va a la IA", () => {
  for (const o of ["De la tres a la cuatro haceme eso que entrás adentro de una foto y aparecés en la otra", "en el 3 un video de autos y después en el 5 una foto de un perro", "Sacame esa de la fábrica que no me gusta", "borrá el 45", "hacelo más lindo", "poneme un video de camiones en el 99"]) assert.equal(L(o), null, `${o} → ${JSON.stringify(L(o))}`);
});
prueba("ubica el segmento por número, tiempo, 'acá' y 'último'", () => {
  const s = (o) => segmentoDe(o, VS, 13);
  assert.deepEqual([s("en el 3"), s("en 0:21"), s("minuto 0 21"), s("acá"), s("el último"), s("segmento cinco"), s("todos"), s("nada")], [3, 6, 6, 4, 10, 5, "todos", null]);
});
prueba("los números no se corren aunque borre en la misma orden", () => {
  const { ops } = validarOps([{ op: "borrar", n: 2 }, { op: "texto", n: 5, texto: "HOLA" }], 10);
  const r = aplicarOps(VS, F, ops, ids, 40);
  assert.equal(r.visuals.length, 9); assert.equal(r.visuals.find((v) => v.text === "HOLA").id, ids[4]);
  assert.ok(Math.abs(r.visuals.reduce((a, v) => a + v.durationSec, 0) - 40) < 0.2, "quedó un hueco");
});
prueba("valida: rechaza lo que no existe y explica por qué", () => {
  const { ops, rechazos } = validarOps([{ op: "borrar", n: 99 }, { op: "borrar", n: "todos" }, { op: "formatear" }, { op: "ajuste", campo: "brandLogoUrl", valor: "http://x" }, { op: "ajuste", campo: "layout", valor: "loco" }, { op: "zoom", n: "todos", camara: "acercar" }, null], 10);
  assert.equal(ops.length, 1); assert.equal(rechazos.length, 5); assert.deepEqual(validarOps("x", 3).ops, []);
});
prueba("cambiar a 3D no deja restos del video anterior", () => {
  const { ops } = validarOps([{ op: "escena3d", n: 1, plantilla: "adn", etiqueta: "ADN" }], 10);
  const v = aplicarOps(VS, F, ops, ids, 40).visuals[0];
  assert.equal(v.kind, "escena3d"); assert.equal(v.videoUrl, undefined); assert.equal(v.escena.etiqueta, "ADN"); assert.equal(VS[0].videoUrl, "v1", "tocó el original");
});
prueba("duplicar, dividir, mover, alargar y agregar no dejan huecos ni ids repetidos", () => {
  const { ops } = validarOps([{ op: "duplicar", n: 3 }, { op: "dividir", n: 4 }, { op: "mover", n: 1, a: 6 }, { op: "duracion", n: 7, durationSec: 7 }, { op: "agregar", atSec: 20, durationSec: 3, texto: "nuevo" }], 10);
  const r = aplicarOps(VS, F, ops, ids, 40);
  assert.deepEqual(r.fallas, []); assert.equal(new Set(r.visuals.map((v) => v.id)).size, 13);
  let c = 0; for (const v of r.visuals) { assert.ok(Math.abs(v.atSec - c) < 0.06, `hueco en ${v.atSec} (esperaba ${c})`); c = v.atSec + v.durationSec; }
});
prueba("buscar sin resultado avisa y no toca nada", () => {
  const r = aplicarOps(VS, F, [{ op: "buscar", n: 1, fuente: "video", consulta: "x" }], ids, 40);
  assert.equal(r.hechos.length, 0); assert.equal(r.fallas.length, 1); assert.equal(r.visuals[0].videoUrl, "v1");
});
prueba("lo que ve la IA trae segmentos, cabezal, plantillas y el pedido", () => {
  const p = promptBot({ orden: "más rápido", cabezal: 13, total: 40, ajustes: {}, historial: [], segmentos: VS.map((v, i) => ({ n: i + 1, de: v.atSec, a: v.atSec + 4, dice: "x", muestra: "video" })) });
  for (const t of ["más rápido", "segmento 4", "luciernagas", '"op":"buscar"']) assert.ok(p.includes(t), t);
});
prueba("partir un segmento le da id nuevo a la copia", () => { const a = conIds([{ id: "a" }, { id: "a" }, {}]); assert.equal(new Set(a.map((v) => v.id)).size, 3); assert.equal(a[0].id, "a"); });
prueba("efectos: los 16 arrancan prendidos y los niveles raros se recortan", () => {
  assert.equal(EFECTOS.length, 16); assert.ok(EFECTOS.every((e) => nivelesDe()[e] === 1));
  const n = nivelesDe({ niebla: 0, aces: 99, borde: NaN }); assert.deepEqual([n.niebla, n.aces, n.borde], [0, 2, 1]);
});
prueba("tonos ACES: sube siempre, negro es negro y blanco es blanco", () => {
  assert.ok(aces(0) === 0 && aces(50) <= 1);
  for (const k of [0, 0.5, 1, 2]) { const t = tablaAces(k); assert.equal(t[0], 0); assert.ok(t.at(-1) > 0.995, `${k}: ${t.at(-1)}`); t.forEach((v, i) => { if (i) assert.ok(v >= t[i - 1], `${k} baja en ${i}`); }); }
  for (const c of ["r", "g", "b"]) for (const k of [0, 1, 2]) { const t = tablaColor(k, c); assert.equal(t[0], 0); assert.equal(t.at(-1), 1); t.forEach((v, i) => { if (i) assert.ok(v >= t[i - 1], `color ${c} ${k} baja en ${i}`); }); }
  assert.ok(tablaAces(2).every((v, i) => v <= i / 16 + 0.016), "quema las luces");
  assert.ok(tablaAces(0).every((v, i) => Math.abs(v - i / 16) < 0.001), "nivel 0 cambia la imagen");
});
prueba("bot: efectos por nombre, sin confundirlos con buscar o borrar", () => {
  const e = (o) => entenderLocal(o, VS, 13);
  assert.deepEqual(e("sacá la niebla"), [{ op: "acabado", efecto: "niebla", valor: 0 }]);
  assert.deepEqual(e("más reflejo"), [{ op: "acabado", efecto: "reflejo", valor: 1.7 }]);
  assert.deepEqual(e("sin efectos 3D"), [{ op: "acabado", efecto: "todos", valor: 0 }]);
  assert.equal(e("sacá la corrección de color")[0].efecto, "color"); assert.equal(e("más luz volumétrica")[0].efecto, "luz");
  assert.equal(e("poneme un video de niebla en el 3")[0].op, "buscar");
  assert.equal(acabadoDicho("mas niebla y menos reflejo"), null, "dos pedidos van a la IA");
  const { ops, rechazos } = validarOps([{ op: "acabado", efecto: "niebla", valor: 0 }, { op: "acabado", efecto: "x", valor: 1 }], 10);
  assert.equal(rechazos.length, 1); const r = aplicarOps(VS, F, ops, ids, 40); assert.equal(r.form.acabado.niebla, 0); assert.equal(r.form.acabado.aces, 1); assert.equal(todos(0).aces, 0);
});
prueba("el piso queda debajo de cada escena y dentro del cuadro", () => {
  for (const [k, p] of Object.entries(PLANTILLAS_3D)) { const y = pisoDe(p.escena); assert.ok(y >= -2.9 && y <= -1.1, `${k}: ${y}`); }
  assert.ok(pisoDe(PLANTILLAS_3D.planta.escena) < -1.27);
});
prueba("ningún segmento queda después del final del video", () => {
  const r = sinColita([{ atSec: 0, durationSec: 35.14, text: "a" }, { atSec: 35.14, durationSec: 4.7, text: "b" }, { atSec: 39.84, durationSec: 2, text: "c" }], 39.9);
  assert.equal(r.length, 2); assert.ok(Math.abs(r[1].atSec + r[1].durationSec - 39.9) < 0.02); assert.equal(r[1].text, "b c");
  assert.equal(sinColita([{ atSec: 0, durationSec: 2 }], 1.5)[0].durationSec, 1.5);
});

console.log(`\n${ok} ok · ${fallas.length} fallas\n`);
process.exit(fallas.length ? 1 : 0);
