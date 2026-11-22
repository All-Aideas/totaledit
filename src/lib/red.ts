// Guardas de red y lectura de HTML remoto, compartidas por todo lo que baja cosas de URLs que no
// escribimos nosotros (/api/media/fetch, búsqueda de material oficial).

/**
 * Bloquea destinos internos. La herramienta corre en local, así que sin esto
 * cualquier URL podría alcanzar servicios de la propia máquina o de la red
 * del usuario.
 */
export function esDestinoInterno(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "::1" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  // IPv4 privadas y loopback
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true; // link-local / metadata
  }
  return false;
}

/** URL http(s) pública, o null. */
export function urlPublica(cruda: string, base?: string): URL | null {
  try {
    const u = new URL(cruda, base);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (esDestinoInterno(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}

// ─── Material que declara una página (og:video, <video>, GIF, og:image) ─────
// Sin imports con extensión a propósito: qa.mjs la importa directo con Node.

export type TipoMedia = "video" | "gif" | "imagen";

/** Candidatos en el HTML, del mejor al peor. Pura, para poder testearla. */
export function candidatosEnHtml(html: string, base: string): { url: string; tipo: TipoMedia }[] {
  const out: { url: string; tipo: TipoMedia }[] = [];
  const decodificar = (v: string) => v.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/");

  // Atributos de una etiqueta, con comillas dobles, simples o SIN comillas: el
  // HTML minificado (pasó con deepmind.google) escribe property=og:image, y un
  // regex que exige comillas no encontraba nada.
  const atributos = (tag: string) => {
    const attrs: Record<string, string> = {};
    for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs[m[1].toLowerCase()] = decodificar(m[2] ?? m[3] ?? m[4] ?? "");
    }
    return attrs;
  };
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => atributos(m[0]));
  const meta = (prop: string) =>
    metas.filter((a) => (a.property ?? a.name ?? "").toLowerCase() === prop && a.content).map((a) => a.content);

  const sumar = (cruda: string, tipo: TipoMedia) => {
    const u = urlPublica(cruda, base);
    if (u && !out.some((o) => o.url === u.toString())) out.push({ url: u.toString(), tipo });
  };
  const esVideo = (v: string) => /\.(mp4|webm|mov)(\?|#|$)/i.test(v);
  const esGif = (v: string) => /\.gif(\?|#|$)/i.test(v);

  // 1. Video que la página declara para compartir (sólo archivos directos;
  //    YouTube no se puede bajar).
  for (const p of ["og:video:secure_url", "og:video:url", "og:video", "twitter:player:stream"]) {
    for (const v of meta(p)) if (esVideo(v)) sumar(v, "video");
  }
  // 2. Videos embebidos en la página (el "hero" del anuncio suele ser el primero).
  for (const m of html.matchAll(/<(?:video|source)\b[^>]*>/gi)) {
    const a = atributos(m[0]);
    for (const v of [a.src, a["data-src"]]) if (v && esVideo(v)) sumar(v, "video");
  }
  for (const m of html.matchAll(/https?:\/\/[^\s"'<>()\\]+?\.(?:mp4|webm)(?:\?[^\s"'<>()\\]*)?(?=["'\s<>()\\]|$)/gi)) sumar(m[0], "video");
  // 3. GIFs (animación) antes que la imagen fija.
  for (const v of [...meta("og:image"), ...meta("twitter:image")]) if (esGif(v)) sumar(v, "gif");
  // 4. La imagen que eligió la empresa para cuando se comparte la página.
  for (const v of [...meta("og:image:secure_url"), ...meta("og:image"), ...meta("twitter:image"), ...meta("twitter:image:src")]) {
    if (!esGif(v)) sumar(v, "imagen");
  }
  return out;
}

