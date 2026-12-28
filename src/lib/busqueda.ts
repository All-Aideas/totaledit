// ─── Búsqueda de videos, fotos y GIF en internet ─────────────────────────────
//
// Un solo lugar para todos los bancos. Lo usan la generación automática
// (segment-visuals), el buscador de cada segmento y el bot (/api/video/buscar).
//   · video → Pexels, Pixabay, Wikimedia Commons
//   · foto  → Unsplash, Wikimedia Commons
//   · gif   → Wikimedia Commons (animados)
//   · wiki  → lo que haya en Commons: es donde está lo técnico y lo específico
//
// Todos gratis. Wikimedia no pide clave. Cada fuente que falla dice por qué.
// El orden que devuelve cada API ES su relevancia: se filtra, nunca se reordena.

export type FuenteBusqueda = "video" | "foto" | "gif" | "wiki";
export const FUENTES: FuenteBusqueda[] = ["video", "foto", "gif", "wiki"];

export interface Hallazgo {
  kind: "stock" | "unsplash" | "wiki";
  videoUrl?: string;
  imageUrl?: string;
  miniatura: string;
  credit: string;
  clipDurationSec?: number;
  query: string;
  titulo?: string;
}

export type Intento<T> = { ok: true; valor: T } | { ok: false; motivo: string };
type Lista = Intento<Hallazgo[]>;

const TIMEOUT_MS = 15_000;
const no = (motivo: string) => ({ ok: false as const, motivo });
const deRed = (quien: string, e: unknown) => {
  const d = String(e);
  return no(d.includes("Timeout") || d.includes("aborted") ? `${quien} tardó demasiado (>15s), se saltó` : `${quien} error de red: ${d.slice(0, 80)}`);
};

/** ¿La búsqueda está en castellano? Pexels y Pixabay entienden los dos si se les avisa. */
export const pareceCastellano = (q: string) =>
  /[áéíóúñ]/i.test(q) || /\b(de|del|la|el|los|las|con|una?|en|para|gente|personas?|ciudad|planta|dinero|trabajo|computadora|fabrica|mujer|hombre|noche|cielo|agua|fuego|luciernagas?)\b/i.test(q) || /(cion|dad|mente|ando|iendo)\b/i.test(q);

// ─── Pexels ──────────────────────────────────────────────────────────────────

