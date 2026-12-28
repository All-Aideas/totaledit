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
const chrome = ["/usr/bin/google-chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const nav = await puppeteer.launch({ executablePath: chrome, args: ["--no-sandbox"], defaultViewport: { width: 1360, height: 1000 }, protocolTimeout: 600_000 });
const pag = await nav.newPage();
const errores = [];
pag.on("pageerror", (e) => errores.push(String(e)));
pag.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
await pag.setRequestInterception(true);
const json = (o) => ({ status: 200, contentType: "application/json", body: JSON.stringify(o) });
pag.on("request", (q) => {
  const u = q.url();
  if (u.endsWith("/api/video/transcribe")) return q.respond(json(caso));
  if (u.endsWith("/api/video/analyze")) return q.respond(json({ title: "Luciérnagas y plantas industriales", caption: "c", hashtags: ["#ia"], effects: [{ type: "zoom", startSec: 60, endSec: 64 }] }));
  if (u.endsWith("/api/video/segment-visuals")) return q.respond(json({ topVisuals: Array.from({ length: 35 }, (_, i) => ({ atSec: i * 5, durationSec: i === 34 ? 4.98 : 5, kind: "kinetic", text: `Segmento ${i + 1}` })), diagnostics: [], resumen: { segmentos: 35, conVideo: 0, conImagen: 0, soloTexto: 35, degradados: 0 } }));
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
  debe(t.includes("primer cuadro"), t); debe(/cara/.test(t), t);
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
await foto("recomendada", "[data-qa=recomendada]"); await foto("revision", "[data-qa=revision]");
await prueba("en el celular no se desborda", async () => {
  await pag.setViewport({ width: 390, height: 844 }); await quieto();
  const d = await pag.evaluate(() => { const c = document.querySelector("[data-qa=recomendada]").getBoundingClientRect(); return c.right - innerWidth; });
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
