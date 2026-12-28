import { GoogleGenerativeAI, type Part } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

// Fallback chain: intenta de izquierda a derecha si el modelo falla.
//
// Google da de baja modelos para keys nuevas sin sacarlos de /v1beta/models:
// siguen apareciendo en la lista pero responden 404 "no longer available to new
// users". Toda la familia gemini-2.x cayó así. Por eso la cadena arranca en
// gemini-3.x e incluye el alias `-latest`, que Google reapunta solo.
// Sept 2026: Google pasó a recomendar 3.8-flash y 3.5-flash-lite. Se verificó
// invocándolos (no sólo listándolos) antes de ponerlos acá; 3.6 queda de
// respaldo porque ya estaba probado en producción local.
const MODEL_CHAIN = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-flash-latest",
  "gemini-3.5-flash-lite",
];

// Chain de modelos de imagen. Ojo: la generación de imágenes NO entra en el free
// tier — sin facturación habilitada en el proyecto de Google Cloud, todos
// devuelven 429 quota exceeded.
const IMAGE_MODEL_CHAIN = [
  "gemini-3.1-flash-image",
  "gemini-2.5-flash-image",
];

/** Un modelo caído (deprecado, saturado, sin quota o que no contestó) → probamos el siguiente. */
function isRetryable(msg: string): boolean {
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("overloaded") ||
    msg.includes("high demand") ||
    msg.includes("quota") ||
    // Modelo dado de baja para keys nuevas: 404 + este texto.
    msg.includes("no longer available") ||
    msg.includes("is not found") ||
    // AbortSignal.timeout() → TimeoutError / "aborted". Un modelo que no
    // contesta en el plazo cuenta igual que uno caído: probamos el siguiente
    // en vez de dejar la request entera colgada.
    msg.includes("TimeoutError") ||
    msg.includes("aborted") ||
    msg.includes("ETIMEDOUT")
  );
}

// ─── Modelos en penitencia ──────────────────────────────────────────────────
// Cuando Google está saturado, un modelo puede colgarse hasta el timeout (45s)
// en CADA llamada. Pasó de verdad (nov 2026): 3.8-flash y flash-latest
// colgados, 3.6-flash con 503 "high demand", sólo 3.5-flash-lite respondía —
// y cada request perdía ~90s recorriendo la cadena antes de llegar al que
// andaba. Un modelo que falla queda unos minutos al FINAL de la cadena: se
// sigue probando, pero después de los que vienen respondiendo bien.
const PENITENCIA_MS = 3 * 60 * 1000;
const enPenitenciaHasta = new Map<string, number>();

function ordenarPorSalud(chain: string[]): string[] {
  const ahora = Date.now();
  const sanos = chain.filter((m) => (enPenitenciaHasta.get(m) ?? 0) <= ahora);
  const castigados = chain.filter((m) => (enPenitenciaHasta.get(m) ?? 0) > ahora);
  return [...sanos, ...castigados];
}

async function callWithFallback<T>(
  fn: (modelName: string) => Promise<T>,
  chain: string[] = MODEL_CHAIN,
  // Cuántas veces recorrer la chain completa. La generación de imágenes tarda
  // 8-25s y Google devuelve 503 "Deadline expired" cada tanto: es lentitud
  // transitoria del lado de ellos, así que vale volver a intentar con el mismo
  // modelo en vez de rendirse tras una sola pasada.
  pasadas = 1,
): Promise<T> {
  let lastError: unknown;
  for (let pasada = 0; pasada < pasadas; pasada++) {
    for (const modelName of ordenarPorSalud(chain)) {
      try {
        const r = await fn(modelName);
        enPenitenciaHasta.delete(modelName);
        return r;
      } catch (e) {
        if (!isRetryable(String(e))) throw e; // error no recuperable → no reintenta
        lastError = e;
        enPenitenciaHasta.set(modelName, Date.now() + PENITENCIA_MS);
        console.warn(`[callWithFallback] ${modelName} falló (${String(e).slice(0, 90)}) → al final de la cadena por ${PENITENCIA_MS / 60000} min`);
        // Espera breve antes de probar el siguiente modelo
        await new Promise((r) => setTimeout(r, 800));
      }
    }
    // Entre pasadas esperamos un poco más: si toda la chain falló, el problema
    // no se va a resolver en 800ms.
    if (pasada < pasadas - 1) await new Promise((r) => setTimeout(r, 2500));
  }
  throw lastError;
}