export async function buscarPexels(query: string): Promise<Lista> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return no("falta PEXELS_API_KEY en .env.local (es gratis, sin tarjeta)");
  try {
    const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=12${pareceCastellano(query) ? "&locale=es-ES" : ""}`;
    const res = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 401) return no("Pexels 401 — API key inválida");
    if (res.status === 429) return no("Pexels 429 — se acabó la quota (200/hora)");
    if (!res.ok) return no(`Pexels HTTP ${res.status}`);
    const data = await res.json();
    const videos: { duration: number; image?: string; user?: { name?: string }; video_files?: { link: string; width: number; file_type: string }[] }[] = data.videos ?? [];
    const valor = videos.flatMap((v): Hallazgo[] => {
      // La variante más liviana que siga teniendo 720 px de ancho: alcanza para
      // media pantalla y baja mucho la descarga durante el render.
      const mp4 = (v.video_files ?? []).filter((f) => f.file_type === "video/mp4").sort((a, b) => a.width - b.width);
      const f = mp4.find((x) => x.width >= 720) ?? mp4[mp4.length - 1];
      return f ? [{ kind: "stock", videoUrl: f.link, miniatura: v.image ?? "", credit: `${v.user?.name ?? "Pexels"} on Pexels`, clipDurationSec: v.duration, query }] : [];
    });
    return valor.length > 0 ? { ok: true, valor } : no(`Pexels no tiene clips para "${query}"`);
  } catch (e) { return deRed("Pexels", e); }
}

// ─── Pixabay ─────────────────────────────────────────────────────────────────
// Sus términos piden guardar cada búsqueda 24 h: de ahí la caché.

type PixabayHit = { duration: number; user?: string; videos?: Record<string, { url: string; width: number; height: number; thumbnail?: string }> };
const PIXABAY_CACHE_MS = 24 * 60 * 60 * 1000;
const pixabayCache = new Map<string, { at: number; hits: PixabayHit[] }>();

export async function buscarPixabay(query: string): Promise<Lista> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return no("falta PIXABAY_API_KEY en .env.local (es gratis, sin tarjeta)");
  try {
    const q = query.slice(0, 100);
    let guardado = pixabayCache.get(q);
    if (!guardado || Date.now() - guardado.at > PIXABAY_CACHE_MS) {
      const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&safesearch=true&per_page=12${pareceCastellano(q) ? "&lang=es" : ""}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 400 || res.status === 401) return no("Pixabay rechazó la key — revisá PIXABAY_API_KEY");
      if (res.status === 429) return no("Pixabay 429 — demasiados pedidos (100 por minuto)");
      if (!res.ok) return no(`Pixabay HTTP ${res.status}`);
      guardado = { at: Date.now(), hits: (await res.json()).hits ?? [] };
      pixabayCache.set(q, guardado);
    }
    const valor = guardado.hits.flatMap((v): Hallazgo[] => {
      const vs = Object.values(v.videos ?? {}).filter((f) => f?.url).sort((a, b) => a.width * a.height - b.width * b.height);
      const f = vs.find((x) => Math.min(x.width, x.height) >= 720) ?? vs[vs.length - 1];
      return f ? [{ kind: "stock", videoUrl: f.url, miniatura: f.thumbnail ?? "", credit: `${v.user ?? "Pixabay"} on Pixabay`, clipDurationSec: v.duration, query }] : [];
    });
    return valor.length > 0 ? { ok: true, valor } : no(`Pixabay no tiene clips para "${q}"`);
  } catch (e) { return deRed("Pixabay", e); }
}

// ─── Unsplash ────────────────────────────────────────────────────────────────

export async function buscarUnsplash(query: string): Promise<Lista> {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  if (!key) return no("falta UNSPLASH_ACCESS_KEY en .env.local");
  try {
    const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=12&content_filter=high`;
    const res = await fetch(url, { headers: { Authorization: `Client-ID ${key}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 401) return no("Unsplash 401 — ¿pegaste la Secret key en vez de la Access key?");
    if (res.status === 403) return no("Unsplash 403 — se acabó la quota (50/hora en modo Demo)");
    if (!res.ok) return no(`Unsplash HTTP ${res.status}`);
    const data = await res.json();
    const fotos: { urls?: { regular?: string; small?: string }; user?: { name?: string }; alt_description?: string }[] = data.results ?? [];
    const valor = fotos.flatMap((f): Hallazgo[] => f.urls?.regular
      ? [{ kind: "unsplash", imageUrl: f.urls.regular, miniatura: f.urls.small ?? f.urls.regular, credit: `${f.user?.name ?? "Unsplash"} on Unsplash`, query, titulo: f.alt_description ?? undefined }] : []);
    return valor.length > 0 ? { ok: true, valor } : no(`Unsplash no encontró fotos para "${query}"`);
  } catch (e) { return deRed("Unsplash", e); }
}

// ─── Wikimedia Commons ───────────────────────────────────────────────────────

interface PaginaCommons {
  title: string;
  index?: number;
  imageinfo?: { url: string; thumburl?: string; width: number; height: number; size: number; mime: string; duration?: number; extmetadata?: Record<string, { value?: unknown }> }[];
  videoinfo?: { derivatives?: { src: string; type: string; width: number; height: number }[] }[];
}

const sinHtml = (v: unknown) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
const llano = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Commons agrega ?utm_source=… : se saca para que la URL termine en su extensión. */
const sinRastreo = (u: string) => u.replace(/\?utm_[^#]*$/, "");
const GIF_MAX_BYTES = 12_000_000;

/**
 * Convierte la respuesta de Commons en hallazgos usables. Pura, para poder
 * probarla sin red. Descarta: licencias que no dejan reusar, archivos chicos,
 * GIF enormes (traban el preview) y lo que no nombra lo que se buscó.
 */
export function leerCommons(json: unknown, query: string, quiero: FuenteBusqueda): Hallazgo[] {
  const paginas = Object.values((json as { query?: { pages?: Record<string, PaginaCommons> } })?.query?.pages ?? {});
  const claves = llano(query).split(/[^a-z0-9]+/).filter((w) => w.length > 3);
  const out: { h: Hallazgo; movimiento: boolean }[] = [];
  for (const p of paginas.sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
    const i = p.imageinfo?.[0];
    if (!i) continue;
    const meta = (k: string) => sinHtml(i.extmetadata?.[k]?.value);
    const licencia = meta("LicenseShortName");
    if (!/^(public domain|pd\b|pdm|cc0|cc[ -]by(-sa)?\b)/i.test(licencia) || /\b(nc|nd)\b/i.test(licencia)) continue;
    const texto = llano(`${p.title} ${meta("ImageDescription")} ${meta("Categories")}`);
    if (claves.length > 0 && !claves.some((w) => texto.includes(w.slice(0, 7)))) continue;
    const autor = (meta("Artist") || "Wikimedia").slice(0, 34);
    const base = { kind: "wiki" as const, credit: `${autor} · ${licencia} · Wikimedia`, query, titulo: p.title.replace(/^File:|\.[a-z0-9]+$/gi, ""), miniatura: i.thumburl ?? i.url };
    const esGif = i.mime === "image/gif" && (i.duration ?? 0) > 0;
    const esVideo = i.mime.startsWith("video/") || i.mime === "application/ogg";
    if (esVideo && (quiero === "video" || quiero === "wiki")) {
      const der = [...(p.videoinfo?.[0]?.derivatives ?? [])].filter((d) => /webm|mp4/.test(d.type)).sort((a, b) => a.width - b.width);
      const src = (der.find((d) => d.width >= 720) ?? der[der.length - 1])?.src ?? (/webm|mp4/.test(i.mime) && i.size < 60_000_000 ? i.url : null);
      if (src && (i.duration ?? 0) >= 1.5) out.push({ movimiento: true, h: { ...base, videoUrl: sinRastreo(src), clipDurationSec: i.duration } });
    } else if (esGif && (quiero === "gif" || quiero === "wiki")) {
      if (i.width >= 220 && i.size <= GIF_MAX_BYTES) out.push({ movimiento: true, h: { ...base, imageUrl: sinRastreo(i.url), miniatura: sinRastreo(i.url) } });
    } else if (/^image\/(jpeg|png|svg\+xml|webp)$/.test(i.mime) && (quiero === "foto" || quiero === "wiki") && i.width >= 600) {
      out.push({ movimiento: false, h: { ...base, imageUrl: i.thumburl ?? i.url } });
    }
  }
  // En "wiki", algo que se mueve explica más que una foto fija; adentro de cada
  // grupo se respeta la relevancia de Commons.
  return (quiero === "wiki" ? [...out.filter((x) => x.movimiento), ...out.filter((x) => !x.movimiento)] : out).map((x) => x.h);
}

const TIPO_COMMONS: Record<FuenteBusqueda, string> = {
  video: " filetype:video", foto: " filetype:bitmap", gif: " filemime:image/gif", wiki: " filetype:bitmap|drawing|video",
};

export async function buscarWikimedia(query: string, quiero: FuenteBusqueda = "wiki"): Promise<Lista> {
  try {
    const p = new URLSearchParams({
      action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "20", gsrsearch: query + TIPO_COMMONS[quiero],
      prop: "imageinfo|videoinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1280", iiextmetadatafilter: "LicenseShortName|Artist|ImageDescription|Categories", viprop: "derivatives",
    });
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${p}`, {
      headers: { "User-Agent": "TotalEdit/1.0 (https://github.com/All-Aideas/totaledit)" }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return no(`Wikimedia HTTP ${res.status}`);
    const valor = leerCommons(await res.json(), query, quiero);
    return valor.length > 0 ? { ok: true, valor } : no(`Wikimedia no tiene ${quiero === "gif" ? "GIF" : "material"} para "${query}"`);
  } catch (e) { return deRed("Wikimedia", e); }
}

// ─── Todo junto ──────────────────────────────────────────────────────────────

/** Busca en todas las fuentes de ese tipo a la vez y las intercala. */
export async function buscarTodo(query: string, fuente: FuenteBusqueda): Promise<{ hallazgos: Hallazgo[]; motivos: string[] }> {
  const q = query.trim().slice(0, 120);
  const listas = await Promise.all(
    fuente === "video" ? [buscarPexels(q), buscarPixabay(q), buscarWikimedia(q, "video")]
    : fuente === "foto" ? [buscarUnsplash(q), buscarWikimedia(q, "foto")]
    : [buscarWikimedia(q, fuente)],
  );
  const motivos = listas.flatMap((l) => (l.ok ? [] : [l.motivo]));
  const buenas = listas.flatMap((l) => (l.ok ? [l.valor] : []));
  const hallazgos: Hallazgo[] = [];
  for (let i = 0; i < 12; i++) for (const l of buenas) if (l[i]) hallazgos.push(l[i]);
  return { hallazgos: hallazgos.slice(0, 18), motivos };
}

export const urlDe = (h: Pick<Hallazgo, "videoUrl" | "imageUrl">) => h.videoUrl ?? h.imageUrl ?? "";

/**
 * Elige entre los primeros (los más relevantes): que cubra el segmento y que no
 * se haya usado ya en este video. Sin esto, dos segmentos con la misma palabra
 * clave podían mostrar el mismo clip.
 */
export function elegir(lista: Hallazgo[], durationSec: number, usados: Set<string>): Hallazgo | null {
  const libres = lista.filter((h) => !usados.has(urlDe(h)));
  const alcanza = libres.filter((h) => !h.videoUrl || (h.clipDurationSec ?? 99) >= durationSec);
  const h = alcanza[0] ?? libres[0] ?? lista[0] ?? null;
  if (h) usados.add(urlDe(h));
  return h;
}
