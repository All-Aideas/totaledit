// ─── Dónde está la cara ──────────────────────────────────────────────────────
// Detector local (face-api, MIT) corriendo en el navegador: el video no sale de
// la compu, no hay API y no cuesta nada. Sólo mide la POSICIÓN del rostro para
// no taparlo con las tarjetas; no identifica a nadie.

import type { MuestraRostro, Rostro } from "./video-types";

const LIMITE_MS = 45_000;

function esperar(el: HTMLVideoElement, evento: string, ms: number): Promise<void> {
  return new Promise((ok, mal) => {
    const t = setTimeout(() => mal(new Error(`el video no respondió (${evento})`)), ms);
    el.addEventListener(evento, () => { clearTimeout(t); ok(); }, { once: true });
    el.addEventListener("error", () => { clearTimeout(t); mal(new Error("el navegador no puede leer este video")); }, { once: true });
  });
}

/** Mira un cuadro cada ~3 s (12 a 40 en total). Tira un Error con el motivo si no se puede. */
export async function detectarRostro(videoUrl: string, onAvance?: (hecho: number, total: number) => void): Promise<Rostro> {
  const inicio = Date.now();
  const faceapi = await import("@vladmandic/face-api");
  if (!faceapi.nets.tinyFaceDetector.isLoaded) await faceapi.nets.tinyFaceDetector.loadFromUri("/modelos");

  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto";
  v.src = videoUrl;
  try {
    await esperar(v, "loadeddata", 20_000);
    const W = v.videoWidth, H = v.videoHeight, dur = v.duration;
    if (!W || !H || !Number.isFinite(dur)) throw new Error("no se pudo leer el tamaño del video");
    const lienzo = document.createElement("canvas");
    const esc = 640 / Math.max(W, H);
    lienzo.width = Math.round(W * esc); lienzo.height = Math.round(H * esc);
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("el navegador no dio un lienzo para medir");
    const opciones = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.45 });

    const total = Math.max(12, Math.min(40, Math.round(dur / 3)));
    const muestras: MuestraRostro[] = [];
    let vistos = 0;
    for (let i = 0; i < total && Date.now() - inicio < LIMITE_MS; i++) {
      const t = ((i + 0.5) / total) * dur;
      const listo = esperar(v, "seeked", 8_000);
      v.currentTime = t;
      await listo;
      ctx.drawImage(v, 0, 0, lienzo.width, lienzo.height);
      const caras = await faceapi.detectAllFaces(lienzo, opciones);
      vistos++;
      // Con más de una persona manda la cara más grande: es la que habla a cámara.
      const c = caras.sort((a, b) => b.box.area - a.box.area)[0];
      if (c) muestras.push({
        t: +t.toFixed(2),
        x: +(c.box.x / lienzo.width).toFixed(4), y: +(c.box.y / lienzo.height).toFixed(4),
        w: +(c.box.width / lienzo.width).toFixed(4), h: +(c.box.height / lienzo.height).toFixed(4),
      });
      onAvance?.(i + 1, total);
    }
    if (muestras.length < Math.max(2, vistos * 0.3)) throw new Error(`se vio una cara en sólo ${muestras.length} de ${vistos} cuadros`);
    return { aspecto: +(W / H).toFixed(4), muestras };
  } finally {
    v.removeAttribute("src"); v.load();
  }
}
