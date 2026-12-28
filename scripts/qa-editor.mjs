#!/usr/bin/env node
// Prueba del editor en un navegador real, con las APIs externas simuladas.
//   npm run dev            (en otra terminal)
//   npm run qa:editor
// QA_VIDEO=ruta.mp4 usa un video tuyo (con cara, prueba también el detector).
// QA_FOTOS=carpeta guarda capturas. QA_EXPORT=1 exporta un MP4 de verdad.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer";

const BASE = process.env.QA_BASE_URL ?? "http://localhost:3000";
const FOTOS = process.env.QA_FOTOS;
const caso = JSON.parse(readFileSync(new URL("./casos/kuramoto.json", import.meta.url), "utf8"));
let video = process.env.QA_VIDEO;
if (!video) {
  video = path.join(os.tmpdir(), "te-qa.mp4");
  const { path: ff } = (await import("@ffmpeg-installer/ffmpeg")).default;
  const r = spawnSync(ff, ["-y", "-f", "lavfi", "-i", "color=c=gray:s=360x640:r=30:d=175", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", video]);
  if (r.status !== 0) throw new Error("ffmpeg no pudo crear el video de prueba");
}
const chrome = [process.env.QA_CHROME ?? "", "/usr/bin/google-chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const nav = await puppeteer.launch({ executablePath: chrome, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"], defaultViewport: { width: 1360, height: 1000 }, protocolTimeout: 600_000 });
const pag = await nav.newPage();
const errores = [], pedidos = [], ia = [];
const { path: ffm } = (await import("@ffmpeg-installer/ffmpeg")).default;
const hacer = (nombre, ...a) => { const f = path.join(os.tmpdir(), nombre); const r = spawnSync(ffm, ["-y", "-f", "lavfi", ...a, f]); if (r.status !== 0) throw new Error(`ffmpeg no creó ${nombre}`); return readFileSync(f); };
const clip = hacer("te-qa-clip.mp4", "-i", "testsrc2=s=720x720:r=30:d=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart");
const imagen = hacer("te-qa.jpg", "-i", "testsrc2=s=1080x1080", "-frames:v", "1");
pag.on("pageerror", (e) => errores.push(`${e} ${String(e.stack ?? "").slice(0, 300)}`));
pag.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
await pag.setRequestInterception(true);
const json = (o) => ({ status: 200, contentType: "application/json", body: JSON.stringify(o) });
pag.on("request", (q) => {
  const u = q.url();
  if (u.endsWith("/api/video/transcribe")) return q.respond(json(caso));
  if (u.endsWith("/api/video/analyze")) return q.respond(json({ title: "Luciérnagas y plantas industriales", caption: "c", hashtags: ["#ia"], effects: [{ type: "zoom", startSec: 60, endSec: 64 }] }));
  if (u.endsWith("/api/video/segment-visuals")) return q.respond(json({ topVisuals: Array.from({ length: 35 }, (_, i) => ({ atSec: i * 5, durationSec: i === 34 ? 4.98 : 5, kind: "kinetic", text: `Segmento ${i + 1}` })), diagnostics: [], resumen: { segmentos: 35, conVideo: 0, conImagen: 0, soloTexto: 35, degradados: 0 } }));
  if (u.endsWith("/api/video/buscar")) { const { consulta, fuente } = JSON.parse(q.postData()); pedidos.push({ consulta, fuente }); return q.respond(json(consulta.includes("nada") ? { hallazgos: [], motivos: ["Pexels no tiene clips"] } : { motivos: [], hallazgos: [1, 2, 3].map((k) => (fuente === "video" ? { kind: "stock", videoUrl: `https://prueba.test/${k}.mp4`, miniatura: "https://prueba.test/1.jpg", credit: `Autor ${k}`, clipDurationSec: 6, query: consulta } : { kind: "unsplash", imageUrl: `https://prueba.test/${k}.jpg`, miniatura: `https://prueba.test/${k}.jpg`, credit: `Autor ${k}`, query: consulta })) })); }
  if (u.endsWith("/api/video/asistente")) { ia.push(JSON.parse(q.postData())); return q.respond(json({ respuesta: "Te armé una escena y borré el último.", rechazos: [], ops: [{ op: "escena3d", n: 2, escena: { camara: "orbitar", etiqueta: "Mi escena", objetos: [{ forma: "gema", color: "primario", tamano: 1, animacion: "girar" }] } }, { op: "borrar", n: ia.at(-1).segmentos.length }] })); }
  if (u.startsWith("https://prueba.test/")) {
    // El <video> pide por pedazos: sin 206 el navegador lo da por roto.
    const cuerpo = u.endsWith("mp4") ? clip : imagen, r = /bytes=(\d+)-(\d*)/.exec(q.headers().range ?? "");
    const a = r ? +r[1] : 0, b = r?.[2] ? +r[2] : cuerpo.length - 1;
    return q.respond({ status: r ? 206 : 200, contentType: u.endsWith("mp4") ? "video/mp4" : "image/jpeg", headers: { "access-control-allow-origin": "*", "accept-ranges": "bytes", ...(r ? { "content-range": `bytes ${a}-${b}/${cuerpo.length}` } : {}) }, body: cuerpo.subarray(a, b + 1) });
  }
  q.continue();
});

