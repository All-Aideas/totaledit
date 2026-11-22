#!/usr/bin/env node
/**
 * QA / health-check de Total Edit.
 *
 *   npm run qa               → todo (incluye 1 imagen IA real, que se factura)
 *   npm run qa -- --no-image → saltea la generación de imagen IA
 *   npm run qa -- --no-server → sólo chequea las API keys, no el dev server
 *
 * Verifica, en este orden:
 *   1. .env.local bien formado y con las 3 keys
 *   2. Cada key contra su proveedor real (Gemini, Unsplash, Groq)
 *   3. Que existan los modelos exactos que usa el código
 *   4. ffmpeg resoluble (lo necesita /api/video/transcribe)
 *   5. Los endpoints del dev server, si está levantado
 *
 * Nunca imprime las keys: sólo un prefijo enmascarado.
 */

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE_URL = process.env.QA_BASE_URL ?? "http://localhost:3000";
const TIMEOUT_MS = 45_000;

const args = process.argv.slice(2);
const SKIP_IMAGE = args.includes("--no-image");
const SKIP_SERVER = args.includes("--no-server");
const WITH_BUNDLE = args.includes("--bundle");

// ─── Salida ──────────────────────────────────────────────────────────────────

const results = [];
let currentGroup = "";

function group(name) {
  currentGroup = name;
  console.log(`\n\x1b[1m${name}\x1b[0m`);
}

function record(status, name, detail) {
  results.push({ group: currentGroup, status, name, detail });
  const icon = status === "pass" ? "\x1b[32m✓\x1b[0m" : status === "warn" ? "\x1b[33m!\x1b[0m" : "\x1b[31m✗\x1b[0m";
  console.log(`  ${icon} ${name}${detail ? `\n      \x1b[90m${detail}\x1b[0m` : ""}`);
}

const pass = (n, d) => record("pass", n, d);
const warn = (n, d) => record("warn", n, d);
const fail = (n, d) => record("fail", n, d);

/** Enmascara una key para poder mostrarla en logs sin filtrarla. */
function mask(value) {
  if (!value) return "(vacía)";
  if (value.length <= 8) return `${value.slice(0, 2)}…`;
  return `${value.slice(0, 4)}…${value.slice(-2)} (${value.length} chars)`;
}

/** Recorta la respuesta de error del proveedor para que entre en una línea. */
function short(text, max = 160) {
  return String(text).replace(/\s+/g, " ").trim().slice(0, max);
}

async function fetchWithTimeout(url, init = {}, ms = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ─── 1. .env.local ───────────────────────────────────────────────────────────

function loadEnv() {
  const envPath = path.join(ROOT, ".env.local");
  if (!existsSync(envPath)) {
    fail(".env.local existe", "No se encontró el archivo. Copiá el ejemplo del README y pegá las keys.");
    return null;
  }

  const raw = readFileSync(envPath, "utf8");
  const env = {};
  const malformed = [];

  raw.split(/\r?\n/).forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    const eq = trimmed.indexOf("=");
    if (eq === -1) {
      malformed.push(`línea ${i + 1}: sin "="`);
      return;
    }
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    // Next.js sólo carga nombres tipo IDENTIFICADOR. Una línea como
    // `Access Key=abc` se ignora en silencio — por eso la reportamos.
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      malformed.push(`línea ${i + 1}: "${key}" no es un nombre de variable válido (Next.js la ignora)`);
      return;
    }
    env[key] = value;
  });

  pass(".env.local existe");
  if (malformed.length > 0) {
    warn("Formato de .env.local", malformed.join(" · "));
  } else {
    pass("Formato de .env.local");
  }

  return env;
}

// ─── 2. Gemini ───────────────────────────────────────────────────────────────

// Los modelos que el código pide por nombre — tienen que coincidir con las
// chains de src/lib/gemini.ts. Google da de baja modelos para keys nuevas sin
// sacarlos del listado: siguen apareciendo en /v1beta/models pero devuelven 404
// "no longer available to new users". Por eso no alcanza con listar: hay que
// invocarlos. Toda la familia gemini-2.x cayó así.
const GEMINI_MODELS = {
  text: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-flash-latest", "gemini-3.5-flash-lite"],
  image: ["gemini-3.1-flash-image", "gemini-2.5-flash-image"],
};

