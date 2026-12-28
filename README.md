# Total Edit — Content Studio con IA

Herramienta personal de **All Aideas** para crear contenido de redes sociales con inteligencia artificial.
Transforma texto en carruseles de Instagram, PDFs de LinkedIn y edita videos con efectos automáticos.

---

## ✨ Features

### Feature 1 — Text → Carrusel ✅ Listo

- **Genera carruseles** de Instagram (PNG 1080×1080) y LinkedIn (PDF multipágina)
- **Gemini AI** con fallback automático (2.5-flash → 2.0-flash) ante errores 503/429
- **Imágenes de fondo reales** por slide: Unsplash (default) o generadas con `gemini-2.5-flash-image` (botón ✨ por slide + "Generar IA todos" para batch + ↶ Deshacer con historial)
- **Toggle "Generar sin emoji"** — slides + caption + hashtags en texto plano
- **Sliders de visualización** en tiempo real sobre el preview: tamaño de letra (60-140%), opacidad de imagen (10-100%), overlay (0-100%), ángulo del degradado (0-360°) y color del overlay (tema o custom con color picker)
- **Remotion Player** renderiza los slides con imagen + overlay de color + tipografía de marca
- **5 temas visuales**: All Aideas 🟠 · Dark 🟣 · Light 🔵 · Bold 🟢 · Minimal ⚫ — afectan PNG, PDF, PPTX
- **Brand kit simplificado**: nombre, color primario + secundario, logo URL → reemplaza brand All Aideas
- **Multi-cliente brand kits**: selector dropdown de kits guardados, 💾 Guardar / 🗑 Eliminar, All Aideas precargado como builtin (persistido en `data/brandkits.json`)
- **Selector de cantidad de slides** min/max (rango 3–15)
- **Prompt global + prompt por slide**: instrucción específica + botón ↻ para retocar slide individual
- **Revisión iterativa**: ✓ aprobar / ✏ marcar — "Regenerar N slides" preserva los aprobados
- **Preview editable inline**: botón "✏ Editar directo" sobre el Player → overlay con textarea para título/body
- **Análisis de tendencias** antes de generar: score + sugerencias + hook recomendado (Gemini)
- **Feedback de diseño IA** global: revisa todos los slides juntos
- **Mejorar copy por slide**: Gemini sugiere versión mejorada de título y cuerpo
- **Caption visual multimodal**: Gemini analiza imágenes reales de los slides para el caption
- **Export PNG** → ZIP 1080×1080 | **Export PDF** → multipágina LinkedIn | **Export PPTX** → editable
- **Hashtag panel**: chips con ×, agregar manual (Enter), 🔄 Regenerar IA, 📋 Copiar todos, contador
- **Historial de generaciones**: `/history` con búsqueda, stats, export CSV (guardado en `data/history.json`)
- **Persistencia de sesión**: datos sobreviven exports y refreshes via sessionStorage
- **Tracking de etapas** con flags de error descartables

### Feature 2 — Editor de Video ✅ Listo (base)

