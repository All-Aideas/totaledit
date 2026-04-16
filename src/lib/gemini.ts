import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

// Fallback chain: intenta de izquierda a derecha si hay 503
const MODEL_CHAIN = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

async function callWithFallback<T>(
  fn: (modelName: string) => Promise<T>
): Promise<T> {
  let lastError: unknown;
  for (const modelName of MODEL_CHAIN) {
    try {
      return await fn(modelName);
    } catch (e) {
      const msg = String(e);
      const isRetryable = msg.includes("503") || msg.includes("429") || msg.includes("overloaded") || msg.includes("high demand") || msg.includes("quota");
      if (!isRetryable) throw e; // error no recuperable → no reintenta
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