async function checkGemini(key, hayClaude = false) {
  if (!key) {
    // Con Claude, Gemini es sólo respaldo de texto + imágenes IA: sacarlo es válido.
    if (hayClaude) warn("GEMINI_API_KEY presente", "No está — el texto lo hace Claude; la estrategia 🤖 Imagen IA queda apagada.");
    else fail("GEMINI_API_KEY presente", "Falta en .env.local — y tampoco hay ANTHROPIC_API_KEY: no anda ni el texto ni las imágenes.");
    return;
  }
  pass("GEMINI_API_KEY presente", mask(key));

  let available = null;
  try {
    const res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}&pageSize=200`);
    if (!res.ok) {
      fail("Gemini: key válida", `HTTP ${res.status} — ${short(await res.text())}`);
      return;
    }
    const data = await res.json();
    available = new Set((data.models ?? []).map((m) => m.name.replace(/^models\//, "")));
    pass("Gemini: key válida", `${available.size} modelos visibles`);
  } catch (e) {
    fail("Gemini: key válida", short(e.message ?? e));
    return;
  }

  for (const model of [...GEMINI_MODELS.text, ...GEMINI_MODELS.image]) {
    if (!available.has(model)) {
      warn(`Gemini: ${model} en el listado`, "No aparece en /v1beta/models. Puede seguir funcionando igual — lo que vale es la invocación de abajo.");
    }
  }

  // Invocación real de CADA modelo de la chain de texto. Basta con que uno ande
  // (para eso está el fallback), pero reportamos los tres para que se vea cuál
  // se cayó cuando Google deprecia el primero.
  let textOk = 0;
  for (const model of GEMINI_MODELS.text) {
    try {
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: 'Devolvé {"ok": true} y nada más.' }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        }
      );
      if (!res.ok) {
        const body = short(await res.text(), 120);
        const dead = /no longer available/i.test(body);
        warn(`Gemini texto: ${model}`, `HTTP ${res.status} — ${body}${dead ? " → sacalo de MODEL_CHAIN en src/lib/gemini.ts" : ""}`);
        continue;
      }
      JSON.parse(res_text_of(await res.json())); // valida que salga JSON parseable
      pass(`Gemini texto: ${model}`);
      textOk++;
    } catch (e) {
      warn(`Gemini texto: ${model}`, short(e.message ?? e, 120));
    }
  }

  if (textOk > 0) pass("Gemini: al menos un modelo de texto funciona", `${textOk} de ${GEMINI_MODELS.text.length}`);
  else fail("Gemini: al menos un modelo de texto funciona", "Ninguno de la MODEL_CHAIN responde. Sin esto no anda nada: ni slides, ni análisis de video, ni captions.");

  if (SKIP_IMAGE) {
    warn("Gemini: generación de imagen", "salteada por --no-image");
    return;
  }

  // El bug reportado era "siempre devuelve la misma imagen". Este check no
  // valida la variedad (para eso está el de segment-visuals más abajo), pero sí
  // que el modelo devuelva inlineData y no sólo texto.
  let imageOk = false;
  let lastImageErr = "";
  for (const model of GEMINI_MODELS.image) {
    try {
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: "A single red apple on a wooden table, natural light. No text." }] }],
            generationConfig: { responseModalities: ["IMAGE", "TEXT"], temperature: 1.0 },
          }),
        }
      );
      if (!res.ok) {
        lastImageErr = `HTTP ${res.status} — ${short(await res.text(), 120)}`;
        warn(`Gemini imagen: ${model}`, lastImageErr);
        continue;
      }
      const data = await res.json();
      const img = (data.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data);
      if (!img) {
        lastImageErr = "200 pero sin inlineData — devolvió sólo texto.";
        warn(`Gemini imagen: ${model}`, lastImageErr);
        continue;
      }
      const kb = Math.round((img.inlineData.data.length * 3) / 4 / 1024);
      pass(`Gemini imagen: ${model}`, `${img.inlineData.mimeType}, ~${kb} KB`);
      imageOk = true;
      break;
    } catch (e) {
      lastImageErr = short(e.message ?? e, 120);
      warn(`Gemini imagen: ${model}`, lastImageErr);
    }
  }

  if (imageOk) {
    pass("Gemini: generación de imagen");
  } else if (/429|quota/i.test(lastImageErr)) {
    // Aviso y no falla: la app está diseñada para degradar a Unsplash cuando no
    // hay imágenes IA. Es un estado degradado, no roto.
    warn(
      "Gemini: generación de imagen",
      "429 en todos los modelos → la generación de imágenes NO entra en el free tier. Habilitá facturación en el proyecto de Google Cloud de la API key. Mientras tanto la app degrada a Unsplash."
    );
  } else {
    fail("Gemini: generación de imagen", lastImageErr);
  }
}

/** Extrae el texto de la primera parte de una respuesta de generateContent. */
function res_text_of(data) {
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

// ─── 3. Unsplash ─────────────────────────────────────────────────────────────

async function checkUnsplash(key) {
  if (!key) {
    fail("UNSPLASH_ACCESS_KEY presente", "Falta en .env.local — los fondos de slides y del panel superior caen a texto.");
    return;
  }
  pass("UNSPLASH_ACCESS_KEY presente", mask(key));

  try {
    const res = await fetchWithTimeout(
      "https://api.unsplash.com/photos/random?query=technology&orientation=squarish&content_filter=high",
      { headers: { Authorization: `Client-ID ${key}` } }
    );
    if (!res.ok) {
      const body = short(await res.text());
      const hint = res.status === 401
        ? " → 401 casi siempre significa que pegaste la Secret key en vez de la Access key."
        : res.status === 403
        ? " → 403 es rate limit: la app en modo Demo permite 50 requests por hora."
        : "";
      fail("Unsplash: key válida", `HTTP ${res.status} — ${body}${hint}`);
      return;
    }
    const data = await res.json();
    if (!data?.urls?.regular) {
      fail("Unsplash: key válida", "Respondió 200 pero sin urls.regular.");
      return;
    }
    const remaining = res.headers.get("x-ratelimit-remaining");
    const limit = res.headers.get("x-ratelimit-limit");
    pass("Unsplash: key válida", remaining ? `quota: ${remaining}/${limit} restantes esta hora` : undefined);
  } catch (e) {
    fail("Unsplash: key válida", short(e.message ?? e));
  }
}

// ─── Pexels (videos de stock) ────────────────────────────────────────────────
// Es opcional: sin la key la estrategia 🎬 simplemente no se ofrece. Por eso
// avisa en vez de fallar.

async function checkPexels(key) {
  if (!key) {
    warn(
      "PEXELS_API_KEY presente",
      "Falta en .env.local — la estrategia 🎬 Videos de stock queda apagada. Es gratis y sin tarjeta: https://www.pexels.com/api/"
    );
    return;
  }
  pass("PEXELS_API_KEY presente", mask(key));

  try {
    const res = await fetchWithTimeout(
      "https://api.pexels.com/videos/search?query=technology&orientation=portrait&per_page=3",
      { headers: { Authorization: key } }
    );
    if (res.status === 401) {
      fail("Pexels: key válida", "401 — la API key es inválida. Copiala de nuevo de pexels.com/api.");
      return;
    }
    if (res.status === 429) {
      warn("Pexels: key válida", "429 — se acabó la quota de esta hora (200/hora). La key sirve.");
      return;
    }
    if (!res.ok) {
      fail("Pexels: key válida", `HTTP ${res.status} — ${short(await res.text())}`);
      return;
    }
    const data = await res.json();
    const videos = data.videos ?? [];
    if (videos.length === 0) {
      fail("Pexels: key válida", "Respondió 200 pero sin videos.");
      return;
    }
    const mp4 = (videos[0].video_files ?? []).filter((f) => f.file_type === "video/mp4");
    if (mp4.length === 0) {
      fail("Pexels: clips con variante mp4", "El primer clip no trae mp4 — el render no lo podría usar.");
    } else {
      pass("Pexels: key válida", `${videos.length} clips · ${mp4.length} variantes mp4 en el primero`);
    }
  } catch (e) {
    fail("Pexels: key válida", short(e.message ?? e));
  }
}

// ─── Pixabay (segunda fuente de video de stock) ─────────────────────────────
// Opcional, igual que Pexels: entra de respaldo cuando Pexels no trae nada.

async function checkPixabay(key) {
  if (!key) {
    warn(
      "PIXABAY_API_KEY presente",
      "Falta en .env.local — sin ella, cuando Pexels no encuentra un clip el segmento cae a foto o texto. Gratis: https://pixabay.com/api/docs/"
    );
    return;
  }
  pass("PIXABAY_API_KEY presente", mask(key));
  try {
    const res = await fetchWithTimeout(`https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=technology&safesearch=true&per_page=3`);
    if (res.status === 400 || res.status === 401) {
      fail("Pixabay: key válida", `${res.status} — la API key es inválida. Copiala de pixabay.com/api/docs (logueado).`);
      return;
    }
    if (res.status === 429) {
      warn("Pixabay: key válida", "429 — demasiados pedidos este minuto. La key sirve.");
      return;
    }
    if (!res.ok) {
      fail("Pixabay: key válida", `HTTP ${res.status} — ${short(await res.text())}`);
      return;
    }
    const hits = (await res.json()).hits ?? [];
    const conUrl = hits.filter((h) => Object.values(h.videos ?? {}).some((v) => v?.url));
    if (conUrl.length === 0) fail("Pixabay: key válida", "Respondió 200 pero sin clips descargables.");
    else pass("Pixabay: key válida", `${hits.length} clips con variante descargable`);
  } catch (e) {
    fail("Pixabay: key válida", short(e.message ?? e));
  }
}

// ─── Claude (IA de texto principal + búsqueda de material oficial) ──────────
// Opcional mientras exista GEMINI_API_KEY de respaldo; sin ninguna de las dos
// no hay orquestador. Un mensaje mínimo cuesta fracciones de centavo.

async function checkClaude(key, geminiKey, modelo = "claude-opus-5-5") {
  if (!key) {
    if (geminiKey) warn("ANTHROPIC_API_KEY presente", "Falta — el texto lo hace Gemini y la estrategia 🏢 Material oficial queda apagada.");
    else fail("ANTHROPIC_API_KEY presente", "No hay ninguna IA de texto: cargá ANTHROPIC_API_KEY en .env.local (console.anthropic.com).");
    return;
  }
  pass("ANTHROPIC_API_KEY presente", mask(key));
  try {
    const res = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: modelo, max_tokens: 16, output_config: { effort: "low" }, messages: [{ role: "user", content: "Decí ok" }] }),
    }, 60_000);
    const body = await res.text();
    if (res.status === 401) fail("Claude: key válida", "401 — la API key es inválida. Copiala de nuevo de console.anthropic.com.");
    else if (res.status === 400 && /credit balance/i.test(body)) fail("Claude: key válida", "La key sirve pero no tiene saldo: cargá crédito en console.anthropic.com → Billing.");
    else if (res.status === 429) warn("Claude: key válida", "429 — límite de uso. La key sirve.");
    else if (!res.ok) fail("Claude: key válida", `HTTP ${res.status} — ${short(body)}`);
    else pass("Claude: key válida", modelo);
  } catch (e) {
    fail("Claude: key válida", short(e.message ?? e));
  }
}

// ─── 4. Groq ─────────────────────────────────────────────────────────────────

const GROQ_MODEL = "whisper-large-v3"; // src/app/api/video/transcribe/route.ts

async function checkGroq(key) {
  if (!key) {
    fail("GROQ_API_KEY presente", "Falta en .env.local — sin esto no se puede transcribir ningún video.");
    return;
  }
  pass("GROQ_API_KEY presente", mask(key));

  try {
    const res = await fetchWithTimeout("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      fail("Groq: key válida", `HTTP ${res.status} — ${short(await res.text())}`);
      return;
    }
    const data = await res.json();
    const ids = (data.data ?? []).map((m) => m.id);
    pass("Groq: key válida", `${ids.length} modelos disponibles`);
    if (ids.includes(GROQ_MODEL)) pass(`Groq: modelo ${GROQ_MODEL} disponible`);
    else fail(`Groq: modelo ${GROQ_MODEL} disponible`, `No está en la lista. Whisper disponibles: ${ids.filter((i) => i.includes("whisper")).join(", ") || "ninguno"}`);
  } catch (e) {
    fail("Groq: key válida", short(e.message ?? e));
  }
}

// ─── 5. ffmpeg ───────────────────────────────────────────────────────────────

// No alcanza con que el paquete resuelva una ruta: hay que EJECUTAR el binario,
// y además verificar que fluent-ffmpeg (que es lo que usa /api/video/transcribe)
// lo encuentre. Chequear sólo el paquete daba verde mientras la transcripción
// fallaba con "Cannot find ffmpeg", porque fluent-ffmpeg busca en el PATH.
async function checkFfmpeg() {
  let bin;
  try {
    const mod = await import("@ffmpeg-installer/ffmpeg");
    bin = mod.default?.path ?? mod.path;
    if (!bin || !existsSync(bin)) {
      fail("ffmpeg: binario presente", "El paquete resolvió una ruta que no existe. Corré 'npm install'.");
      return;
    }
    pass("ffmpeg: binario presente", path.basename(bin));
  } catch (e) {
    fail("ffmpeg: binario presente", short(e.message ?? e));
    return;
  }

  // ¿Corre?
  try {
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync(bin, ["-version"], { encoding: "utf8" });
    const linea = (r.stdout ?? "").split("\n")[0] ?? "";
    if (r.status === 0 && linea.includes("ffmpeg version")) pass("ffmpeg: ejecuta", linea.slice(0, 60));
    else fail("ffmpeg: ejecuta", `salió con código ${r.status}. ${short(r.stderr ?? "")}`);
  } catch (e) {
    fail("ffmpeg: ejecuta", short(e.message ?? e));
  }

  // ¿Lo encuentra fluent-ffmpeg, que es la vía real de la transcripción?
  try {
    const mod = await import("fluent-ffmpeg");
    const fluent = mod.default ?? mod;
    fluent.setFfmpegPath(bin);
    const encontrado = await new Promise((resolve) => {
      try {
        fluent().getAvailableFormats((err) => resolve(!err));
      } catch {
        resolve(false);
      }
    });
    if (encontrado) pass("ffmpeg: fluent-ffmpeg lo encuentra");
    else fail("ffmpeg: fluent-ffmpeg lo encuentra", "La transcripción va a fallar con 'Cannot find ffmpeg'. Revisá setFfmpegPath en src/app/api/video/transcribe/route.ts.");
  } catch (e) {
    warn("ffmpeg: fluent-ffmpeg lo encuentra", short(e.message ?? e, 100));
  }
}

// ─── 6. Lógica pura de trim y segmentos ──────────────────────────────────────
//
// El recorte in/out corre TODA la línea de tiempo (palabras, efectos, visuales,
// clips) al nuevo cero. Es la clase de lógica donde un off-by-one no se ve en el
// preview pero desincroniza los subtítulos del video exportado, así que se
// chequea acá con casos concretos en vez de a ojo.
//
// Importa el .ts directo: Node 22.18+ / 24 hacen type-stripping sin flags.

async function checkTrimLogic() {
  let trim;
  try {
    trim = await import("../src/lib/video-trim.ts");
  } catch (e) {
    warn("Lógica de trim", `No se pudo importar video-trim.ts (¿Node < 22.18?): ${short(e.message ?? e, 100)}`);
    return;
  }

  const { applyTrim, getTrimWindow, suggestNewSegmentSlot, parseTime, formatSec, reflowTopVisuals } = trim;

  const transcription = {
    text: "uno dos tres cuatro cinco",
    duration: 60,
    language: "es",
    words: [
      { word: "uno", start: 1, end: 2 },
      { word: "dos", start: 21, end: 22 },
      { word: "tres", start: 30, end: 31 },
      { word: "cuatro", start: 49, end: 50 },
      { word: "cinco", start: 55, end: 56 },
    ],
  };

  const analysis = {
    title: "T", caption: "C", hashtags: [],
    effects: [
      { type: "zoom", startSec: 18, endSec: 24 },      // cruza el borde de entrada
      { type: "highlight", startSec: 31, endSec: 31 }, // puntual, adentro
      { type: "bw", startSec: 5, endSec: 8 },          // afuera
    ],
    splitScreenAt: [10, 35, 58],
    topVisuals: [
      { atSec: 0, durationSec: 6, kind: "kinetic", text: "a" },
      { atSec: 25, durationSec: 6, kind: "unsplash", text: "b", imageUrl: "x" },
      { atSec: 18, durationSec: 8, kind: "asset", text: "c", assetId: "a1", clipOffsetSec: 3 },
    ],
  };

  const casos = [];
  const check = (nombre, fn) => {
    try {
      const problema = fn();
      casos.push({ nombre, problema: problema || null });
    } catch (e) {
      casos.push({ nombre, problema: String(e.message ?? e) });
    }
  };

  check("ventana 20→50 dura 30s", () => {
    const w = getTrimWindow({ duration: 60 }, { trimStartSec: 20, trimEndSec: 50 });
    if (w.durationSec !== 30) return `esperaba 30, dio ${w.durationSec}`;
  });
  check("sin trim usa el video entero", () => {
    const w = getTrimWindow({ duration: 60 }, {});
    if (w.durationSec !== 60 || w.isTrimmed) return "debería no estar trimmeado";
  });
  check("fin más allá del video se recorta", () => {
    const w = getTrimWindow({ duration: 60 }, { trimStartSec: 50, trimEndSec: 999 });
    if (w.endSec !== 60) return `esperaba 60, dio ${w.endSec}`;
  });
  check("fin antes del inicio no rompe", () => {
    const w = getTrimWindow({ duration: 60 }, { trimStartSec: 30, trimEndSec: 10 });
    if (!(w.durationSec >= 1)) return `duración inválida: ${w.durationSec}`;
  });

  const { transcription: tr, analysis: an } = applyTrim(transcription, analysis, { trimStartSec: 20, trimEndSec: 50 });

  check("descarta palabras fuera de rango", () => {
    const got = tr.words.map((w) => w.word).join(",");
    if (got !== "dos,tres,cuatro") return `quedaron: ${got}`;
  });
  check("corre los timestamps al nuevo cero", () => {
    if (tr.words[0].start !== 1) return `esperaba 1, dio ${tr.words[0].start}`;
  });
  check("recorta efectos que cruzan el borde", () => {
    const z = an.effects.find((e) => e.type === "zoom");
    if (!z || z.startSec !== 0 || z.endSec !== 4) return `zoom quedó ${z?.startSec}–${z?.endSec}, esperaba 0–4`;
  });
  check("conserva efectos puntuales adentro", () => {
    const h = an.effects.find((e) => e.type === "highlight");
    if (!h || h.startSec !== 11) return `highlight quedó en ${h?.startSec}, esperaba 11`;
  });
  check("descarta efectos de afuera", () => {
    if (an.effects.some((e) => e.type === "bw")) return "el bw de 5–8s debería haberse ido";
  });
  check("filtra splitScreenAt", () => {
    const got = JSON.stringify(an.splitScreenAt);
    if (got !== "[15]") return `quedó ${got}, esperaba [15]`;
  });
  check("avanza clipOffsetSec del clip cortado por la cabeza", () => {
    const c = an.topVisuals.find((v) => v.text === "c");
    if (!c || c.clipOffsetSec !== 5) return `clipOffsetSec quedó ${c?.clipOffsetSec}, esperaba 5`;
  });
  check("no inventa clipOffsetSec en los que no se cortan", () => {
    const b = an.topVisuals.find((v) => v.text === "b");
    if (b?.clipOffsetSec !== undefined) return `apareció clipOffsetSec=${b?.clipOffsetSec}`;
  });
  check("sin trim no clona objetos", () => {
    const r = applyTrim(transcription, analysis, {});
    if (r.transcription !== transcription) return "clonó de más — hace re-render inútil del Player";
  });
  check("segmento nuevo cae en el hueco más grande", () => {
    const v = [
      { atSec: 0, durationSec: 5, kind: "kinetic", text: "" },
      { atSec: 40, durationSec: 5, kind: "kinetic", text: "" },
    ];
    const s = suggestNewSegmentSlot(v, 60);
    if (s.atSec !== 5) return `sugirió ${s.atSec}s, esperaba 5s`;
  });
  const { isVoiceOverAt, normalizeVoiceOverRanges, suggestVoiceOverSlot } = trim;

  check("audio en off por tramos: adentro sí, afuera no", () => {
    const f = { voiceOverRanges: [{ startSec: 20, endSec: 50 }] };
    if (isVoiceOverAt(10, f)) return "10s está fuera del tramo y dio true";
    if (!isVoiceOverAt(35, f)) return "35s está dentro del tramo y dio false";
    if (isVoiceOverAt(60, f)) return "60s está después del tramo y dio true";
  });
  check("audio en off por tramos: bordes", () => {
    const f = { voiceOverRanges: [{ startSec: 20, endSec: 50 }] };
    if (!isVoiceOverAt(20, f)) return "el inicio del tramo debe entrar";
    if (isVoiceOverAt(50, f)) return "el fin del tramo NO debe entrar (evita pisarse con el siguiente)";
  });
  check("los tramos ganan sobre el booleano global", () => {
    const f = { voiceOver: true, voiceOverRanges: [{ startSec: 20, endSec: 50 }] };
    if (isVoiceOverAt(5, f)) return "con tramos definidos, 5s debería quedar fuera aunque voiceOver sea true";
  });
  check("sin tramos manda el booleano", () => {
    if (!isVoiceOverAt(5, { voiceOver: true })) return "voiceOver true debería aplicar a todo";
    if (isVoiceOverAt(5, { voiceOver: false })) return "voiceOver false no debería aplicar";
  });
  check("fusiona tramos solapados", () => {
    const r = normalizeVoiceOverRanges(
      [{ startSec: 30, endSec: 50 }, { startSec: 20, endSec: 35 }],
      60
    );
    if (r.length !== 1) return `esperaba 1 tramo fusionado, dio ${r.length}`;
    if (r[0].startSec !== 20 || r[0].endSec !== 50) return `fusionó mal: ${r[0].startSec}–${r[0].endSec}`;
  });
  check("descarta tramos demasiado cortos", () => {
    const r = normalizeVoiceOverRanges([{ startSec: 10, endSec: 10.2 }], 60);
    if (r.length !== 0) return "un tramo de 0.2s no debería sobrevivir";
  });
  check("el trim corre los tramos de audio en off", () => {
    const t = { text: "x", duration: 60, language: "es", words: [] };
    const a = { title: "", caption: "", hashtags: [], effects: [] };
    const { form } = applyTrim(t, a, {
      trimStartSec: 20, trimEndSec: 50,
      voiceOverRanges: [{ startSec: 25, endSec: 40 }, { startSec: 55, endSec: 58 }],
    });
    const r = form.voiceOverRanges;
    if (r.length !== 1) return `esperaba 1 tramo (el otro cae fuera), dio ${r.length}`;
    if (r[0].startSec !== 5 || r[0].endSec !== 20) return `corrió mal: ${r[0].startSec}–${r[0].endSec}, esperaba 5–20`;
  });
  check("tramo nuevo cae en el hueco más grande", () => {
    const s = suggestVoiceOverSlot([{ startSec: 0, endSec: 5 }], 60, 10);
    if (s.startSec !== 5) return `sugirió ${s.startSec}s, esperaba 5s`;
  });

  // Regresión: los segmentos salen de las palabras de Whisper, así que sólo
  // cubrían el tiempo donde alguien habla. En un video de 60s con 3s de habla
  // quedaba UN segmento y 57 segundos con el cartel del título fijo: el panel
  // parecía muerto y regenerar no cambiaba nada.
  check("los segmentos cubren todo el video, no sólo donde se habla", () => {
    const page = readFileSync(path.join(ROOT, "src/app/api/video/segment-visuals/route.ts"), "utf8");
    if (!page.includes("function cubrirHuecos")) {
      return "falta cubrirHuecos() — los huecos sin habla van a quedar sin segmento";
    }
    if (!/segments\s*=\s*cubrirHuecos\(/.test(page)) {
      return "cubrirHuecos() existe pero no se está aplicando a los segmentos";
    }
  });

  // Regresión de UI: cuando se agregó el kind "stock" se actualizó el motor de
  // render pero NO la lista de "Corregir visuales", que no miraba videoUrl. El
  // resultado era que los clips de stock aparecían como "✨ Texto" y sin
  // miniatura: el usuario veía que "no trajo ningún video" aunque sí estaban.
  // Esto verifica que el front sepa representar TODOS los kinds.
  check("la UI contempla todos los kinds de segmento", () => {
    const page = readFileSync(path.join(ROOT, "src/app/video/new/page.tsx"), "utf8");
    const tipos = readFileSync(path.join(ROOT, "src/lib/video-types.ts"), "utf8");

    const m = /export type TopVisualKind =([^;]+);/.exec(tipos);
    if (!m) return "no se pudo leer TopVisualKind de video-types.ts";
    const kinds = [...m[1].matchAll(/"([a-z]+)"/g)].map((x) => x[1]);

    // El bloque del editor de visuales: desde kindLabel hasta el cierre del map.
    const bloque = page.slice(page.indexOf("const kindLabel"), page.indexOf("const kindLabel") + 1200);
    if (!bloque) return "no se encontró el bloque de kindLabel";

    const faltan = kinds.filter((k) => k !== "kinetic" && !bloque.includes(`"${k}"`));
    if (faltan.length > 0) {
      return `kinds sin etiqueta propia en el editor: ${faltan.join(", ")} — van a mostrarse como "Texto"`;
    }

    // Y que la miniatura mire videoUrl, no sólo imageUrl.
    if (!page.includes("v.imageUrl ?? v.videoUrl") && !page.includes("v.videoUrl ?? v.imageUrl")) {
      return "el preview del segmento no contempla videoUrl — los clips de stock quedarían sin miniatura";
    }
  });

  // Regresión: Pexels no tiene sort_by en /videos/search (confirmado en su
  // documentación oficial) — el orden del array ES su ranking de relevancia.
  // El código llegó a re-ordenar por duración ascendente antes de elegir,
  // descartando esa relevancia por completo: con una query abstracta, el
  // resultado más corto (pero menos relacionado) le ganaba al más relevante.
  // Síntoma real reportado: un video sobre el modelo de Kuramoto trajo una
  // pareja besándose. Este check es estático porque los resultados de Pexels
  // varían con el tiempo — lo que hay que congelar es que el CÓDIGO no vuelva
  // a descartar el orden de la API.
  check("Pexels: no se descarta el orden de relevancia de la API", () => {
    const routeSrc = readFileSync(path.join(ROOT, "src/app/api/video/segment-visuals/route.ts"), "utf8");
    const inicio = routeSrc.indexOf("async function fetchPexelsVideo");
    if (inicio === -1) return "no se encontró fetchPexelsVideo";
    const cuerpo = routeSrc.slice(inicio, inicio + 2500);
    if (/\.sort\(\(a,\s*b\)\s*=>\s*a\.duration\s*-\s*b\.duration\)/.test(cuerpo)) {
      return "vuelve a reordenar por duración ascendente antes de elegir — eso descarta la relevancia de Pexels";
    }
  });

  // Misma regla para Pixabay, y que "stock" pruebe Pixabay cuando Pexels falla.
  check("Pixabay: respaldo de Pexels y sin reordenar la relevancia", () => {
    const routeSrc = readFileSync(path.join(ROOT, "src/app/api/video/segment-visuals/route.ts"), "utf8");
    const inicio = routeSrc.indexOf("async function fetchPixabayVideo");
    if (inicio === -1) return "no se encontró fetchPixabayVideo";
    const cuerpo = routeSrc.slice(inicio, inicio + 3000);
    if (/\.sort\(\(a,\s*b\)\s*=>\s*a\.duration\s*-\s*b\.duration\)/.test(cuerpo)) {
      return "reordena por duración ascendente — descarta el orden de la API";
    }
    if (!/intentarStock\(/.test(routeSrc) || !/intentarPixabay\(/.test(routeSrc)) {
      return "la estrategia stock ya no cae a Pixabay cuando Pexels falla";
    }
  });

  check("parseo de tiempo mm:ss y segundos", () => {
    if (parseTime("1:35") !== 95) return `1:35 dio ${parseTime("1:35")}`;
    if (parseTime("95") !== 95) return `95 dio ${parseTime("95")}`;
    if (parseTime("abc") !== null) return "'abc' debería dar null";
    if (formatSec(95) !== "1:35") return `formatSec(95) dio ${formatSec(95)}`;
  });

  // reflowTopVisuals — pedido del usuario: "subo 2 videos, les hago lock, si
  // agrego más segmentos el resto se reorganiza (se achica) alrededor de los
  // que bloqueé". Los bloqueados no se mueven un milímetro; el resto se
  // reescala proporcionalmente para llenar el hueco que les queda.
  const rf = (over) => ({ kind: "kinetic", text: "x", ...over });

  check("reflow: timeline ya consistente no cambia nada", () => {
    const vis = [
      rf({ atSec: 0, durationSec: 15 }),
      rf({ atSec: 15, durationSec: 15, locked: true }),
      rf({ atSec: 30, durationSec: 30 }),
    ];
    const r = reflowTopVisuals(vis, 60);
    for (let i = 0; i < vis.length; i++) {
      if (Math.abs(r[i].atSec - vis[i].atSec) > 0.01) return `segmento ${i} se movió sin necesidad`;
      if (Math.abs(r[i].durationSec - vis[i].durationSec) > 0.01) return `segmento ${i} cambió de duración sin necesidad`;
    }
  });

  check("reflow: agregar segmentos entre 2 locks achica el resto, no los locks", () => {
    const vis = [
      rf({ atSec: 15, durationSec: 15, locked: true, text: "LOCK_A" }),
      rf({ atSec: 30, durationSec: 10, text: "U1" }),
      rf({ atSec: 40, durationSec: 10, text: "U2" }),
      rf({ atSec: 32, durationSec: 4, text: "NUEVO" }), // se agregó, se pisa con U1/U2
      rf({ atSec: 50, durationSec: 20, locked: true, text: "LOCK_B" }),
    ];
    const r = reflowTopVisuals(vis, 70);
    const lockA = r.find((v) => v.text === "LOCK_A");
    const lockB = r.find((v) => v.text === "LOCK_B");
    if (lockA.atSec !== 15 || lockA.durationSec !== 15) return "LOCK_A se movió — no debería";
    if (lockB.atSec !== 50 || lockB.durationSec !== 20) return "LOCK_B se movió — no debería";
    const entreLocks = r.filter((v) => v.atSec >= 30 && v.atSec < 50);
    const suma = entreLocks.reduce((a, v) => a + v.durationSec, 0);
    if (Math.abs(suma - 20) > 0.1) return `los libres entre locks deberían sumar 20s exactos, dio ${suma}`;
    if (entreLocks.some((v) => v.atSec < 30 || v.atSec + v.durationSec > 50.01)) return "algún segmento libre invade el hueco de un lock";
  });

  check("reflow: nunca deja que un segmento libre pise el final del video", () => {
    const vis = [
      rf({ atSec: 0, durationSec: 5, locked: true, text: "LOCK" }),
      ...Array.from({ length: 15 }, (_, i) => rf({ atSec: 5 + i * 0.01, durationSec: 0.01, text: `U${i}` })),
    ];
    const r = reflowTopVisuals(vis, 5.3); // 0.3s libres para 15 segmentos — no entran todos
    const lock = r.find((v) => v.text === "LOCK");
    if (lock.atSec !== 0 || lock.durationSec !== 5) return "el lock no debería moverse ni en el caso patológico";
    if (r.some((v) => v.atSec + v.durationSec > 5.31)) return "algún segmento se pasó del final del video";
  });

  check("reflow: no muta el array que recibe", () => {
    const vis = [rf({ atSec: 0, durationSec: 10, locked: true }), rf({ atSec: 10, durationSec: 10 })];
    const copia = JSON.parse(JSON.stringify(vis));
    reflowTopVisuals(vis, 30);
    if (JSON.stringify(vis) !== JSON.stringify(copia)) return "mutó el array de entrada";
  });

  // ─── Quitar silencios y muletillas ──────────────────────────────────────────
  const { calcularCortes, cortesEnVentana, aplicarCortes, getDuracionFinal, mapearTiempo, tramosConservados } = trim;
  // 20s: habla 1-3, pausa de 4s, "eh" pegado en 7.2-7.5, habla 7.6-10, silencio hasta el final.
  const conPausas = {
    text: "hola que tal eh bueno sigo", duration: 20, language: "es",
    words: [
      { word: "hola", start: 1, end: 2 }, { word: "que", start: 2.1, end: 2.5 }, { word: "tal", start: 2.6, end: 3 },
      { word: "Eh,", start: 7.2, end: 7.5 },
      { word: "bueno", start: 7.6, end: 8 }, { word: "sigo", start: 8.2, end: 10 },
    ],
  };

  check("cortes: apagado no corta nada", () => {
    if (calcularCortes(conPausas, {}).length !== 0) return "cortó sin que el usuario lo pidiera";
  });

  check("cortes: detecta silencio inicial, pausa, muletilla y silencio final", () => {
    const c = calcularCortes(conPausas, { quitarSilencios: true, silencioMinSec: 0.6 });
    const pausa = c.find((x) => x.startSec > 2.9 && x.endSec < 7.7);
    if (!c.some((x) => x.startSec === 0)) return "no cortó el silencio del principio";
    if (!c.some((x) => x.endSec === 20)) return "no cortó el silencio del final";
    if (!pausa) return "no cortó la pausa de 4s entre frases";
    if (pausa.motivo !== "muletilla") return `la pausa contiene un "eh" y quedó marcada como ${pausa.motivo}`;
    if (c.some((x) => x.startSec < 3 + 0.14 && x.endSec > 3)) return "le comió el aire a la última palabra antes de la pausa";
  });

  check("cortes: nunca parte una palabra hablada", () => {
    const c = calcularCortes(conPausas, { quitarSilencios: true, silencioMinSec: 0.35 });
    const habladas = conPausas.words.filter((w) => !/^eh/i.test(w.word));
    const pisada = habladas.find((w) => c.some((x) => x.startSec < w.end && x.endSec > w.start));
    if (pisada) return `el corte pisa "${pisada.word}"`;
  });

  check("cortes: la duración final = recorte − cortes, y los tramos no dejan huecos", () => {
    const form = { quitarSilencios: true, silencioMinSec: 0.6 };
    const { durationSec, ahorroSec, cortes } = getDuracionFinal(conPausas, form);
    if (Math.abs(durationSec + ahorroSec - 20) > 0.01) return `${durationSec} + ${ahorroSec} ≠ 20`;
    const tramos = tramosConservados(cortes, 20);
    for (let i = 1; i < tramos.length; i++) {
      const finAnterior = tramos[i - 1].salidaSec + (tramos[i - 1].hastaSec - tramos[i - 1].desdeSec);
      if (Math.abs(finAnterior - tramos[i].salidaSec) > 0.01) return `hueco entre el tramo ${i - 1} y el ${i}`;
    }
  });

  check("cortes: subtítulos y visuales se corren y la muletilla desaparece", () => {
    const form = { quitarSilencios: true, silencioMinSec: 0.6 };
    const cortes = cortesEnVentana(calcularCortes(conPausas, form), { startSec: 0, endSec: 20 });
    const an = {
      title: "", caption: "", hashtags: [], effects: [{ type: "zoom", startSec: 7.6, endSec: 9 }],
      topVisuals: [
        { atSec: 0, durationSec: 4, kind: "kinetic", text: "A" },
        { atSec: 4, durationSec: 3, kind: "kinetic", text: "SILENCIO" }, // casi todo pausa → se funde
        { atSec: 7, durationSec: 13, kind: "kinetic", text: "B" },
      ],
    };
    const r = aplicarCortes(conPausas, an, {}, cortes);
    if (r.transcription.words.some((w) => /^eh/i.test(w.word))) return "la muletilla sigue en los subtítulos";
    const bueno = r.transcription.words.find((w) => w.word === "bueno");
    if (!bueno || bueno.start > 4) return `"bueno" no se adelantó (quedó en ${bueno?.start})`;
    if (r.analysis.topVisuals.some((v) => v.durationSec < 0.6)) return "quedó un visual cortito que parpadea";
    const fin = r.analysis.topVisuals.reduce((a, v) => Math.max(a, v.atSec + v.durationSec), 0);
    if (Math.abs(fin - r.duracionSec) > 0.01) return `los visuales terminan en ${fin}s y el video dura ${r.duracionSec}s`;
    const zoom = r.analysis.effects[0];
    if (!zoom || Math.abs(zoom.startSec - mapearTiempo(7.6, r.tramos)) > 0.01) return "el efecto no se corrió con el corte";
  });

  // Caso real: Whisper estiró "palabra" (4.8→6.1) por encima de una pausa que
  // en el audio va de 5.09 a 6.03. Sin los silencios del audio no se corta.
  const estirada = {
    text: "una palabra larga", duration: 10, language: "es",
    words: [{ word: "una", start: 4, end: 4.7 }, { word: "palabra", start: 4.8, end: 6.1 }, { word: "larga", start: 6.1, end: 7 }],
    silencios: [{ startSec: 0, endSec: 3.9 }, { startSec: 5.09, endSec: 6.03 }, { startSec: 7.2, endSec: 10 }],
  };
  check("cortes: usa los silencios del audio cuando Whisper estira una palabra", () => {
    const c = calcularCortes(estirada, { quitarSilencios: true, silencioMinSec: 0.6 });
    if (!c.some((x) => x.startSec > 5 && x.endSec < 6.1)) return "no cortó la pausa que Whisper tapó con la palabra estirada";
    const r = aplicarCortes(estirada, { title: "", caption: "", hashtags: [], effects: [] }, {}, cortesEnVentana(c, { startSec: 0, endSec: 10 }));
    if (!r.transcription.words.some((w) => w.word === "palabra")) return "borró del subtítulo una palabra real que sólo estaba estirada";
  });

  check("cortes: una transcripción vieja sin silencios sigue funcionando", () => {
    const vieja = { ...estirada, silencios: undefined };
    const c = calcularCortes(vieja, { quitarSilencios: true, silencioMinSec: 0.6 });
    if (!c.some((x) => x.startSec === 0)) return "sin silencios medidos dejó de cortar por huecos entre palabras";
  });

  check("cortes: se combinan con el recorte in/out", () => {
    const form = { trimStartSec: 5, trimEndSec: 20, quitarSilencios: true, silencioMinSec: 0.6 };
    const { durationSec, cortes } = getDuracionFinal(conPausas, form);
    if (cortes.some((c) => c.startSec < 0 || c.endSec > 15)) return "un corte quedó fuera de la ventana recortada";
    if (durationSec >= 15) return `con pausas adentro del recorte debería durar menos de 15s y dura ${durationSec}`;
  });

  // ─── Pantalla completa por segmento ────────────────────────────────────────
  const { layoutEn, progresoPantalla } = trim;
  const segs = [
    { atSec: 0, durationSec: 4, kind: "kinetic", text: "a" },
    { atSec: 4, durationSec: 4, kind: "kinetic", text: "b", pantalla: "visual" },
    { atSec: 8, durationSec: 4, kind: "kinetic", text: "c", pantalla: "visual" },
    { atSec: 12, durationSec: 4, kind: "kinetic", text: "d", pantalla: "cara" },
    { atSec: 16, durationSec: 4, kind: "kinetic", text: "e", pantalla: "dividida" },
  ];

  check("pantalla: sin pedido sigue el layout general", () => {
    if (layoutEn(1, segs, { layout: "split" }) !== "split") return "un segmento sin pedido cambió el split";
    if (layoutEn(1, segs, { layout: "split", voiceOver: true }) !== "voiceover") return "dejó de respetar el audio en off general";
  });

  check("pantalla: el pedido del segmento manda sobre el resto", () => {
    if (layoutEn(17, segs, { layout: "split", voiceOver: true }) !== "split") return "\"dividida\" no le ganó al audio en off";
    if (layoutEn(5, segs, { layout: "single" }) !== "voiceover") return "\"visual\" en un video de cara completa no mostró el visual";
    if (layoutEn(13, segs, { layout: "split", voiceOver: true }) !== "single") return "\"cara\" dentro de audio en off no mostró la cara";
  });

  check("pantalla: dos segmentos \"visual\" seguidos no parpadean en el borde", () => {
    for (const t of [7.9, 8, 8.05, 8.1]) {
      if (progresoPantalla(t, segs, "visual") < 0.99) return `en ${t}s volvió a 50/50 (${progresoPantalla(t, segs, "visual")})`;
    }
  });

  check("pantalla: \"visual\" y \"cara\" pegados nunca se animan a la vez", () => {
    for (let t = 11; t <= 13; t += 0.05) {
      if (progresoPantalla(t, segs, "visual") > 0 && progresoPantalla(t, segs, "cara") > 0) return `en ${t.toFixed(2)}s están las dos animaciones juntas`;
    }
    if (progresoPantalla(4.15, segs, "visual") <= 0 || progresoPantalla(4.15, segs, "visual") >= 1) return "la entrada no tiene rampa (salto brusco)";
  });

  // ─── Material oficial: leer lo que declara una página (src/lib/red.ts) ──────
  let red;
  try {
    red = await import("../src/lib/red.ts");
  } catch (e) {
    casos.push({ nombre: "importar red.ts", problema: short(e.message ?? e, 120) });
  }
  if (red) {
    check("oficial: lee HTML minificado (atributos sin comillas)", () => {
      // Caso real: deepmind.google escribe property=og:image, sin comillas.
      const html = '<meta content="Project Astra" property=og:title><meta content="https://x.googleusercontent.com/a=w1200" property=og:image>' +
        '<video class="v" autoplay loop muted><source src=https://storage.googleapis.com/m/astra__hero.mp4 type=video/mp4></video>';
      const c = red.candidatosEnHtml(html, "https://deepmind.google/models/project-astra/");
      if (c[0]?.tipo !== "video") return `el video del anuncio debería ir primero, quedó: ${JSON.stringify(c[0])}`;
      if (!c.some((x) => x.tipo === "imagen")) return "no encontró og:image sin comillas";
    });
    check("oficial: resuelve rutas relativas y descarta destinos internos", () => {
      const html = `<meta property="og:image" content="/img/hero.png"><video src="http://127.0.0.1/x.mp4"></video>`;
      const c = red.candidatosEnHtml(html, "https://empresa.com/anuncio");
      if (!c.some((x) => x.url === "https://empresa.com/img/hero.png")) return "no resolvió la ruta relativa contra la página";
      if (c.some((x) => x.url.includes("127.0.0.1"))) return "dejó pasar un destino interno (SSRF)";
    });
  }

  // ─── Parsers de silencios del audio (src/lib/silencios.ts) ─────────────────
  let sil;
  try {
    sil = await import("../src/lib/silencios.ts");
  } catch (e) {
    casos.push({ nombre: "importar silencios.ts", problema: short(e.message ?? e, 120) });
  }
  if (sil) {
    check("silencios: lee el umbral adaptativo de loudnorm", () => {
      const out = '[Parsed_loudnorm_0 @ x]\n{\n\t"input_i" : "-23.41",\n\t"input_thresh" : "-33.87",\n\t"output_i" : "-24.00"\n}';
      if (sil.parsearUmbralLoudnorm(out) !== -33.87) return `dio ${sil.parsearUmbralLoudnorm(out)}`;
      if (sil.parsearUmbralLoudnorm('"input_thresh" : "-inf"') !== null) return "un audio mudo (-inf) debería dar null, para usar el respaldo";
    });
    check("silencios: parsea pares start/end y cierra el silencio del final", () => {
      const out = "[silencedetect @ 0] silence_start: 0\n[silencedetect @ 0] silence_end: 1.2 | silence_duration: 1.2\n[silencedetect @ 0] silence_start: 14.35\n[silencedetect @ 0] silence_end: 15.38 | silence_duration: 1.03\n[silencedetect @ 0] silence_start: 58.1";
      const s = sil.parsearSilencedetect(out, 60);
      if (s.length !== 3) return `esperaba 3 silencios y dio ${s.length}`;
      if (s[2].endSec !== 60) return `el silencio final debería cerrarse en 60 y quedó en ${s[2].endSec}`;
    });
    check("silencios: lee la duración del encabezado de ffmpeg", () => {
      if (sil.parsearDuracionFfmpeg("  Duration: 00:02:54.98, start: 0.0") !== 174.98) return "no parseó 00:02:54.98";
    });
  }

  const fallidos = casos.filter((c) => c.problema);
  if (fallidos.length === 0) {
    pass("Lógica de trim y segmentos", `${casos.length} casos OK`);
  } else {
    for (const f of fallidos) fail(`Trim: ${f.nombre}`, f.problema);
  }
}

// ─── 7. Bundle de Remotion (opt-in: --bundle) ────────────────────────────────
//
// Es el único chequeo que ejercita el camino del EXPORT y no el del preview.
// Detecta imports que rompen sólo en el bundle server-side (típico: usar el
// alias @/ dentro de src/remotion/*) y valida que la duración calculada
// respete el trim. Tarda ~1 min, por eso no corre por defecto.

async function checkRemotionBundle() {
  try {
    const path = await import("node:path");
    const { bundle } = await import("@remotion/bundler");
    const { selectComposition } = await import("@remotion/renderer");

    const t0 = Date.now();
    const bundleLocation = await bundle({
      entryPoint: path.join(ROOT, "src", "remotion", "index.ts"),
      webpackOverride: (c) => c,
    });
    pass("Remotion: bundle compila", `${((Date.now() - t0) / 1000).toFixed(1)}s`);

    const transcription = {
      text: "uno dos tres", duration: 60, language: "es",
      words: [
        { word: "uno", start: 1, end: 2 },
        { word: "dos", start: 25, end: 26 },
        { word: "tres", start: 55, end: 56 },
      ],
    };
    const analysis = { title: "T", caption: "C", hashtags: [], effects: [], topVisuals: [] };
    const baseForm = { objective: "virality", tone: "conversational", format: "9:16", subtitleStyle: "highlighted", effects: [] };

    const escenarios = [
      { nombre: "sin trim", form: baseForm, esperadoSeg: 60 },
      { nombre: "trim 20→50", form: { ...baseForm, trimStartSec: 20, trimEndSec: 50 }, esperadoSeg: 30 },
      { nombre: "audio en off + trim 10→40", form: { ...baseForm, voiceOver: true, trimStartSec: 10, trimEndSec: 40 }, esperadoSeg: 30 },
      // 3 palabras de 1s + 0,15s de aire a cada lado = 3 tramos de 1,3s.
      { nombre: "quitar silencios", form: { ...baseForm, quitarSilencios: true, silencioMinSec: 0.6 }, esperadoSeg: 3.9 },
    ];

    for (const { nombre, form, esperadoSeg } of escenarios) {
      const comp = await selectComposition({
        serveUrl: bundleLocation,
        id: "Video",
        inputProps: { videoUrl: "", transcription, analysis, form },
        timeoutInMilliseconds: 120_000,
      });
      const seg = comp.durationInFrames / comp.fps;
      if (Math.abs(seg - esperadoSeg) > 0.1) {
        fail(`Remotion: duración ${nombre}`, `esperaba ${esperadoSeg}s, dio ${seg.toFixed(1)}s`);
      } else {
        pass(`Remotion: duración ${nombre}`, `${seg.toFixed(1)}s · ${comp.width}x${comp.height}`);
      }
    }
  } catch (e) {
    fail("Remotion: bundle compila", short(e.message ?? e, 220));
  }
}

// ─── 8. Endpoints del dev server ─────────────────────────────────────────────

/**
 * Distingue tres casos que dan diagnósticos muy distintos:
 *  - "off": no hay nada escuchando en el puerto → hay que levantar el server
 *  - "error": el server responde pero rompe → suele ser el caché .next corrupto
 *  - "ok": responde bien
 * Decir "levantá el server" cuando en realidad está corriendo y devolviendo 500
 * manda a buscar el problema al lugar equivocado.
 */
async function serverStatus() {
  // Reintenta: el dev server puede estar recompilando y devolver 404 o 500 por
  // un instante. Un falso "está roto" manda a borrar el caché al pedo.
  let ultimo = { estado: "off" };
  for (let intento = 0; intento < 3; intento++) {
    if (intento > 0) await new Promise((r) => setTimeout(r, 2500));
    try {
      const res = await fetchWithTimeout(BASE_URL, { method: "GET" }, 8000);
      if (res.ok) return { estado: "ok" };
      ultimo = { estado: "error", code: res.status };
    } catch {
      ultimo = { estado: "off" };
    }
  }
  return ultimo;
}

/** Transcripción sintética: sin timestamps, para ejercitar el camino degradado. */
const FAKE_TRANSCRIPTION = {
  text: "Hola, hoy te cuento tres claves para elegir una consultora de inteligencia artificial. Primero, mirá los proyectos reales que entregaron. Segundo, revisá quién compone el equipo. Tercero, pedí un caso de uso aplicado a tu negocio.",
  duration: 24,
  language: "es",
  words: [],
};

async function checkEndpoints() {
  const post = (url, body, ms) =>
    fetchWithTimeout(`${BASE_URL}${url}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, ms);

  // Home
  try {
    const res = await fetchWithTimeout(BASE_URL);
    res.ok ? pass("GET /") : fail("GET /", `HTTP ${res.status}`);
  } catch (e) {
    fail("GET /", short(e.message ?? e));
  }

  // Historial (lee data/history.json)
  try {
    const res = await fetchWithTimeout(`${BASE_URL}/api/history`);
    res.ok ? pass("GET /api/history") : fail("GET /api/history", `HTTP ${res.status} — ${short(await res.text())}`);
  } catch (e) {
    fail("GET /api/history", short(e.message ?? e));
  }

  // Unsplash vía la app
  try {
    const res = await fetchWithTimeout(`${BASE_URL}/api/image/unsplash?query=technology`);
    const body = await res.text();
    if (!res.ok) fail("GET /api/image/unsplash", `HTTP ${res.status} — ${short(body)}`);
    else if (!JSON.parse(body).url) fail("GET /api/image/unsplash", "Sin campo url en la respuesta.");
    else pass("GET /api/image/unsplash");
  } catch (e) {
    fail("GET /api/image/unsplash", short(e.message ?? e));
  }

  // Generación de slides — el corazón de Feature 1
  try {
    const res = await post("/api/generate-post", {
      platform: "instagram",
      text: "Tres claves para elegir una consultora de IA: proyectos reales, equipo visible y un caso de uso aplicado a tu negocio.",
      objective: "educational",
      tone: "conversational",
      hashtagMode: "auto",
      slideCount: { min: 3, max: 4 },
      themeId: "allaideas",
    }, 90_000);
    const body = await res.text();
    if (!res.ok) {
      fail("POST /api/generate-post", `HTTP ${res.status} — ${short(body)}`);
    } else {
      const data = JSON.parse(body);
      const slides = data.slides ?? [];
      if (slides.length > 0) pass("POST /api/generate-post", `${slides.length} slides generados`);
      else fail("POST /api/generate-post", `Respondió 200 sin slides: ${short(body)}`);
    }
  } catch (e) {
    fail("POST /api/generate-post", short(e.message ?? e));
  }

  // Análisis de video (efectos + caption + hashtags)
  try {
    const res = await post("/api/video/analyze", {
      transcription: FAKE_TRANSCRIPTION,
      form: { objective: "educational", tone: "conversational", format: "9:16", subtitleStyle: "highlighted", effects: [] },
    }, 90_000);
    const body = await res.text();
    if (!res.ok) {
      fail("POST /api/video/analyze", `HTTP ${res.status} — ${short(body)}`);
    } else {
      const data = JSON.parse(body);
      if (data.title && Array.isArray(data.effects)) pass("POST /api/video/analyze", `título + ${data.effects.length} efectos`);
      else fail("POST /api/video/analyze", `Faltan campos en la respuesta: ${short(body)}`);
    }
  } catch (e) {
    fail("POST /api/video/analyze", short(e.message ?? e));
  }

  // Visuales del panel superior — la ruta que faltaba en el repo y hacía que el
  // video mostrara siempre el mismo cartel. Este es EL check de esa regresión.
  try {
    const strategies = SKIP_IMAGE
      ? ["unsplash", "stock", "kinetic"]
      : ["unsplash", "imagen", "stock", "kinetic"];
    const res = await post("/api/video/segment-visuals", { transcription: FAKE_TRANSCRIPTION, extraAssets: [], strategies }, 180_000);
    const body = await res.text();
    if (!res.ok) {
      fail("POST /api/video/segment-visuals", `HTTP ${res.status} — ${short(body)}`);
    } else {
      const visuals = JSON.parse(body).topVisuals ?? [];
      if (visuals.length === 0) {
        fail("POST /api/video/segment-visuals", "Devolvió 0 visuales — el panel superior quedaría vacío.");
      } else {
        const kinds = visuals.map((v) => v.kind);
        // Un segmento "con contenido" es el que trae imagen o clip de video.
        const withImage = visuals.filter((v) => v.imageUrl || v.videoUrl).length;
        pass("POST /api/video/segment-visuals", `${visuals.length} segmentos · kinds: ${[...new Set(kinds)].join(", ")}`);

        // Regresión concreta: si TODOS los visuales son kinetic, estamos otra
        // vez en el bug original (mismo cartel durante todo el video).
        if (kinds.every((k) => k === "kinetic")) {
          fail("Visuales variados (no todo kinetic)", "Los 100% de los segmentos cayeron a texto animado — es el síntoma del bug de 'siempre lo mismo'.");
        } else {
          pass("Visuales variados (no todo kinetic)", `${withImage} de ${visuals.length} con imagen`);
        }

        // Y si hay contenido, que no sea todo la misma URL.
        const urls = visuals.map((v) => v.imageUrl || v.videoUrl).filter(Boolean);
        if (urls.length >= 2) {
          const unique = new Set(urls).size;
          if (unique === 1) fail("Visuales distintos entre segmentos", "Todos los segmentos comparten la misma URL.");
          else pass("Visuales distintos entre segmentos", `${unique} únicos de ${urls.length}`);
        }

        // Los clips de stock los descarga Remotion durante el render: si uno
        // pesa cientos de MB, el export se vuelve larguísimo o se cae.
        const clips = visuals.filter((v) => v.kind === "stock" && v.videoUrl);
        if (clips.length > 0) {
          let maxMb = 0;
          for (const c of clips) {
            try {
              const h = await fetchWithTimeout(c.videoUrl, { method: "HEAD" }, 20_000);
              maxMb = Math.max(maxMb, Number(h.headers.get("content-length") ?? 0) / 1024 / 1024);
            } catch { /* si el HEAD falla lo cubre el render */ }
          }
          if (maxMb > 60) {
            warn("Peso de los clips de stock", `el más pesado son ${maxMb.toFixed(0)} MB — el render va a tardar en bajarlo`);
          } else {
            pass("Peso de los clips de stock", `${clips.length} clips · el más pesado ${maxMb.toFixed(1)} MB`);
          }
        }
      }
    }
  } catch (e) {
    fail("POST /api/video/segment-visuals", short(e.message ?? e));
  }

  // Regresión: un segmento bloqueado (🔒) tiene que sobrevivir "Regenerar"
  // intacto. Antes, lockedVisuals no existía: cada regenerada le pedía todo
  // de nuevo a la IA y le pasaba por encima a cualquier cosa que el usuario
  // hubiera fijado a mano. Se manda un texto inventado como marca — si el
  // orquestador lo "adivinara" de nuevo por las suyas sería casualidad, así
  // que encontrarlo intacto en la posición exacta prueba que no se re-generó.
  try {
    const strategies = ["kinetic"];
    const primera = await post("/api/video/segment-visuals", { transcription: FAKE_TRANSCRIPTION, extraAssets: [], strategies }, 60_000);
    const primeraBody = JSON.parse(await primera.text());
    const visuales = primeraBody.topVisuals ?? [];
    if (!primera.ok || visuales.length < 3) {
      fail("Segmentos bloqueados sobreviven Regenerar", `No se pudo armar el caso base: HTTP ${primera.status}, ${visuales.length} segmentos`);
    } else {
      const marcaA = "SEGMENTO_BLOQUEADO_QA_A";
      const marcaB = "SEGMENTO_BLOQUEADO_QA_B";
      const lockA = { ...visuales[0], locked: true, text: marcaA };
      const lockB = { ...visuales[visuales.length - 1], locked: true, text: marcaB };

      const segunda = await post(
        "/api/video/segment-visuals",
        { transcription: FAKE_TRANSCRIPTION, extraAssets: [], strategies, lockedVisuals: [lockA, lockB] },
        60_000
      );
      const segundaBody = JSON.parse(await segunda.text());
      const resultado = segundaBody.topVisuals ?? [];

      if (!segunda.ok) {
        fail("Segmentos bloqueados sobreviven Regenerar", `HTTP ${segunda.status} — ${short(JSON.stringify(segundaBody))}`);
      } else {
        const encontrarA = resultado.find((v) => v.text === marcaA);
        const encontrarB = resultado.find((v) => v.text === marcaB);
        const okA = encontrarA && Math.abs(encontrarA.atSec - lockA.atSec) < 0.01 && Math.abs(encontrarA.durationSec - lockA.durationSec) < 0.01;
        const okB = encontrarB && Math.abs(encontrarB.atSec - lockB.atSec) < 0.01 && Math.abs(encontrarB.durationSec - lockB.durationSec) < 0.01;

        if (okA && okB) {
          pass("Segmentos bloqueados sobreviven Regenerar", `ambos marcadores intactos en su posición original de ${resultado.length} segmentos`);
        } else {
          fail(
            "Segmentos bloqueados sobreviven Regenerar",
            `A: ${okA ? "ok" : "perdido o movido"} · B: ${okB ? "ok" : "perdido o movido"}`
          );
        }

        // Que además no haya quedado un hueco o un solapamiento donde se
        // recortó la línea de tiempo alrededor de los bloqueados.
        const ordenados = [...resultado].sort((a, b) => a.atSec - b.atSec);
        let huecoOSolape = false;
        for (let i = 1; i < ordenados.length; i++) {
          const finAnterior = ordenados[i - 1].atSec + ordenados[i - 1].durationSec;
          if (Math.abs(finAnterior - ordenados[i].atSec) > 0.5) huecoOSolape = true;
        }
        if (huecoOSolape) fail("Sin huecos alrededor de lo bloqueado", "quedó un hueco o solapamiento en la línea de tiempo tras el carve-out");
        else pass("Sin huecos alrededor de lo bloqueado");
      }
    }
  } catch (e) {
    fail("Segmentos bloqueados sobreviven Regenerar", short(e.message ?? e));
  }

  // Regresión: segment-visuals llegó a tardar 3 MINUTOS con las 4 estrategias
  // activas — Unsplash, Pexels y Gemini no tenían ningún timeout, así que un
  // solo proveedor lento se llevaba puesta toda la respuesta (Promise.all
  // espera al más lento). Ahora cada fetch externo tiene su propio techo
  // (15-20s) más una red de 40s por segmento. Este check mide el tiempo real
  // con un texto largo — el caso que lo disparaba — y falla si se acerca al
  // comportamiento viejo, para detectar si alguien vuelve a sacar un timeout.
  if (!SKIP_IMAGE) {
    try {
      const textoLargo = {
        text: "Hoy hablo del modelo de Kuramoto y la sincronización de osciladores acoplados en sistemas físicos reales, aplicado a la biología y la ingeniería moderna.",
        duration: 45,
        language: "es",
        words: [],
      };
      const t0 = Date.now();
      const res = await post(
        "/api/video/segment-visuals",
        { transcription: textoLargo, extraAssets: [], strategies: ["stock", "unsplash", "imagen", "kinetic"], objective: "educational" },
        100_000
      );
      const segs = ((await res.text().then((t) => JSON.parse(t))).topVisuals ?? []).length;
      const seg_s = ((Date.now() - t0) / 1000).toFixed(1);
      if (!res.ok) {
        fail("Tiempo de segment-visuals (texto largo)", `HTTP ${res.status} en ${seg_s}s`);
      } else if (Date.now() - t0 > 70_000) {
        fail("Tiempo de segment-visuals (texto largo)", `tardó ${seg_s}s — se acerca al colgado viejo (llegó a 180s). Revisá que los timeouts de Unsplash/Pexels/Gemini sigan puestos.`);
      } else {
        pass("Tiempo de segment-visuals (texto largo)", `${seg_s}s · ${segs} segmentos`);
      }

      // Regresión de ritmo: un video de 45s tiene que dar ~11 segmentos (cada
      // ~4s, según benchmarks de retención de video corto), no los ~7-8 que
      // daba con el techo fijo viejo (MAX_SEGMENTS=12 para CUALQUIER duración,
      // que en un video de 3 min daba cortes de ~20s). Tolerancia amplia
      // porque el conteo exacto depende de dónde caen los huecos de habla.
      const promedioSeg = 45 / (segs || 1);
      if (segs < 6) {
        fail("Ritmo de corte (~4s por segmento)", `sólo ${segs} segmentos en 45s (${promedioSeg.toFixed(1)}s c/u) — el techo de segmentos no está escalando con la duración`);
      } else {
        pass("Ritmo de corte (~4s por segmento)", `${segs} segmentos en 45s · ${promedioSeg.toFixed(1)}s promedio`);
      }
    } catch (e) {
      fail("Tiempo de segment-visuals (texto largo)", short(e.message ?? e));
    }
  } else {
    warn("Tiempo de segment-visuals (texto largo)", "salteado por --no-image");
  }

  // Transcripción real: genera un video de prueba con ffmpeg y lo sube.
  // Es el único check que ejercita la cadena completa ffmpeg → Groq → Whisper,
  // que es justo donde apareció el "Cannot find ffmpeg".
  try {
    const { spawnSync } = await import("node:child_process");
    const os = await import("node:os");
    const { writeFileSync, readFileSync, rmSync } = await import("node:fs");
    const mod = await import("@ffmpeg-installer/ffmpeg");
    const bin = mod.default?.path ?? mod.path;
    const tmpVideo = path.join(os.tmpdir(), `te-qa-${Date.now()}.mp4`);

    // 3s de video con un tono: no importa qué transcriba, importa que la cadena
    // ffmpeg → extracción de audio → Groq responda sin romperse.
    const gen = spawnSync(bin, [
      "-y",
      "-f", "lavfi", "-i", "color=c=black:s=320x240:d=3",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
      tmpVideo,
    ], { encoding: "utf8" });

    if (gen.status !== 0) {
      warn("POST /api/video/transcribe", "no se pudo generar el video de prueba con ffmpeg");
    } else {
      const fd = new FormData();
      fd.append("file", new Blob([readFileSync(tmpVideo)], { type: "video/mp4" }), "prueba.mp4");
      const res = await fetchWithTimeout(`${BASE_URL}/api/video/transcribe`, { method: "POST", body: fd }, 120_000);
      const body = await res.text();
      rmSync(tmpVideo, { force: true });

      if (!res.ok) {
        let msg = short(body, 200);
        try {
          const j = JSON.parse(body);
          msg = j.hint ? `${j.error} → ${j.hint}` : `${j.error}: ${short(j.detail ?? "", 150)}`;
        } catch { /* no era JSON */ }
        fail("POST /api/video/transcribe", msg);
      } else {
        const data = JSON.parse(body);
        // El video de prueba es un tono puro, sin habla: Whisper puede devolver
        // 0 palabras y está bien. Lo que se valida es que la CADENA funcione
        // (ffmpeg extrajo el audio y Groq respondió) y que `words` sea siempre
        // un array, porque toda la app lo asume.
        if (!Array.isArray(data.words) || typeof data.text !== "string") {
          fail("POST /api/video/transcribe", `respondió 200 pero words/text no vienen normalizados: ${short(body, 150)}`);
        } else if (typeof data.duration !== "number" || data.duration <= 0) {
          fail("POST /api/video/transcribe", `no devolvió duración válida: ${short(body, 150)}`);
        } else {
          pass(
            "POST /api/video/transcribe",
            `ffmpeg + Whisper OK · ${data.duration.toFixed(1)}s · ${data.words.length} palabras` +
              (data.words.length === 0 ? " (el audio de prueba es un tono, sin habla)" : "")
          );
          // Los silencios del audio los usa "Quitar silencios". Si no vienen,
          // tiene que venir el motivo (silenciosError) — nunca en silencio.
          if (Array.isArray(data.silencios)) {
            pass("Transcribe: silencios del audio medidos", `${data.silencios.length} silencios · umbral ${data.silenciosUmbralDb} dB`);
          } else if (typeof data.silenciosError === "string") {
            fail("Transcribe: silencios del audio medidos", data.silenciosError);
          } else {
            fail("Transcribe: silencios del audio medidos", "no vino ni `silencios` ni `silenciosError` — un fallo silencioso");
          }
        }
      }
    }
  } catch (e) {
    fail("POST /api/video/transcribe", short(e.message ?? e, 180));
  }

  // Descarga por URL — se chequean los rechazos, que son los que tienen que dar
  // un mensaje accionable, y una descarga real chica.
  const casosUrl = [
    { nombre: "rechaza URL inválida", url: "no-es-una-url", esperado: 400 },
    { nombre: "rechaza la red local (SSRF)", url: "http://127.0.0.1:3000/", esperado: 400 },
    // Una página HTML real: es el error más probable del usuario (pegar el link
    // de una publicación de YouTube/Instagram en vez del archivo).
    { nombre: "rechaza una página HTML", url: "https://en.wikipedia.org/wiki/GIF", esperado: 415 },
  ];
  for (const { nombre, url, esperado } of casosUrl) {
    try {
      const res = await post("/api/media/fetch", { url }, 30_000);
      if (res.status !== esperado) {
        fail(`POST /api/media/fetch — ${nombre}`, `esperaba HTTP ${esperado}, dio ${res.status}`);
        continue;
      }
      const body = JSON.parse(await res.text());
      if (!body.hint) fail(`POST /api/media/fetch — ${nombre}`, "rechaza bien pero sin 'hint' — el usuario no sabe qué hacer");
      else pass(`POST /api/media/fetch — ${nombre}`);
    } catch (e) {
      fail(`POST /api/media/fetch — ${nombre}`, short(e.message ?? e));
    }
  }

  try {
    // GIF chico y estable de Wikimedia.
    const res = await post(
      "/api/media/fetch",
      { url: "https://upload.wikimedia.org/wikipedia/commons/2/2c/Rotating_earth_%28large%29.gif" },
      60_000
    );
    if (!res.ok) {
      warn("POST /api/media/fetch — descarga real", `HTTP ${res.status} — puede ser la red o que el archivo remoto cambió`);
    } else {
      const buf = await res.arrayBuffer();
      const tipo = res.headers.get("content-type");
      if (tipo !== "image/gif") fail("POST /api/media/fetch — descarga real", `content-type fue ${tipo}, esperaba image/gif`);
      else if (buf.byteLength < 1000) fail("POST /api/media/fetch — descarga real", `bajó sólo ${buf.byteLength} bytes`);
      else pass("POST /api/media/fetch — descarga real", `${(buf.byteLength / 1024).toFixed(0)} KB · ${tipo}`);
    }
  } catch (e) {
    warn("POST /api/media/fetch — descarga real", short(e.message ?? e));
  }

  // Regresión: cada opción del desplegable "cambiar a" tiene que devolver LO
  // QUE SE PIDIO. Hubo un bug donde pedir "video de stock" devolvía el archivo
  // propio del usuario, porque la red de seguridad que evita material huérfano
  // pisaba el resultado en una petición de un solo segmento.
  {
    const transcripcionCorta = { text: "sincronizacion de osciladores en el mar", duration: 6, language: "es", words: [] };
    const misArchivos = [{ id: "asset-1", kind: "video", filename: "IMG_4471.mp4", durationSec: 6 }];
    const esperados = [
      ["stock", "stock"],
      ["unsplash", "unsplash"],
    ];

    for (const [pedido, esperado] of esperados) {
      try {
        // Se mandan los archivos propios A PROPOSITO: el backend no debe usarlos
        // cuando la estrategia pedida es otra.
        const res = await post("/api/video/segment-visuals", {
          transcription: transcripcionCorta,
          extraAssets: misArchivos,
          strategies: [pedido],
          objective: "educational",
        }, 120_000);
        const body = await res.text();
        if (!res.ok) {
          warn(`Cambiar segmento a "${pedido}"`, `HTTP ${res.status} — ${short(body, 100)}`);
          continue;
        }
        const v = (JSON.parse(body).topVisuals ?? [])[0];
        if (!v) {
          fail(`Cambiar segmento a "${pedido}"`, "no devolvió ningún visual");
        } else if (v.kind === "asset") {
          fail(
            `Cambiar segmento a "${pedido}"`,
            `devolvió el archivo propio del usuario (${v.assetId}) en vez de ${esperado} — la red de material huérfano está pisando el pedido`
          );
        } else if (v.kind !== esperado) {
          warn(`Cambiar segmento a "${pedido}"`, `quedó como ${v.kind} (degradó, pero no usó material propio)`);
        } else {
          pass(`Cambiar segmento a "${pedido}"`);
        }
      } catch (e) {
        fail(`Cambiar segmento a "${pedido}"`, short(e.message ?? e, 120));
      }
    }
  }

  // Imagen IA suelta (botón ✨ de los slides)
  if (SKIP_IMAGE) {
    warn("POST /api/image/ai", "salteado por --no-image");
  } else {
    try {
      const res = await post("/api/image/ai", { prompt: "A quiet office desk with a laptop, morning light" }, 120_000);
      const body = await res.text();
      if (res.status === 429) warn("POST /api/image/ai", "Sin quota de imágenes (free tier). La ruta responde bien, es la facturación lo que falta.");
      else if (!res.ok) fail("POST /api/image/ai", `HTTP ${res.status} — ${short(body)}`);
      else if (!String(JSON.parse(body).url ?? "").startsWith("data:image/")) fail("POST /api/image/ai", "La respuesta no trae un data URL de imagen.");
      else pass("POST /api/image/ai");
    } catch (e) {
      fail("POST /api/image/ai", short(e.message ?? e));
    }
  }
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  console.log("\x1b[1m\x1b[38;5;208mTotal Edit — QA\x1b[0m");
  console.log(`\x1b[90m${new Date().toLocaleString("es-AR")} · ${BASE_URL}\x1b[0m`);

  group("Configuración");
  const env = loadEnv();
  if (!env) {
    console.log("\n\x1b[31mSin .env.local no se puede seguir.\x1b[0m");
    process.exit(1);
  }
  await checkFfmpeg();

  group("Claude (IA de texto)");
  await checkClaude(env.ANTHROPIC_API_KEY, env.GEMINI_API_KEY, env.CLAUDE_MODEL || undefined);

  group("Google Gemini");
  await checkGemini(env.GEMINI_API_KEY, !!env.ANTHROPIC_API_KEY);

  group("Unsplash");
  await checkUnsplash(env.UNSPLASH_ACCESS_KEY);

  group("Pexels (videos de stock)");
  await checkPexels(env.PEXELS_API_KEY);

  group("Pixabay (respaldo de videos de stock)");
  await checkPixabay(env.PIXABAY_API_KEY);

  group("Groq / Whisper");
  await checkGroq(env.GROQ_API_KEY);

  group("Lógica interna");
  await checkTrimLogic();

  if (WITH_BUNDLE) {
    group("Remotion (export)");
    await checkRemotionBundle();
  }

  group("Endpoints");
  if (SKIP_SERVER) {
    warn("Dev server", "salteado por --no-server");
  } else {
    const { estado, code } = await serverStatus();
    if (estado === "ok") {
      // Las keys las lee el proceso de Next, no este script: si el dev server se
      // levantó antes de que pegaras las keys, acá vas a ver 500 aunque los
      // checks de arriba estén en verde. Reiniciá `npm run dev`.
      await checkEndpoints();
    } else if (estado === "off") {
      warn("Dev server", `Nada escuchando en ${BASE_URL}. Levantalo con "npm run dev" y corré el QA de nuevo.`);
    } else {
      fail(
        "Dev server",
        `Está corriendo pero la home devuelve HTTP ${code}. Casi siempre es el caché de Next corrupto ` +
          `por haber cortado el server de golpe mientras escribía: paralo, borrá la carpeta .next y ` +
          `volvé a levantarlo. Es seguro borrarla, se regenera sola.`
      );
    }
  }

  // ─── Resumen ───────────────────────────────────────────────────────────────
  const passed = results.filter((r) => r.status === "pass").length;
  const warned = results.filter((r) => r.status === "warn").length;
  const failed = results.filter((r) => r.status === "fail");

  console.log(`\n\x1b[1m${"─".repeat(60)}\x1b[0m`);
  console.log(`\x1b[32m${passed} ok\x1b[0m · \x1b[33m${warned} avisos\x1b[0m · \x1b[31m${failed.length} fallas\x1b[0m`);

  if (failed.length > 0) {
    console.log("\n\x1b[31m\x1b[1mFallas:\x1b[0m");
    for (const f of failed) console.log(`  \x1b[31m✗\x1b[0m [${f.group}] ${f.name}${f.detail ? `\n      ${f.detail}` : ""}`);
    process.exit(1);
  }

  console.log("\n\x1b[32mTodo en verde.\x1b[0m");
}

main().catch((e) => {
  console.error("\n\x1b[31mEl QA se cayó:\x1b[0m", e);
  process.exit(1);
});