- **Upload de video** drag & drop (MP4, MOV, WebM)
- **Bot del editor** — le hablás o le escribís y edita el video: busca clips, arma escenas 3D, cambia zoom, tiempos y ajustes. Con deshacer
- **Búsqueda en cuatro bancos** — Pexels, Pixabay, Unsplash y Wikimedia (GIF y simulaciones, sin clave), con varias opciones por segmento
- **Animaciones 3D** — 15 plantillas editables o escenas nuevas en JSON, dibujadas con three.js en tu compu
- **16 efectos de imagen** — ruido, normales, rugosidad, PBR, oclusión, sombras suaves, subsuperficie, reflejo planar, cáusticas, Fresnel, niebla, luz volumétrica, instancias, resplandor, tonos ACES y color. En el 3D van todos; en videos y fotos, los tres últimos
- **Zoom entre imágenes** — la cámara se mete en una y sale en la otra; también cubo 3D, deslizar y zoom a un detalle elegido
- **Edición recomendada** — un botón (y el arranque por defecto) con búsqueda, 3D, portada, explicadores, subtítulos por frases y corte de silencios. Todo gratis
- **Explicadores** — dato, comparación, proceso, definición y sincronización dibujados en Remotion. Motor local en `src/lib/explicadores.ts`; si la IA de texto propone uno, `validarExplicador()` descarta lo que no se dijo
- **Diseño "aire"** — cara completa y tarjetas arriba de la cabeza. Rostro ubicado en el navegador con face-api (MIT, modelo en `public/modelos`)
- **Portada** — el cuadro 0 siempre sale con el gancho dibujado
- **Versiones de 30/60/90 s** y **control antes de exportar** — `src/lib/edicion.ts`
- **Transcripción automática** con Whisper (Groq API, ultra rápido)
- **Análisis con Gemini**: detecta timestamps para zoom, B&W, highlight, split-screen
- **Remotion VideoComposition**: subtítulos palabra a palabra con spring animation, zoom dinámico, filtro B&W, flash highlight naranja, branding All Aideas
- **Preview en tiempo real** con Remotion Player + controls
- **Caption y hashtags** generados automáticamente
- **Thumbnail con IA**: Gemini analiza transcripción → headline + imagen generada con Imagen 3 (16:9) + descarga directa
- **Formatos**: 9:16 vertical / 16:9 horizontal / ambos
- **Top panel dinámico (split layout)** con 4 estrategias rotativas: 📎 asset / 🌄 Unsplash / 🤖 Imagen IA / ✨ Kinetic typography
- **Ken Burns sutil** en el panel superior — zoom-in/out + pan-left/right alternando por segmento
- **Editor por-visual** — corregir lo que la IA eligió: subir foto propia o volver a texto animado
- **Watermark toggle + 4 paletas** (All Aideas / B&N / Vibrante / Pastel)
- **Export async con polling** — barra de progreso real, hasta 30 min, streaming MP4 al finalizar
- **Tooltips en todos los botones** — explicación no-diseñador al pasar el mouse sobre cada opción del form (objetivo, formato, layout, estrategias, subtítulos, posición, efectos, paleta, watermark)
- **Captions estilizados pro** — estilo "🔥 Con palabra clave destacada": la keyword de cada frase aparece más grande y en el color de la paleta (tipo Opus Clip / Captions.ai), con bounce spring
- **Audio mixing con auto-ducking** — subís un MP3/WAV, se mezcla automáticamente; volumen baja a 0.08 cuando hablás y sube a 0.45 en silencios
- **Generación de imágenes IA** — usa `gemini-2.5-flash-image` vía `generateContent` (Imagen 3 no disponible con API key estándar)
- **Lower third / chyron animado** — nombre + handle/cargo del speaker: slide-in desde izquierda a los 0.5s, hold 4s, slide-out; barra vertical de acento + nombre blanco + handle en color paleta
- **Intro / outro con logo propio** — 1.5s al inicio y/o final; elegís Sin / Solo intro / Solo outro / Intro+outro; subís PNG/SVG propio o usa rombo All Aideas por defecto
- **Preview sticky en tiempo real** — la columna del Player se queda visible mientras scrolleás el form; cada cambio de opción se refleja inmediatamente sin exportar
- **UX re-exportar sin re-subir** — banner explicativo + botón Exportar flotante (sticky bottom-right) cuando el video está procesado
- **Lower third en carruseles (Feature 1)** — nombre + handle en la portada (hook slide) con la misma estética que el video
- **Recorte in/out del video** — elegís desde y hasta qué segundo se exporta (`0:20` → `0:50` = clip de 30s). Subtítulos, efectos, visuales y clips se recortan y se corren solos al nuevo cero (`src/lib/video-trim.ts`)
- **Audio en off, por tramos** — marcás en qué partes del video no se te ve: ahí el visual pasa a cuadro completo y sigue sonando tu voz. Todo el video o tramos puntuales (ej. split 0–20s → off 20–50s → split hasta el final). La pista de audio se monta una sola vez fuera de los layouts, así no se corta en los cambios; los tramos solapados se fusionan y los subtítulos bajan solos para no chocar con el visual
- **Agregar / borrar segmentos del panel superior** — además de corregir los que propone la IA, sumás los tuyos con ➕; el slot cae solo en el hueco más grande. Inicio, duración y texto editables por segmento
- **Ritmo de corte dinámico** — apunta a que algo cambie en pantalla cada 3-4s (benchmark de retención en video corto), escalando el número de segmentos con la duración del video en vez de un techo fijo. Un video de 20s da ~5 segmentos; uno de 3 min, ~40-45
- **Bloquear segmentos (🔒 + reflow)** — fijás un segmento (típicamente uno con material propio ubicado a mano) y el resto se estira o se achica proporcionalmente alrededor sin tocarlo. Pensado para "subí 2 videos, los ubiqué en un momento exacto, y quiero que el resto del video se acomode solo alrededor de esos dos"
- **GIFs animados** — soportados como material extra y por segmento, vía `@remotion/gif` (un `<Img>` con un .gif congelaría el primer frame)
- **Videos de stock (Pexels)** — nueva estrategia 🎬 del panel superior: busca un clip por segmento y lo recorta. Gratis, sin facturación, con atribución automática. Alternativa barata a generar video con IA
- **Traer material desde una URL** — pegás el link directo a un video/GIF y `/api/media/fetch` lo baja server-side (el browser no puede por CORS). Valida tipo, tamaño (100 MB) y bloquea destinos de red local
- **Orquestador de IA para el panel superior** — reemplaza el round-robin que rotaba estrategias por posición (o sea, arbitrario). Una sola llamada lee la transcripción completa, ve el material que subió el usuario con sus nombres de archivo, y decide por segmento: qué tratamiento va, **cuál** de los archivos propios corresponde, cuánto pesa el momento (define el tamaño de la tipografía) y por qué. Condicionado al objetivo: un video viral y uno educativo no se arman igual
- **Diagnóstico por segmento** — cuando una estrategia falla, la respuesta de `segment-visuals` dice qué pedía cada segmento, con qué terminó y por qué. El front lo muestra en un panel plegable. Antes degradaba en silencio, que era justamente el síntoma de "el panel muestra siempre lo mismo"

