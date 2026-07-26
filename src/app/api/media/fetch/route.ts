import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 120;

// Descarga un archivo remoto (video, GIF o imagen) y lo devuelve al navegador.
//
// Existe por dos razones:
//  1. CORS — el browser no puede leer los bytes de un mp4 de otro dominio, así
//     que no puede convertirlo en File para adjuntarlo al export.
//  2. Validación — acá controlamos tipo y tamaño antes de que entre al proyecto.
//
// El front recibe el blob, lo convierte en File y lo mete por el mismo camino
// que un archivo subido a mano. De ahí en adelante no hay diferencia.

const MAX_BYTES = 100 * 1024 * 1024; // 100 MB

const TIPOS_PERMITIDOS = [
  "video/mp4", "video/quicktime", "video/webm", "video/x-m4v",
  "image/gif", "image/png", "image/jpeg", "image/webp",
];

/**
 * Bloquea destinos internos. La herramienta corre en local, así que sin esto
 * cualquier URL pegada podría alcanzar servicios de la propia máquina o de la
 * red del usuario.
 */
function esDestinoInterno(hostname: string): boolean {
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

function nombreDesdeUrl(url: URL, contentType: string): string {
  const base = url.pathname.split("/").filter(Boolean).pop() ?? "descarga";
  if (base.includes(".")) return base.slice(0, 120);
  const ext =
    contentType.includes("gif") ? ".gif" :
    contentType.includes("png") ? ".png" :
    contentType.includes("webp") ? ".webp" :
    contentType.includes("jpeg") ? ".jpg" :
    contentType.includes("webm") ? ".webm" :
    contentType.includes("quicktime") ? ".mov" :
    ".mp4";
  return `${base}${ext}`.slice(0, 120);
}

export async function POST(req: NextRequest) {
  let url: string;
  try {
    ({ url } = await req.json());
  } catch {
    return NextResponse.json({ error: "Body inválido", hint: "Mandá { url }" }, { status: 400 });
  }

  if (!url?.trim()) {
    return NextResponse.json({ error: "Falta la URL" }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return NextResponse.json(
      { error: "URL inválida", hint: "Tiene que empezar con http:// o https://" },
      { status: 400 }
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json(
      { error: `Protocolo no soportado: ${parsed.protocol}`, hint: "Sólo http:// y https://" },
      { status: 400 }
    );
  }

  if (esDestinoInterno(parsed.hostname)) {
    return NextResponse.json(
      { error: "Esa URL apunta a la red local", hint: "Sólo se pueden bajar archivos de internet." },
      { status: 400 }
    );
  }

  let res: Response;
  try {
    res = await fetch(parsed.toString(), {
      redirect: "follow",
      headers: {
        // Varios CDNs devuelven 403 sin User-Agent.
        "User-Agent": "Mozilla/5.0 (compatible; TotalEdit/1.0)",
        Accept: "video/*,image/*;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(90_000),
    });
  } catch (e) {
    const detalle = String(e);
    const hint = detalle.includes("timeout") || detalle.includes("abort")
      ? "El servidor tardó más de 90s. Probá con un archivo más chico."
      : "Revisá que la URL sea accesible desde el navegador.";
    return NextResponse.json({ error: "No se pudo descargar", detail: detalle.slice(0, 200), hint }, { status: 502 });
  }

  if (!res.ok) {
    const hint =
      res.status === 403 ? "El servidor bloquea descargas automáticas. Bajá el archivo a mano y subilo." :
      res.status === 404 ? "La URL no existe o expiró." :
      "Probá con otra URL.";
    return NextResponse.json({ error: `El servidor respondió ${res.status}`, hint }, { status: 502 });
  }

  const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();

  if (!TIPOS_PERMITIDOS.includes(contentType)) {
    const hint = contentType.startsWith("text/html")
      ? "Esa URL devuelve una página web, no un archivo. En YouTube/Instagram/TikTok no sirve el link de la publicación — necesitás el link directo al archivo."
      : `Tipos aceptados: MP4, MOV, WebM, GIF, PNG, JPG, WebP.`;
    return NextResponse.json(
      { error: `El archivo es de tipo "${contentType || "desconocido"}"`, hint },
      { status: 415 }
    );
  }

  // Chequeo temprano por header, para no bajar 2 GB antes de darnos cuenta.
  const declarado = Number(res.headers.get("content-length") ?? 0);
  if (declarado > MAX_BYTES) {
    return NextResponse.json(
      {
        error: `El archivo pesa ${(declarado / 1024 / 1024).toFixed(0)} MB`,
        hint: `El máximo es ${MAX_BYTES / 1024 / 1024} MB.`,
      },
      { status: 413 }
    );
  }

  const buf = Buffer.from(await res.arrayBuffer());

  // Y de nuevo por tamaño real: content-length puede venir ausente o mentir.
  if (buf.byteLength > MAX_BYTES) {
    return NextResponse.json(
      {
        error: `El archivo pesa ${(buf.byteLength / 1024 / 1024).toFixed(0)} MB`,
        hint: `El máximo es ${MAX_BYTES / 1024 / 1024} MB.`,
      },
      { status: 413 }
    );
  }

  if (buf.byteLength === 0) {
    return NextResponse.json({ error: "El archivo descargado está vacío" }, { status: 502 });
  }

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buf.byteLength),
      // El front lo usa para nombrar el File.
      "X-Filename": encodeURIComponent(nombreDesdeUrl(parsed, contentType)),
    },
  });
}
