// ─── IA de texto: Claude primero, Gemini de respaldo ────────────────────────
//
// Todas las rutas que piden texto o JSON a una IA pasan por acá, no por
// gemini.ts directo. Con ANTHROPIC_API_KEY en .env.local manda Claude; si no
// está (o Claude falla por cuota, saturación o red), cae a la cadena de Gemini
// de siempre. Así sacar Gemini es borrar GEMINI_API_KEY, sin tocar código.
//
// La generación de IMÁGENES sigue en gemini.ts: Claude no genera imágenes.

import Anthropic from "@anthropic-ai/sdk";
import * as gemini from "./gemini";

// Modelo por defecto: Opus 5.5. Se puede cambiar sin tocar código con
// CLAUDE_MODEL en .env.local (ej. claude-sonnet-5-5 sale la mitad).
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL?.trim() || "claude-opus-5-5";

// Sin esto el SDK espera hasta 10 min: una llamada colgada trababa el video.
const TIMEOUT_MS = 90_000;

let cliente: Anthropic | null = null;
function claude(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  cliente ??= new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  return cliente;
}

export function proveedorTexto(): "claude" | "gemini" | "ninguno" {
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "ninguno";
}

// Rutas viejas piden "devolvé JSON" en el prompt, sin schema. Claude cumple,
// pero a veces lo envuelve en ```json … ```: se saca antes de parsear.
export function extraerJSON<T>(texto: string): T {
  const limpio = texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(limpio) as T;
  } catch {
    const ini = limpio.search(/[[{]/);
    const fin = Math.max(limpio.lastIndexOf("}"), limpio.lastIndexOf("]"));
    if (ini >= 0 && fin > ini) return JSON.parse(limpio.slice(ini, fin + 1)) as T;
    throw new Error(`[extraerJSON] la respuesta no es JSON: ${limpio.slice(0, 120)}`);
  }
}

const SISTEMA_JSON =
  "Respondé SOLO con JSON válido, sin texto antes ni después y sin bloques de código. " +
  "Seguí exactamente la estructura que pide el usuario.";

function textoDe(msg: Anthropic.Message): string {
  if (msg.stop_reason === "refusal") {
    throw new Error(`[claude] el modelo rechazó el pedido (${msg.stop_details?.category ?? "sin categoría"})`);
  }
  return msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
}

/** Cae a Gemini cuando Claude no está o falla. Registra por qué, nunca en silencio. */
async function conRespaldo<T>(funcion: string, conClaude: (c: Anthropic) => Promise<T>, conGemini: () => Promise<T>): Promise<T> {
  const c = claude();
  if (!c) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error(`[${funcion}] no hay IA configurada: falta ANTHROPIC_API_KEY (o GEMINI_API_KEY) en .env.local`);
    }
    return conGemini();
  }
  try {
    return await conClaude(c);
  } catch (e) {
    if (!process.env.GEMINI_API_KEY) throw new Error(`[${funcion}] Claude falló: ${e instanceof Error ? e.message : String(e)}`);
    console.warn(`[${funcion}] Claude falló (${String(e).slice(0, 120)}) → respaldo Gemini`);
    return conGemini();
  }
}

// effort: "low" alcanza para extraer o resumir; el orquestador del video usa
// "medium" porque ahí la IA decide de verdad qué va en cada momento.
export async function generateJSON<T>(prompt: string, opts: { effort?: "low" | "medium" | "high"; rapido?: boolean } = {}): Promise<T> {
  return conRespaldo(
    "generateJSON",
    async (c) => {
      const msg = await c.messages
        .stream({
          model: CLAUDE_MODEL,
          max_tokens: 32000,
          output_config: { effort: opts.effort ?? "low" },
          system: SISTEMA_JSON,
          messages: [{ role: "user", content: prompt }],
        })
        .finalMessage();
      return extraerJSON<T>(textoDe(msg));
    },
    () => gemini.generateJSON<T>(prompt, { rapido: opts.rapido }),
  );
}

export async function generateText(prompt: string): Promise<string> {
  return conRespaldo(
    "generateText",
    async (c) => {
      const msg = await c.messages
        .stream({
          model: CLAUDE_MODEL,
          max_tokens: 16000,
          output_config: { effort: "low" },
          messages: [{ role: "user", content: prompt }],
        })
        .finalMessage();
      return textoDe(msg);
    },
    () => gemini.generateText(prompt),
  );
}

export async function generateWithImages<T>(prompt: string, images: { base64: string; mimeType: string }[]): Promise<T> {
  return conRespaldo(
    "generateWithImages",
    async (c) => {
      const msg = await c.messages
        .stream({
          model: CLAUDE_MODEL,
          max_tokens: 16000,
          output_config: { effort: "low" },
          system: SISTEMA_JSON,
          messages: [
            {
              role: "user",
              content: [
                ...images.map((img): Anthropic.ImageBlockParam => ({
                  type: "image",
                  source: { type: "base64", media_type: img.mimeType as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: img.base64 },
                })),
                { type: "text", text: prompt },
              ],
            },
          ],
        })
        .finalMessage();
      return extraerJSON<T>(textoDe(msg));
    },
    () => gemini.generateWithImages<T>(prompt, images),
  );
}

/** Para buscar en la web (media-oficial.ts). Null si no hay key de Claude. */
export function clienteClaude(): Anthropic | null {
  return claude();
}