### 🏠 Home dashboard
- Stats del historial en tiempo real (publicaciones + slides)
- Cards con hover para Feature 1, Feature 2 e Historial
- Última publicación generada con caption preview

### Completado recientemente

**Sprint 5 — UX + Captions pro + Audio mixing (2026-05-02):**
- **Tooltips no-diseñador** en todos los botones del form de video (title="" con texto explicativo + párrafos de ayuda por sección)
- **`PALETTE_HELP`** — descripción de uso recomendado por paleta (AllAideas / BW / Vibrant / Pastel)
- **Captions `highlighted`** — `HighlightedSubtitlesLayer`: frases de 5-7 palabras, keyword detectada por score (longitud + no-stopword ES), keyword en color paleta fontSize 88 + bounce, resto fontSize 56 uppercase blanco
- **Audio mixing** — `<Audio src loop volume={ducked}>` en VideoComposition; auto-ducking 0.45↔0.08 según `transcription.words`; upload vía FormData `"music"`, servido por tmpServer
- **Fix imágenes IA** — `imagen-3.0-generate-002` → `gemini-2.5-flash-image` (accesible con API key estándar)

**Sprint 4 — Export robusto + edición fina (2026-04-30):**
- **Export async con barra de progreso real** — `POST /api/video/export` retorna `202 + { jobId }`, frontend pollea `/status` cada 800ms (hasta 30 min) y descarga vía `/download` streaming.
- **Servidor http efímero** para Remotion (`startTmpServer` en `127.0.0.1:0`) — resuelve `Can only download URLs starting with http://` cuando los assets están en tmp.
- **Timeouts Remotion** subidos a 5 min para `selectComposition` y `renderMedia` — fix `delayRender ... not cleared after 28000ms` con videos pesados.
- **Top visuals con Ken Burns sutil** — 4 direcciones rotativas (zoom-in, zoom-out, pan-left, pan-right) por segmento; combina con kinetic typography.
- **Editor por-visual del top panel** — corregir lo que la IA eligió: subir foto propia (`📎 Reemplazar`) o quitar imagen (`✖ Usar texto`). Barra indeterminada durante reconfección.
- **Watermark toggle** — apagar marca "ALL AIDEAS" desde el form (`form.showWatermark`).
- **Paletas de colores** — 4 presets (`allAideas`, `bw`, `vibrant`, `pastel`) que reemplazan acentos de subtítulos, divider, branding.

