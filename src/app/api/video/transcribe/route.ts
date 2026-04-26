import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import ffmpeg from "fluent-ffmpeg";

export async function POST(req: NextRequest) {
  let inputPath = "";
  let outputPath = "";
  
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    
    if (!file) {
      return NextResponse.json({ error: "No se subió ningún archivo" }, { status: 400 });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "No está configurada GROQ_API_KEY en .env.local" }, { status: 500 });
    }

    // Guardar el archivo subido temporalmente
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    
    const tempDir = os.tmpdir();
    inputPath = path.join(tempDir, `input-${Date.now()}.${file.name.split('.').pop()}`);
    outputPath = path.join(tempDir, `audio-${Date.now()}.mp3`);
    
    fs.writeFileSync(inputPath, buffer);

    // Extraer audio con ffmpeg (1 canal, baja calidad es suficiente para Whisper y ahorra bytes)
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

    // Enviar a Groq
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
    
    // Limpiar archivos
    if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
    if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    
    // Groq devuelve { text, words: [{ word, start, end }] } que es exactamente lo que necesitamos
    return NextResponse.json(data);
    
  } catch (error) {
    if (inputPath && fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
    if (outputPath && fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
    
    return NextResponse.json({ 
      error: "Error procesando el video con Groq Whisper", 
      detail: String(error) 
    }, { status: 500 });
  }
}
