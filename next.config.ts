import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Paquetes que corren SÓLO en el server y que webpack no debe empaquetar.
  //
  // Remotion, Puppeteer y ffmpeg traen binarios nativos, loaders propios y
  // requires dinámicos. Al intentar bundlearlos, `npm run build` fallaba con
  // "Self-reference dependency has unused export name" desde el esbuild-loader
  // de @remotion/bundler. Con esto Next los deja como require() en runtime, que
  // es lo correcto: son dependencias de node, no del bundle.
  //
  // El síntoma sólo aparecía en build de producción — `npm run dev` compila por
  // ruta y bajo demanda, así que nunca lo tocaba.
  serverExternalPackages: [
    "@remotion/bundler",
    "@remotion/renderer",
    "@remotion/gif",
    "puppeteer",
    "@ffmpeg-installer/ffmpeg",
    "fluent-ffmpeg",
  ],
};

export default nextConfig;