**Sprints anteriores:**
- **Export MP4 real** con `@remotion/bundler` + `renderMedia` — render server-side h264, download directo
- **Thumbnails 128×128 con título visible** — strip de miniaturas con badges de número/status y hover lift
- **Hero en home** con gradient navy→orange y pill "Content Studio con IA"

---

## 🛠 Stack

| Capa | Tecnología |
|---|---|
| Framework | Next.js 15 + TypeScript + App Router |
| Estilos | Tailwind CSS |
| IA texto | Google Gemini 3.8-flash → 3.6-flash → flash-latest → 3.5-flash-lite (fallback automático) |
| IA imágenes | Google Gemini (`gemini-3.1-flash-image` → `gemini-2.5-flash-image`) — **requiere facturación** |
| Fotos stock | Unsplash API |
| Renderizado slides | Remotion `@remotion/player` + Puppeteer (export) |
| Renderizado video | Remotion `VideoComposition` con efectos |
| Transcripción | Whisper (Groq API) |
| Export | JSZip (PNGs) + Puppeteer PDF + pptxgenjs (PPTX) |
| Historial | JSON local (`data/history.json`, máx 200 entradas) |
| Runtime | Node.js 20+ |

---

## 🚀 Setup local

```bash
# 1. Clonar
git clone https://github.com/All-Aideas/totaledit.git
cd totaledit

# 2. Instalar dependencias
npm install

# 3. Variables de entorno
cp .env.local.example .env.local
# Completar con tus keys

# 4. Dev server (usa Turbopack)
npm run dev
# → http://localhost:3000
```

> `npm run dev` corre con `--turbopack`. El dev server con webpack tiene un bug en Windows que
> deja la home en 404 con `ENOENT .next/server/app/page.js`: emite el client-reference-manifest
> pero no el `page.js`. Si necesitás el bundler viejo, quedó en `npm run dev:webpack`.
> El `npm run build` de producción sigue usando webpack.

### Variables de entorno

```env
GEMINI_API_KEY=           # Google AI Studio — texto + imágenes IA
UNSPLASH_ACCESS_KEY=      # Unsplash Developers — fotos de fondo
GROQ_API_KEY=             # Groq Console — Whisper API ultra rápida
PEXELS_API_KEY=           # Pexels — videos de stock (opcional, gratis, sin tarjeta)
```

- Gemini: https://aistudio.google.com/app/apikey
- Unsplash: https://unsplash.com/developers — copiá la **Access key**, no la Secret key (una Secret da 401)
- Groq: https://console.groq.com/keys
- Pexels: https://www.pexels.com/api/ — **opcional**. Habilita la estrategia 🎬 de videos de stock
  en el panel superior. Gratis y sin tarjeta: 200 req/hora, 20.000/mes, uso comercial. Sin la key
  esa estrategia queda apagada y el resto funciona igual.

> **Imágenes IA y facturación:** el texto de Gemini anda con el free tier, pero la **generación de
> imágenes no**: sin facturación habilitada en el proyecto de Google Cloud de la key, todos los
> modelos de imagen devuelven `429 quota exceeded`. La app degrada sola a Unsplash, así que sigue
> funcionando — pero no vas a ver imágenes generadas.

### QA — verificar que todo funciona

```bash
npm run qa                  # keys + modelos + lógica + endpoints (incluye 1 imagen IA real)
npm run qa -- --no-image    # sin generar imágenes (gratis)
npm run qa -- --no-server   # sólo las API keys, sin dev server
npm run qa -- --bundle      # suma el bundle de Remotion + duraciones con trim (~1 min)
```

