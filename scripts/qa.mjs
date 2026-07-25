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
  text: ["gemini-3.6-flash", "gemini-flash-latest", "gemini-3.1-flash-lite"],
  image: ["gemini-3.1-flash-image", "gemini-2.5-flash-image"],
};

async function checkGemini(key) {
  if (!key) {
    fail("GEMINI_API_KEY presente", "Falta en .env.local — sin esto no anda ni el texto ni las imágenes.");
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

async function checkFfmpeg() {
  try {
    const mod = await import("@ffmpeg-installer/ffmpeg");
    const bin = mod.default?.path ?? mod.path;
    if (bin && existsSync(bin)) pass("ffmpeg disponible", path.basename(bin));
    else fail("ffmpeg disponible", "El paquete resolvió una ruta que no existe. Reinstalá @ffmpeg-installer/ffmpeg.");
  } catch (e) {
    fail("ffmpeg disponible", short(e.message ?? e));
  }
}

// ─── 6. Endpoints del dev server ─────────────────────────────────────────────

async function serverUp() {
  try {
    const res = await fetchWithTimeout(BASE_URL, { method: "HEAD" }, 4000);
    return res.ok;
  } catch {
    return false;
  }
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
    const strategies = SKIP_IMAGE ? ["unsplash", "kinetic"] : ["unsplash", "imagen", "kinetic"];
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
        const withImage = visuals.filter((v) => v.imageUrl).length;
        pass("POST /api/video/segment-visuals", `${visuals.length} segmentos · kinds: ${[...new Set(kinds)].join(", ")}`);

        // Regresión concreta: si TODOS los visuales son kinetic, estamos otra
        // vez en el bug original (mismo cartel durante todo el video).
        if (kinds.every((k) => k === "kinetic")) {
          fail("Visuales variados (no todo kinetic)", "Los 100% de los segmentos cayeron a texto animado — es el síntoma del bug de 'siempre lo mismo'.");
        } else {
          pass("Visuales variados (no todo kinetic)", `${withImage} de ${visuals.length} con imagen`);
        }

        // Y si hay imágenes, que no sean todas la misma URL.
        const urls = visuals.filter((v) => v.imageUrl).map((v) => v.imageUrl);
        if (urls.length >= 2) {
          const unique = new Set(urls).size;
          if (unique === 1) fail("Imágenes distintas entre segmentos", "Todos los segmentos comparten la misma imagen.");
          else pass("Imágenes distintas entre segmentos", `${unique} imágenes únicas de ${urls.length}`);
        }
      }
    }
  } catch (e) {
    fail("POST /api/video/segment-visuals", short(e.message ?? e));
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

  group("Google Gemini");
  await checkGemini(env.GEMINI_API_KEY);

  group("Unsplash");
  await checkUnsplash(env.UNSPLASH_ACCESS_KEY);

  group("Groq / Whisper");
  await checkGroq(env.GROQ_API_KEY);

  if (SKIP_SERVER) {
    group("Endpoints");
    warn("Dev server", "salteado por --no-server");
  } else if (await serverUp()) {
    group("Endpoints");
    // Las keys las lee el proceso de Next, no este script: si el dev server se
    // levantó antes de que pegaras las keys, acá vas a ver 500 aunque los
    // checks de arriba estén en verde. Reiniciá `npm run dev`.
    await checkEndpoints();
  } else {
    group("Endpoints");
    warn("Dev server", `No responde en ${BASE_URL}. Levantalo con "npm run dev" y corré el QA de nuevo.`);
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
