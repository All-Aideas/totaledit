// Detección de silencios en el AUDIO (no en la transcripción).
//
// Por qué hace falta además de los tiempos por palabra de Whisper: Whisper
// suele "estirar" el final de una palabra por encima de la pausa que sigue, así
// que el hueco no aparece entre palabras. Pasó de verdad: una pausa de 0,94s en
// un video de celular quedó sin cortar porque la palabra anterior "terminaba"
// recién cuando arrancaba la siguiente.
//
// Método (el que recomienda la guía de Remotion, rules/silence-detection.md):
//   1. `loudnorm` en modo JSON mide el umbral de compuerta del propio audio
//      (input_thresh) — así un video grabado bajito y uno fuerte usan cada uno
//      su propio umbral, en vez de un -35 dB fijo que falla en uno de los dos.
//   2. `silencedetect` con ese umbral.
//
// Las funciones de parseo son puras (sin ffmpeg) para poder testearlas en qa.mjs.

import { spawn } from "child_process";

export interface Silencio {
  startSec: number;
  endSec: number;
}

/** Umbral de compuerta (input_thresh, en dB) de la salida JSON de loudnorm. null si no aparece. */
export function parsearUmbralLoudnorm(stderr: string): number | null {
  const m = /"input_thresh"\s*:\s*"(-?[\d.]+|-inf)"/.exec(stderr);
  if (!m || m[1] === "-inf") return null;
  const n = parseFloat(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Pares silence_start / silence_end de silencedetect. Un silencio que llega
 * hasta el final del archivo trae start sin end: se cierra en `duracionSec`.
 */
export function parsearSilencedetect(stderr: string, duracionSec: number): Silencio[] {
  const out: Silencio[] = [];
  let abierto: number | null = null;
  for (const linea of stderr.split(/\r?\n/)) {
    const ini = /silence_start:\s*(-?[\d.]+)/.exec(linea);
    if (ini) abierto = Math.max(0, parseFloat(ini[1]));
    const fin = /silence_end:\s*([\d.]+)/.exec(linea);
    if (fin && abierto !== null) {
      out.push({ startSec: +abierto.toFixed(3), endSec: +Math.min(parseFloat(fin[1]), duracionSec).toFixed(3) });
      abierto = null;
    }
  }
  if (abierto !== null && duracionSec > abierto) {
    out.push({ startSec: +abierto.toFixed(3), endSec: +duracionSec.toFixed(3) });
  }
  return out.filter((s) => s.endSec > s.startSec);
}

/** Corre ffmpeg y devuelve el stderr (ahí escriben loudnorm y silencedetect). */
function correrFfmpeg(bin: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { windowsHide: true });
    let err = "";
    const timer = setTimeout(() => {
      p.kill();
      reject(new Error(`[detectarSilencios] ffmpeg tardó más de ${timeoutMs / 1000}s`));
    }, timeoutMs);
    p.stderr.on("data", (d) => (err += d.toString()));
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`[detectarSilencios] no se pudo ejecutar ffmpeg: ${e.message}`));
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(err);
      else reject(new Error(`[detectarSilencios] ffmpeg salió con código ${code}: ${err.slice(-200)}`));
    });
  });
}

/** Umbral de respaldo si loudnorm no pudo medir (audio casi vacío). */
const UMBRAL_RESPALDO_DB = -40;

/** "Duration: 00:02:54.98" del encabezado de ffmpeg → 174.98. null si no aparece. */
export function parsearDuracionFfmpeg(stderr: string): number | null {
  const m = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(stderr);
  return m ? +(parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3])).toFixed(3) : null;
}

/**
 * Corre en paralelo con Whisper (no depende de su resultado), por eso saca la
 * duración del propio encabezado de ffmpeg en vez de esperar la de Groq.
 */
export async function detectarSilencios(
  ffmpegBin: string,
  audioPath: string,
  minSec = 0.3,
): Promise<{ silencios: Silencio[]; umbralDb: number }> {
  const ln = await correrFfmpeg(ffmpegBin, ["-hide_banner", "-nostats", "-i", audioPath, "-af", "loudnorm=print_format=json", "-f", "null", "-"], 60_000);
  const umbralDb = parsearUmbralLoudnorm(ln) ?? UMBRAL_RESPALDO_DB;
  const duracionSec = parsearDuracionFfmpeg(ln) ?? Number.MAX_SAFE_INTEGER;
  const sd = await correrFfmpeg(ffmpegBin, ["-hide_banner", "-nostats", "-i", audioPath, "-af", `silencedetect=noise=${umbralDb}dB:d=${minSec}`, "-f", "null", "-"], 60_000);
  return { silencios: parsearSilencedetect(sd, duracionSec), umbralDb };
}