Corrélo después de tocar `.env.local`, antes de un deploy, o cuando algo dejó de andar sin que
hayas cambiado código — es lo que detecta modelos deprecados y keys vencidas.
Chequea: formato de `.env.local`, las 3 keys contra su proveedor real, que cada modelo de las chains
responda de verdad, que `ffmpeg` esté resoluble, la lógica de recorte, y los endpoints end-to-end.

Dos grupos de checks valen la pena aparte:

- **Regresión de "siempre la misma imagen"** — falla si todos los segmentos del panel superior
  caen a texto animado, o si comparten la misma imagen.
- **Lógica de trim** — 15 casos sobre `src/lib/video-trim.ts`. Un off-by-one ahí no se ve en el
  preview pero desincroniza los subtítulos del MP4 exportado, así que se chequea con casos
  concretos: palabras fuera de rango, efectos que cruzan el borde, efectos puntuales,
  `clipOffsetSec` de clips cortados por la cabeza.

---

## 📁 Estructura

```
src/
├── app/
│   ├── page.tsx                      # Home
│   ├── post/new/page.tsx             # Feature 1: form + Remotion Player + export
│   ├── video/new/page.tsx            # Feature 2: upload + preview video
│   └── api/
│       ├── generate-post/route.ts    # Gemini → JSON de slides
│       ├── export/png/route.ts       # Puppeteer → ZIP PNGs
│       ├── export/pdf/route.ts       # Puppeteer → PDF multipágina
│       ├── image/unsplash/route.ts   # Unsplash foto por keyword
│       ├── image/ai/route.ts         # Imagen 3 → foto generada por IA
│       └── video/
│           ├── transcribe/route.ts   # Proxy → Colab/Whisper
│           └── analyze/route.ts      # Gemini → timestamps de efectos
├── remotion/
│   ├── SlideComposition.tsx          # Slide con imagen + overlay + brand
│   └── video/VideoComposition.tsx    # Video con subtítulos + efectos
├── components/
│   └── StageProgress.tsx             # Progress tracker con flags de error
└── lib/
    ├── brand.ts                      # Brand guide All Aideas
    ├── gemini.ts                     # Cliente Gemini con fallback chain
    ├── prompts.ts                    # Prompt engineering
    ├── slide-html.ts                 # HTML de slides para Puppeteer
    ├── types.ts                      # Types Feature 1
    ├── video-types.ts                # Types Feature 2
```

---

## 🎨 Tipos de slides

| Tipo | Descripción | Overlay |
|---|---|---|
| `hook` | Apertura que engancha | Naranja 72% |
| `content` | Desarrollo del contenido | Navy 68% |
| `stat` | Estadística o dato impactante | Navy 80% |
| `quote` | Frase destacada en itálica | Negro 62% |
| `cta` | Call to action de cierre | Navy 85% |

---

## 🖼 Temas visuales

Se elige antes de generar. Afecta colores de overlays, barras, tipografía de acento y fondos.
El export PNG, PDF y PPTX respetan el tema seleccionado.

| Tema | Descripción | Accent |
|---|---|---|
| 🟠 **All Aideas** | Brand original — naranja y navy | `#FF931E` |
| 🟣 **Dark** | Oscuro premium — violeta y negro | `#A78BFA` |
| 🔵 **Light** | Clean profesional — azul cielo | `#0EA5E9` |
| 🟢 **Bold** | Vibrante y atrevido — verde esmeralda | `#10B981` |
| ⚫ **Minimal** | Ultra limpio — blanco y negro | `#FFFFFF` |

Definidos en `src/lib/themes.ts` como `ThemeConfig`. Para agregar un tema nuevo, crear una entrada en `THEMES`.

---

## 🔄 Flujo Feature 1

```
Texto + config
      ↓
validate → build_prompt → gemini_call → parse_response → process_hashtags
      ↓                        ↓
  [Stage flags]          Fallback 2.5→2.0 en 503/429
      ↓
Remotion Player (imagen Unsplash + overlay + texto)
      ↓
Por slide: aprobar / marcar / retocar / cambiar imagen / generar con IA
      ↓
Export → ZIP PNGs o PDF (Puppeteer 1080×1080)
```