let ok = 0; const fallas = [];
const prueba = async (n, f) => { try { await f(); ok++; console.log(`  ✓ ${n}`); } catch (e) { fallas.push(n); console.log(`  ✗ ${n}\n      ${String(e.message ?? e).slice(0, 300)}`); } };
const debe = (c, m) => { if (!c) throw new Error(m); };
const texto = (sel) => pag.$eval(sel, (e) => e.innerText);
const foto = async (n, sel) => { if (FOTOS) await (sel ? await pag.$(sel) : pag).screenshot({ path: path.join(FOTOS, `${n}.png`) }); };
const clic = (sel, t) => pag.evaluate((s, x) => { const b = [...document.querySelectorAll(`${s} button`)].find((e) => e.textContent.trim() === x); if (!b) throw new Error(`no está el botón ${x}`); b.click(); }, sel, t);
const quieto = () => new Promise((r) => setTimeout(r, 400));

await pag.goto(`${BASE}/video/new`, { waitUntil: "networkidle2", timeout: 120_000 });
await prueba("arranca con la edición recomendada y los ajustes finos plegados", async () => {
  debe((await texto("[data-qa=recomendada]")).includes("Activada"), "no figura Activada");
  debe(!(await pag.$eval("[data-qa=ajustes-finos]", (d) => d.open)), "los ajustes finos están abiertos");
});
await prueba("procesa un video hasta el final", async () => {
  const input = await pag.$('input[type=file][accept*="video"]');
  await input.uploadFile(video);
  await pag.waitForSelector("[data-qa=revision]", { timeout: 180_000 });
});
await foto("editor");
await prueba("agrega los explicadores del motor local y quedan editables", async () => {
  debe((await pag.$$("[data-qa=editor-explicador]")).length === 3, `hay ${(await pag.$$("[data-qa=editor-explicador]")).length}, esperaba 3`);
});
await prueba("cambiar la plantilla y el texto de una tarjeta se guarda", async () => {
  const ult = (await pag.$$("[data-qa=editor-explicador]"))[2];
  await (await ult.$("select")).select("proceso"); await quieto();
  const ult2 = (await pag.$$("[data-qa=editor-explicador]"))[2];
  const campos = await ult2.$$("input");
  await campos[0].click({ clickCount: 3 }); await campos[0].type("Medir"); await quieto();
  debe((await campos[0].evaluate((e) => e.value)) === "Medir", "no quedó el texto");
});
await foto("tarjetas", "[data-qa=editor-explicador]");
await prueba("el control previo aparece y avisa de la cara según el video", async () => {
  const t = await texto("[data-qa=revision]");
  debe(t.includes("primer cuadro"), t);
});
await prueba("versión de 30 s cambia la duración y Completo la devuelve", async () => {
  const dur = () => pag.evaluate(() => document.body.innerText.match(/Tu video va a durar ([\d:]+)/)?.[1]);
  const antes = await dur();
  await clic("[data-qa=versiones]", "30 s"); await quieto();
  const corta = await dur();
  debe(corta !== antes && /^0:[12]\d|0:3\d/.test(corta), `${antes} → ${corta}`);
  await clic("[data-qa=versiones]", "Completo"); await quieto();
  debe((await dur()) === antes, "no volvió");
});
await prueba("salir de la recomendada y volver con un clic", async () => {
  await pag.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Palabra a palabra")).click()); await quieto();
  debe((await texto("[data-qa=recomendada]")).includes("Aplicar"), "debería ofrecer Aplicar");
  await clic("[data-qa=recomendada]", "Aplicar"); await quieto();
  debe((await texto("[data-qa=recomendada]")).includes("Activada"), "no volvió");
});
const segs = () => pag.$$eval("[data-qa=segmento]", (l) => l.map((e) => e.innerText));
const pedir = async (t) => {
  await pag.$eval("[data-qa=bot] textarea", (e) => e.focus()); await pag.keyboard.type(t); await pag.keyboard.press("Enter");
  await pag.waitForFunction(() => !document.querySelector("[data-qa=bot]").innerText.includes("⏳"), { timeout: 60_000 }); await quieto();
};
const deshacer = async () => { await pag.evaluate(() => [...document.querySelectorAll("[data-qa=bot] button")].find((b) => b.textContent.includes("Deshacer")).click()); await quieto(); };
await prueba("bot: 'poné un video de…' busca, lo pone y muestra opciones", async () => {
  await pedir("che poneme un video de camiones en el segmento 3");
  debe(pedidos.at(-1)?.consulta === "camiones" && pedidos.at(-1).fuente === "video", JSON.stringify(pedidos.at(-1)));
  debe((await segs())[2].includes("Video de stock"), (await segs())[2].slice(0, 80)); debe((await pag.$$("[data-qa=bot] [data-qa=galeria] button")).length === 3, "faltan opciones"); debe(ia.length === 0, "llamó a la IA sin necesidad");
});
await prueba("bot: 'poneme la segunda' cambia por esa opción", async () => { await pedir("dale poneme la segunda"); debe((await segs())[2].includes("Autor 2"), (await segs())[2].slice(0, 120)); });
await foto("bot", "[data-qa=bot]");
await prueba("bot: deshacer vuelve de a un paso, y rehacer lo repone", async () => {
  await deshacer(); debe((await segs())[2].includes("Autor 1"), "no volvió a la primera"); await pedir("rehacé"); debe((await segs())[2].includes("Autor 2"), "no rehizo");
  await deshacer(); await deshacer(); debe(!(await segs())[2].includes("Autor"), "quedó el video");
});
await prueba("bot: una orden libre va a la IA con todo el contexto y aplica varias cosas", async () => {
  const antes = (await segs()).length; await pedir("armame algo copado en el dos con una gema que gire y sacá el final");
  debe(ia.length === 1 && ia[0].segmentos.length === antes && ia[0].orden.includes("gema"), "contexto incompleto"); const s = await segs();
  debe(s[1].includes("3D"), s[1].slice(0, 80)); debe(s.length === antes - 1, `${antes} → ${s.length}`);
});
await prueba("3D: se ve en el preview (WebGL) y se edita desde el código", async () => {
  await (await pag.$$("[data-qa=segmento]"))[1].evaluate((e) => [...e.querySelectorAll("button")].find((b) => b.textContent.includes("Ver") && !b.textContent.includes("código")).click());
  await pag.waitForSelector("[data-escena3d] canvas", { timeout: 20_000 }); await new Promise((r) => setTimeout(r, 1500)); await foto("tresd");
  const ed = await pag.$("[data-qa=editor-escena]"); await ed.evaluate((e) => [...e.querySelectorAll("button")].find((b) => b.textContent === "Ver código").click()); await quieto();
  const poner = (v) => pag.$eval("[data-qa=editor-escena] textarea", (e, t) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(e, t); e.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  const aplicar = async () => { await clic("[data-qa=editor-escena]", "Aplicar código"); await quieto(); };
  await poner("{mal"); await aplicar(); debe((await texto("[data-qa=editor-escena]")).includes("JSON"), "no avisó el error");
  await poner(JSON.stringify({ camara: "acercar", objetos: [{ forma: "cubo", color: "verde", cantidad: 5, disposicion: "fila", animacion: "ola" }] })); await aplicar();
  debe((await texto("[data-qa=editor-escena]")).includes("5 × cubo"), await texto("[data-qa=editor-escena]"));
});
await prueba("efectos: cambia la imagen 3D, y sin efectos vuelve a la de antes", async () => {
  const cuadro = () => pag.$eval("[data-escena3d] canvas", (c) => { const p = document.createElement("canvas"); p.width = p.height = 48; const g = p.getContext("2d"); g.drawImage(c, 0, 0, 48, 48); return [...g.getImageData(0, 0, 48, 48).data]; });
  const dif = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
  await new Promise((r) => setTimeout(r, 1200)); const con = await cuadro();
  await clic("[data-qa=acabado]", "Sin efectos"); await new Promise((r) => setTimeout(r, 1500)); const sin = await cuadro();
  debe(dif(con, sin) > 3, `casi no cambió: ${dif(con, sin)}`); debe((await texto("[data-qa=acabado]")).includes("0 de 16"), "el contador no bajó");
  await clic("[data-qa=acabado]", "Normal"); await new Promise((r) => setTimeout(r, 1500)); debe(dif(con, await cuadro()) < 2, "no volvió");
  const mover = (n, v) => pag.$eval(`[data-qa=acabado] input[aria-label="${n}"]`, (e, x) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, x); e.dispatchEvent(new Event("input", { bubbles: true })); }, v);
  await mover("Reflexión planar", "0"); await new Promise((r) => setTimeout(r, 1500)); debe((await texto("[data-qa=acabado]")).includes("15 de 16"), "no apagó uno solo"); debe(dif(con, await cuadro()) > 0.2, "apagar el reflejo no cambió nada");
  await clic("[data-qa=acabado]", "Normal"); await new Promise((r) => setTimeout(r, 1200)); await foto("efectos", "[data-qa=acabado]");
});
await prueba("buscador del segmento: fotos, elegir una y marcar el punto del zoom", async () => {
  const s = (await pag.$$("[data-qa=segmento]"))[4]; await s.evaluate((e) => [...e.querySelectorAll("button")].find((b) => b.textContent.includes("Buscar")).click()); await quieto();
  await s.$eval("[data-qa=buscador] input", (e) => e.focus()); await pag.keyboard.type(" refineria"); await s.evaluate((e) => [...e.querySelectorAll("[data-qa=buscador] button")].find((b) => b.textContent.includes("Fotos")).click());
  await s.waitForSelector("[data-qa=galeria] button"); await (await s.$("[data-qa=galeria] button")).evaluate((b) => b.click()); await quieto();
  debe((await segs())[4].includes("Unsplash"), (await segs())[4].slice(0, 80));
  await s.$eval("[title*='hacia donde']", (e) => { const c = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: c.left + c.width * 0.8, clientY: c.top + c.height * 0.2 })); }); await quieto();
  debe((await s.$$eval("select", (l) => l.map((x) => x.value))).includes("detalle"), "no quedó el zoom al detalle");
});
await prueba("si no encuentra nada, lo dice y no toca el video", async () => { const a = (await segs())[5]; await pedir("poné un video de nada raro en el 6"); debe((await segs())[5] === a, "cambió igual"); debe((await texto("[data-qa=bot]")).includes("no tiene clips"), "no explicó"); });
await foto("recomendada", "[data-qa=recomendada]"); await foto("revision", "[data-qa=revision]");
await prueba("en el celular no se desborda", async () => {
  await pag.setViewport({ width: 390, height: 844 }); await quieto();
  const d = await pag.evaluate(() => { return Math.max(...["recomendada", "bot"].map((q) => document.querySelector(`[data-qa=${q}]`).getBoundingClientRect().right)) - innerWidth; });
  debe(d <= 1, `se pasa ${Math.round(d)} px`);
  await pag.setViewport({ width: 1360, height: 1000 });
});
if (process.env.QA_EXPORT) await prueba("exporta un MP4 de verdad (versión de 30 s)", async () => {
  await clic("[data-qa=versiones]", "30 s"); await quieto();
  const [resp] = await Promise.all([
    pag.waitForResponse((r) => r.url().endsWith("/api/video/export") && r.request().method() === "POST", { timeout: 120_000 }),
    pag.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Exportar MP4")).click()),
  ]);
  const { jobId } = await resp.json();
  let e; do { await new Promise((r) => setTimeout(r, 2000)); e = await (await fetch(`${BASE}/api/video/export/status?jobId=${jobId}`)).json(); } while (!["done", "error"].includes(e.status));
  debe(e.status === "done", JSON.stringify(e));
  if (e.outputPath && FOTOS) writeFileSync(path.join(FOTOS, "export.mp4"), readFileSync(e.outputPath));
});
await prueba("sin errores en la consola", async () => debe(errores.length === 0, errores.slice(0, 3).join(" | ")));
console.log(`\n${ok} ok · ${fallas.length} fallas\n`);
await nav.close();
process.exit(fallas.length ? 1 : 0);
