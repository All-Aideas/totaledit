// ─── Material OFICIAL de un tema concreto ───────────────────────────────────
//
// Si en el video decís "salió el modelo Astra de Google", lo que hay que
// mostrar es lo que publicó Google, no una foto de stock ni una imagen
// inventada. Esto hace dos pasos:
//
//   1. Claude con búsqueda web encuentra la PÁGINA OFICIAL del tema (sitio,
//      blog o sala de prensa de quien lo hizo). Sólo devuelve URLs: es barato.
//   2. Esta máquina baja ese HTML y saca el material que la propia página
//      declara para compartir (og:video, <video>, GIF, og:image).
//
// El paso 2 no usa IA a propósito: las etiquetas og:* son lo que la empresa
// eligió mostrar cuando alguien comparte la página, así que es material
// oficial, y no gastamos tokens leyendo la página entera.

import Anthropic from "@anthropic-ai/sdk";
import { CLAUDE_MODEL, clienteClaude, extraerJSON } from "./ia";
import { candidatosEnHtml, urlPublica } from "./red";

export type MediaOficial = {
  url: string;
  tipo: "video" | "gif" | "imagen";
  pagina: string;
  credito: string;
};
type Intento<T> = { ok: true; valor: T } | { ok: false; motivo: string };

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_VIDEO_BYTES = 60 * 1024 * 1024; // Remotion lo baja en el render
const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; r: Intento<MediaOficial> }>();

// ─── Paso 1: la página oficial ──────────────────────────────────────────────

async function buscarPaginasOficiales(tema: string, contexto: string): Promise<Intento<string[]>> {
  const c = clienteClaude();
  if (!c) return { ok: false, motivo: "falta ANTHROPIC_API_KEY en .env.local (la búsqueda oficial usa Claude)" };

  const pedido = `Tema: "${tema}"
Contexto (lo que dice el video): "${contexto.slice(0, 400)}"

Buscá en la web la página OFICIAL de ese tema: el sitio, blog, sala de prensa o
página de producto de la empresa, organización o persona que lo hizo (no notas de
prensa de terceros, no Wikipedia, no redes sociales, no YouTube). Si es un
lanzamiento, preferí la página del anuncio.

Devolvé sólo este JSON:
{"paginas": ["url más oficial primero", "...hasta 3"], "encontrado": true|false}
Si no hay página oficial clara, {"paginas": [], "encontrado": false}.`;

  try {
    let messages: Anthropic.MessageParam[] = [{ role: "user", content: pedido }];
    let msg: Anthropic.Message | null = null;
    // pause_turn: la búsqueda en el servidor puede pausar el turno; se reenvía.
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      msg = await c.messages.create({
        model: CLAUDE_MODEL,
        max_tokens: 4000,
        output_config: { effort: "low" },
        system: "Respondé SOLO con el JSON pedido, sin texto alrededor.",
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }],
        messages,
      });
      if (msg.stop_reason !== "pause_turn") break;
      messages = [...messages, { role: "assistant", content: msg.content }];
    }
    if (!msg) return { ok: false, motivo: "[buscarPaginasOficiales] sin respuesta" };
    if (msg.stop_reason === "refusal") return { ok: false, motivo: "Claude no quiso buscar ese tema" };

    const texto = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    const r = extraerJSON<{ paginas?: string[]; encontrado?: boolean }>(texto);
    const paginas = (r.paginas ?? []).map((p) => urlPublica(p)?.toString()).filter((p): p is string => !!p);
    if (!r.encontrado || paginas.length === 0) return { ok: false, motivo: `no encontré una página oficial de "${tema}"` };
    return { ok: true, valor: paginas.slice(0, 3) };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, motivo: "Claude 429 — límite de uso, probá en un rato" };
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, motivo: "Claude rechazó la API key — revisá ANTHROPIC_API_KEY" };
    if (e instanceof Anthropic.APIError) return { ok: false, motivo: `Claude ${e.status}: ${e.message.slice(0, 80)}` };
    return { ok: false, motivo: `[buscarPaginasOficiales] ${String(e).slice(0, 100)}` };
  }
}

// ─── Paso 2: el material que declara la página ──────────────────────────────

async function bajarHtml(pagina: string): Promise<string | null> {
  const res = await fetch(pagina, {
    headers: { "User-Agent": "Mozilla/5.0 (Total Edit; +material oficial)", Accept: "text/html" },
    signal: AbortSignal.timeout(12_000),
  });
  // Un redirect puede terminar en otro host: se vuelve a validar el final.
  if (!res.ok || !urlPublica(res.url)) return null;
  if (!(res.headers.get("content-type") ?? "").includes("html")) return null;
  const buf = await res.arrayBuffer();
  return new TextDecoder().decode(buf.slice(0, MAX_HTML_BYTES));
}

/** Confirma que la URL sirve lo que dice ser y que no es gigante. */
async function verificar(c: { url: string; tipo: MediaOficial["tipo"] }): Promise<boolean> {
  try {
    const res = await fetch(c.url, { method: "HEAD", signal: AbortSignal.timeout(8_000) });
    if (!res.ok || !urlPublica(res.url)) return false;
    const tipo = res.headers.get("content-type") ?? "";
    const peso = Number(res.headers.get("content-length") ?? 0);
    if (c.tipo === "video") return tipo.startsWith("video/") && (!peso || peso <= MAX_VIDEO_BYTES);
    return tipo.startsWith("image/");
  } catch {
    return false;
  }
}

export async function buscarMediaOficial(tema: string, contexto: string): Promise<Intento<MediaOficial>> {
  const clave = tema.trim().toLowerCase();
  const enCache = cache.get(clave);
  if (enCache && Date.now() - enCache.at < CACHE_MS) return enCache.r;

  const r = await (async (): Promise<Intento<MediaOficial>> => {
    const paginas = await buscarPaginasOficiales(tema, contexto);
    if (!paginas.ok) return paginas;
    for (const pagina of paginas.valor) {
      let html: string | null = null;
      try {
        html = await bajarHtml(pagina);
      } catch {
        continue;
      }
      if (!html) continue;
      // Los primeros 6: una página como la de Sora trae ~50 videos y verificar
      // cada uno con un HEAD demoraría el segmento sin cambiar la elección.
      for (const cand of candidatosEnHtml(html, pagina).slice(0, 6)) {
        if (await verificar(cand)) {
          return { ok: true, valor: { ...cand, pagina, credito: `Fuente: ${new URL(pagina).hostname.replace(/^www\./, "")}` } };
        }
      }
    }
    return { ok: false, motivo: `la página oficial de "${tema}" no publica video, GIF ni imagen descargable` };
  })();

  cache.set(clave, { at: Date.now(), r });
  return r;
}
