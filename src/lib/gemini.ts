import { GoogleGenerativeAI, type Part } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

// Fallback chain: intenta de izquierda a derecha si el modelo falla.
//
// Google da de baja modelos para keys nuevas sin sacarlos de /v1beta/models:
// siguen apareciendo en la lista pero responden 404 "no longer available to new
// users". Toda la familia gemini-2.x cayó así. Por eso la cadena arranca en
// gemini-3.x e incluye el alias `-latest`, que Google reapunta solo.
const MODEL_CHAIN = [
  "gemini-3.6-flash",
  "gemini-flash-latest",
  "gemini-3.1-flash-lite",
];

// Chain de modelos de imagen. Ojo: la generación de imágenes NO entra en el free
// tier — sin facturación habilitada en el proyecto de Google Cloud, todos
// devuelven 429 quota exceeded.
const IMAGE_MODEL_CHAIN = [
  "gemini-3.1-flash-image",
  "gemini-2.5-flash-image",
];

/** Un modelo caído (deprecado, saturado o sin quota) → probamos el siguiente. */
function isRetryable(msg: string): boolean {
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("overloaded") ||
    msg.includes("high demand") ||
    msg.includes("quota") ||
    // Modelo dado de baja para keys nuevas: 404 + este texto.
    msg.includes("no longer available") ||
    msg.includes("is not found")
  );
}

async function callWithFallback<T>(
  fn: (modelName: string) => Promise<T>,
  chain: string[] = MODEL_CHAIN,
): Promise<T> {
  let lastError: unknown;
  for (const modelName of chain) {
    try {
      return await fn(modelName);
    } catch (e) {
      if (!isRetryable(String(e))) throw e; // error no recuperable → no reintenta
      lastError = e;
      // Espera breve antes de probar el siguiente modelo
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  throw lastError;
}

export async function generateJSON<T>(prompt: string): Promise<T> {
  return callWithFallback(async (modelName) => {
    const m = genAI.getGenerativeModel({ model: modelName });
    const result = await m.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json" },
    });
    return JSON.parse(result.response.text()) as T;
  });
}

export async function generateText(prompt: string): Promise<string> {
  return callWithFallback(async (modelName) => {
    const m = genAI.getGenerativeModel({ model: modelName });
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
  }, IMAGE_MODEL_CHAIN);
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