## 🎬 Flujo Feature 2

```
  [Usuario sube MP4 / MOV / WebM]
          │
          ▼
  POST /api/video/transcribe
          │  (extrae audio con ffmpeg)
          ▼
  Groq API (Whisper)  ◄── Súper rápido
          │
          ▼
  Whisper → word-level timestamps
  { word: "hola", start: 0.1, end: 0.4 }[]
          │
          ├──────────────────────────────────────┐
          ▼                                      ▼
  POST /api/video/analyze              [Texto completo para
  (Gemini analiza el texto)             caption / hashtags]
          │
          ▼
  Effect timestamps JSON
  { type: "zoom", startSec: 2, endSec: 4 }[]
          │
          ▼
  ┌─────────────────────────────────────┐
  │    Remotion <VideoComposition>      │
  │  ┌─────────────────────────────┐    │
  │  │ <EffectsLayer>              │    │
  │  │  grayscale / zoom / scale   │    │
  │  ├─────────────────────────────┤    │
  │  │ <SubtitlesLayer>            │    │
  │  │  spring animation word/word │    │
  │  │  palabra activa en naranja  │    │
  │  ├─────────────────────────────┤    │
  │  │ <HighlightLayer>            │    │
  │  │  orange flash en momentos   │    │
  │  │  clave                      │    │
  │  ├─────────────────────────────┤    │
  │  │ <BrandingLayer>             │    │
  │  │  logo + ALL AIDEAS fade-in  │    │
  │  └─────────────────────────────┘    │
  └─────────────────────────────────────┘
          │
          ▼
  Preview en tiempo real (Remotion Player)
          │
          ▼
  [Export MP4 — renderMedia]  ← en construcción
          │
          ├── 9:16 vertical  (Reels / TikTok)
          └── 16:9 horizontal (YouTube / LinkedIn)

  Nota: los subtítulos de TikTok son overlay de plataforma.
  Los de Total Edit son burned-in en el MP4 → visibles en cualquier red.
```

---

## 🤖 Gemini fallback chain

```typescript
// gemini.ts — intenta en orden ante 503 / 429 / 404-deprecado
const MODEL_CHAIN       = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-flash-latest", "gemini-3.5-flash-lite"];
const IMAGE_MODEL_CHAIN = ["gemini-3.1-flash-image", "gemini-2.5-flash-image"];
```

⚠️ **Google da de baja modelos para API keys nuevas sin sacarlos del listado.**
Siguen apareciendo en `/v1beta/models` pero devuelven `404 — no longer available to new users`.
Toda la familia `gemini-2.x` cayó así. Por eso `callWithFallback` trata el 404 como recuperable
y `npm run qa` **invoca** cada modelo en vez de sólo listarlo.

---

## 📖 Manual de Usuario

Para usar la herramienta sin conocimientos técnicos: [`docs/manual-usuario.md`](docs/manual-usuario.md)

---

## 📋 Skills Claude Code

```bash
/te       # Cargar contexto del proyecto
/te-push  # Commit rápido sin Notion
/te-qa    # Push + marcar en Notion como QA
/te-done  # Marcar tareas como Listo en Notion
/te-docs  # Cerrar sesión: actualiza README + manual + status.md + Notion (ahorra tokens)
/te-manual # Sincronizar manual de usuario tras cambios user-facing (panel front + docs/manual-usuario.md)
```

> **Cuándo usar `/te-manual`:** inmediatamente después de cualquier cambio que afecte al usuario final — botón nuevo, flujo distinto, mensaje de error nuevo, variable de entorno extra. Mantiene en sync el panel `<details>` "📖 Cómo usar" del front con `docs/manual-usuario.md`. Equivalente a `/rf-schema` pero para manual de usuario.

---

## 🏢 All Aideas

Consultora de inteligencia artificial — Buenos Aires, Argentina.
Esta herramienta es de uso interno.
