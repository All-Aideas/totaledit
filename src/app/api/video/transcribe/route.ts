import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import ffmpeg from "fluent-ffmpeg";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";
import { detectarSilencios } from "@/lib/silencios";

// fluent-ffmpeg busca el binario en el PATH del sistema. En una máquina sin
// ffmpeg instalado a mano eso falla con "Cannot find ffmpeg", aunque el proyecto
// traiga el binario en node_modules vía @ffmpeg-installer/ffmpeg.
// Se lo apuntamos explícitamente para no depender del PATH.
if (ffmpegInstaller?.path) {
  ffmpeg.setFfmpegPath(ffmpegInstaller.path);
}

// Flags de paso: cada etapa se anota antes de arrancar, así un error dice
// exactamente dónde se cortó (y en qué función) en vez de un 500 genérico.
type PasoTranscribe =
  | "leer_archivo"
  | "guardar_tmp"
  | "extraer_audio"
  | "groq_whisper"
  | "normalizar_respuesta";

export async function POST(req: NextRequest) {
  let inputPath = "";
  let outputPath = "";
  let paso: PasoTranscribe = "leer_archivo";

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No se subió ningún archivo", paso, funcion: "transcribe/POST" }, { status: 400 });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "No está configurada GROQ_API_KEY en .env.local", paso, funcion: "transcribe/POST" }, { status: 500 });
    }

    // Guardar el archivo subido temporalmente
    paso = "guardar_tmp";
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const tempDir = os.tmpdir();
    inputPath = path.join(tempDir, `input-${Date.now()}.${file.name.split('.').pop()}`);
    outputPath = path.join(tempDir, `audio-${Date.now()}.mp3`);

    fs.writeFileSync(inputPath, buffer);

    // Extraer audio con ffmpeg (1 canal, baja calidad es suficiente para Whisper y ahorra bytes)
    paso = "extraer_audio";
    await new Promise<void>((resolve, reject) => {
      ffmpeg(inputPath)
        .noVideo()
        .audioCodec("libmp3lame")
        .audioChannels(1)
        .audioBitrate("64k")
        .on("end", () => resolve())
        .on("error", (err) => reject(err))
        .save(outputPath);
    });

    // Silencios del audio: corre EN PARALELO con Whisper (no depende de su
    // resultado). Si falla no frena la transcripción — pero tampoco se calla:
    // el motivo viaja en `silenciosError` y el front lo muestra en la traza.
    const silenciosPromesa = detectarSilencios(ffmpegInstaller.path, outputPath)
      .then((r) => ({ ok: true as const, ...r }))
      .catch((e) => ({ ok: false as const, motivo: String(e instanceof Error ? e.message : e) }));

    // Enviar a Groq
    paso = "groq_whisper";
    const audioBuffer = fs.readFileSync(outputPath);
    const audioBlob = new Blob([audioBuffer], { type: "audio/mp3" });

    const groqFormData = new FormData();
    groqFormData.append("file", audioBlob, "audio.mp3");
    groqFormData.append("model", "whisper-large-v3");
    groqFormData.append("response_format", "verbose_json");
    groqFormData.append("timestamp_granularities[]", "word");

    const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
      },
      body: groqFormData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Groq API Error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    const silencios = await silenciosPromesa;

    // Limpiar archivos (después de que ffmpeg terminó de leer el audio para los silencios)
    if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);

    // Groq devuelve { text, words: [{ word, start, end }] }, pero si el audio no
    // tiene habla (música, silencio, ruido) puede volver sin `words` y con
    // `segments: null`. Toda la app asume que words es un array —
    // transcription.words.some(...), el auto-ducking, los subtítulos — así que
    // normalizamos acá en vez de dejar que reviente más adelante.
    paso = "normalizar_respuesta";
    const words = Array.isArray(data.words) ? data.words : [];
    const duration = typeof data.duration === "number" ? data.duration : 0;
    const normalizado = {
      ...data,
      words,
      text: typeof data.text === "string" ? data.text : "",
      duration,
      language: data.language ?? "es",
      ...(silencios.ok
        ? {
            silencios: silencios.silencios.map((s) => ({ ...s, endSec: Math.min(s.endSec, duration || s.endSec) })),
            silenciosUmbralDb: silencios.umbralDb,
          }
        : { silenciosError: `[detectarSilencios] ${silencios.motivo}` }),
    };

    if (words.length === 0) {
      // No es un error: el video puede ser puro b-roll. Pero conviene decirlo,
      // porque sin palabras no hay subtítulos ni segmentos del panel superior.
      return NextResponse.json({
        ...normalizado,
        warning: "No se detectó habla en el audio. El video se puede editar igual, pero no va a haber subtítulos ni segmentos automáticos.",
      });
    }

    return NextResponse.json(normalizado);

  } catch (error) {
    if (inputPath && fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
    if (outputPath && fs.existsSync(outputPath)) fs.unlinkSync(outputPath);

    const detail = String(error);
    console.error(`[transcribe/POST] paso=${paso} FALLÓ:`, detail);

    // Un fallo silencioso es un bug: cada causa conocida devuelve la acción
    // concreta, no sólo el mensaje crudo de la librería.
    let hint: string | undefined;
    if (/cannot find ffmpeg|spawn .*ffmpeg/i.test(detail)) {
      hint = `No se encontró el binario de ffmpeg. Debería venir con el proyecto en @ffmpeg-installer/ffmpeg (esperado en: ${ffmpegInstaller?.path ?? "ruta no resuelta"}). Probá "npm install" y reiniciá "npm run dev".`;
    } else if (/Invalid data found|moov atom|Output format/i.test(detail)) {
      hint = "ffmpeg no pudo leer el video. Puede estar corrupto o incompleto — probá reexportarlo o convertirlo a MP4.";
    } else if (detail.includes("401")) {
      hint = "Groq rechazó la API key. Revisá GROQ_API_KEY en .env.local y reiniciá npm run dev.";
    } else if (detail.includes("413")) {
      hint = "El audio pesa demasiado para Groq. Usá un video más corto, o recortalo antes de subirlo.";
    } else if (detail.includes("429")) {
      hint = "Se agotó la cuota de Groq por ahora. Esperá unos minutos y reintentá.";
    } else if (paso === "guardar_tmp") {
      hint = "No se pudo escribir el video en la carpeta temporal. Revisá el espacio libre en disco.";
    }

    return NextResponse.json({
      error: "Error procesando el video con Groq Whisper",
      detail,
      hint,
      paso,
      funcion: "transcribe/POST",
    }, { status: 500 });
  }
}
