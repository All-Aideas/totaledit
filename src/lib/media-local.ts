// ─── Bajar los visuales de internet antes de exportar ────────────────────────
//
// El render pedía cada video y foto a su sitio, cuadro por cuadro y con varios
// procesos a la vez. Un solo link caído a mitad de camino tiraba TODO el export.
// Ahora se bajan antes: si uno falla, ese segmento queda en texto y se avisa.

import { promises as fs } from "fs";
import path from "path";
import { urlPublica } from "./red";
import type { TopVisual } from "./video-types";

const MAX_BYTES = 120_000_000;
const EXT: Record<string, string> = { "video/mp4": ".mp4", "video/webm": ".webm", "image/gif": ".gif", "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" };

async function bajar(url: string, dir: string, nombre: string): Promise<string> {
  let destino = urlPublica(url);
  if (!destino) throw new Error("[bajar] la dirección no es pública");
  let res: Response | null = null;
  // Los redirects se siguen a mano para revisar que ninguno apunte adentro de la red.
  for (let salto = 0; salto < 5; salto++) {
    res = await fetch(destino, { redirect: "manual", headers: { "User-Agent": "TotalEdit/1.0 (https://github.com/All-Aideas/totaledit)" }, signal: AbortSignal.timeout(90_000) });
    const a = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !a) break;
    destino = urlPublica(a, destino.toString());
    if (!destino) throw new Error("[bajar] redirige a una dirección interna");
  }
  if (!res?.ok) throw new Error(`[bajar] HTTP ${res?.status ?? "?"}`);
  const tipo = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  const ext = EXT[tipo] ?? path.extname(destino.pathname).toLowerCase();
  if (!Object.values(EXT).includes(ext)) throw new Error(`[bajar] no es un video ni una imagen (${tipo || "sin tipo"})`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("[bajar] pesa más de 120 MB");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0 || buf.length > MAX_BYTES) throw new Error("[bajar] archivo vacío o demasiado pesado");
  await fs.writeFile(path.join(dir, nombre + ext), buf);
  return nombre + ext;
}

/** Devuelve los visuales apuntando a archivos locales y qué no se pudo bajar. */
export async function traerMedia(visuals: TopVisual[], dir: string, baseUrl: string, avance: (hechos: number, total: number) => void): Promise<{ visuals: TopVisual[]; fallas: string[] }> {
  const esRemota = (u?: string): u is string => !!u && /^https?:/i.test(u);
  const urls = [...new Set(visuals.flatMap((v) => [v.videoUrl, v.imageUrl]).filter(esRemota))];
  const listas = new Map<string, string>();
  const errores = new Map<string, string>();
  let i = 0, hechos = 0;
  await Promise.all(Array.from({ length: Math.min(5, urls.length) }, async () => {
    while (i < urls.length) {
      const k = i++;
      const intentar = () => bajar(urls[k], dir, `media-${k}`);
      try { listas.set(urls[k], `${baseUrl}/${await intentar().catch(intentar)}`); }
      catch (e) { errores.set(urls[k], e instanceof Error ? e.message : String(e)); }
      avance(++hechos, urls.length);
    }
  }));
  const fallas: string[] = [];
  const out = visuals.map((v, n): TopVisual => {
    const u = v.videoUrl ?? v.imageUrl;
    if (!esRemota(u)) return v;
    const local = listas.get(u);
    if (!local) {
      fallas.push(`segmento ${n + 1}: ${errores.get(u) ?? "no bajó"}`);
      return { ...v, kind: "kinetic", videoUrl: undefined, imageUrl: undefined, credit: undefined };
    }
    return { ...v, ...(v.videoUrl ? { videoUrl: local } : { imageUrl: local }) };
  });
  return { visuals: out, fallas };
}