// ─── Carrera ─────────────────────────────────────────────────────────────────
// Con Google saturado, esperar 45 s a cada modelo dejaba el video "analizando"
// varios minutos (medido el 28/12/2026). Si uno no contesta en unos segundos se
// larga el siguiente EN PARALELO y gana el primero que responda bien.
export async function carrera<T>(chain: string[], esperaMs: number, fn: (modelo: string) => Promise<T>): Promise<T> {
  const orden = ordenarPorSalud(chain);
  return new Promise<T>((resolve, reject) => {
    let i = 0, vivos = 0, listo = false, reloj: ReturnType<typeof setTimeout> | undefined;
    const largar = () => {
      clearTimeout(reloj);
      if (listo || i >= orden.length) return;
      const modelo = orden[i++];
      vivos++;
      fn(modelo).then(
        (r) => {
          if (listo) return;
          listo = true;
          clearTimeout(reloj);
          enPenitenciaHasta.delete(modelo);
          // Los que siguen sin contestar van al final la próxima vez.
          for (const m of orden.slice(0, i)) if (m !== modelo) enPenitenciaHasta.set(m, Date.now() + PENITENCIA_MS);
          resolve(r);
        },
        (e) => {
          vivos--;
          if (listo) return;
          if (!isRetryable(String(e))) { listo = true; clearTimeout(reloj); reject(e); return; }
          enPenitenciaHasta.set(modelo, Date.now() + PENITENCIA_MS);
          console.warn(`[carrera] ${modelo} falló (${String(e).slice(0, 90)})`);
          if (i < orden.length) largar();
          else if (vivos === 0) { listo = true; reject(e); }
        },
      );
      if (i < orden.length) reloj = setTimeout(largar, esperaMs);
    };
    largar();
  });
}

// Sin esto, una llamada colgada del lado de Google bloquea la request para
// siempre: el SDK de Node no tiene timeout por defecto. 45s alcanza para el
// prompt más largo (el orquestador de video, que describe todos los segmentos
// de una) y sigue siendo mucho más corto que dejarlo sin techo.
const TEXT_TIMEOUT_MS = 45_000;

// El bot responde a alguien que está esperando: arranca por el modelo liviano. Medido el 28/12/2026 con la cadena normal: 10 a 38 s.
const CADENA_RAPIDA = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-flash-latest"];

export async function generateJSON<T>(prompt: string, opts: { rapido?: boolean } = {}): Promise<T> {
  return carrera(opts.rapido ? CADENA_RAPIDA : MODEL_CHAIN, opts.rapido ? 5_000 : 6_000, async (modelName) => {
    const m = genAI.getGenerativeModel({ model: modelName }, { timeout: TEXT_TIMEOUT_MS });
    const result = await m.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json" },
    });
    return JSON.parse(result.response.text()) as T;
  });
}

export async function generateText(prompt: string): Promise<string> {
  return callWithFallback(async (modelName) => {
    const m = genAI.getGenerativeModel({ model: modelName }, { timeout: TEXT_TIMEOUT_MS });
    const result = await m.generateContent(prompt);
    return result.response.text();
  });
}

/**
 * Genera una imagen y la devuelve como data URL (`data:image/png;base64,...`).
 * Devuelve null si ningún modelo de la chain pudo generarla.
 *
 * El modelo no acepta seed, así que la variación tiene que venir por texto: sin
 * el sufijo de estilo, el mismo prompt devuelve prácticamente siempre la misma
 * imagen. `variantSeed` rota el estilo de forma determinística.
 */
const STYLE_VARIANTS = [
  "cinematic wide shot, shallow depth of field, warm natural light",
  "editorial photography, top-down flat lay, soft diffused light",
  "documentary street photography, golden hour, 35mm look",
  "clean studio shot, minimal background, high key lighting",
  "moody close-up, dramatic side light, dark background",
  "aerial perspective, wide landscape, cool tones",
];

export async function generateImage(
  prompt: string,
  variantSeed = Math.floor(Math.random() * STYLE_VARIANTS.length),
): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY no configurado");

  const style = STYLE_VARIANTS[Math.abs(variantSeed) % STYLE_VARIANTS.length];
  const finalPrompt = `${prompt}. ${style}. Professional photography, realistic, high detail. Variation ${variantSeed + 1} — make this visually different from other images in the series. No text, no letters, no logos, no watermark.`;

  return callWithFallback(async (modelName) => {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: finalPrompt }] }],
          generationConfig: { responseModalities: ["IMAGE", "TEXT"], temperature: 1.0 },
        }),
        // Sin esto, un intento colgado se comía el timeout completo del request
        // padre en vez de dejar que callWithFallback probara el siguiente
        // modelo. Con 2 modelos × 2 pasadas, un solo intento sin techo podía
        // convertir "generar una imagen" en varios minutos.
        signal: AbortSignal.timeout(20_000),
      }
    );

    if (!res.ok) {
      // Lo tiramos como Error para que callWithFallback decida si reintenta con
      // el siguiente modelo (429/404) o corta (400 de prompt inválido).
      throw new Error(`${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    const parts: { inlineData?: { mimeType: string; data: string } }[] =
      data.candidates?.[0]?.content?.parts ?? [];
    const part = parts.find((p) => p.inlineData?.data);
    if (!part?.inlineData) return null;
    return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
    // 2 pasadas: el 503 "Deadline expired" de Google es transitorio y volver a
    // pedirle al mismo modelo suele funcionar.
  }, IMAGE_MODEL_CHAIN, 2);
}

// Multimodal: texto + imágenes (base64)
export async function generateWithImages<T>(
  prompt: string,
  images: { base64: string; mimeType: string }[],
): Promise<T> {
  return callWithFallback(async (modelName) => {
    const m = genAI.getGenerativeModel({ model: modelName });
    const parts: Part[] = [
      ...images.map((img): Part => ({ inlineData: { mimeType: img.mimeType as "image/jpeg" | "image/png" | "image/webp", data: img.base64 } })),
      { text: prompt },
    ];
    const result = await m.generateContent({
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json" },
    });
    return JSON.parse(result.response.text()) as T;
  });
}
