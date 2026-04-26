# Status — Total Edit

Historial de sesiones de desarrollo. Actualizar con `/te-docs` al cerrar cada sesión.

---

## Sesión actual — 2026-04-26

### Completado esta sesión

**Migración a Groq API (Reemplazo de Colab):**
- ✅ Se eliminó la dependencia del notebook de Google Colab y Ngrok para la transcripción con Whisper.
- ✅ Se agregó `fluent-ffmpeg` para extraer audio ligero localmente antes de enviar a la API.
- ✅ La ruta `POST /api/video/transcribe` ahora envía el audio a la API de Groq (Whisper-large-v3) con `timestamp_granularities[]="word"`.
- ✅ Se removió `colabUrl` del frontend y se simplificó el panel de ayuda y manuales.
- ✅ Nueva variable de entorno `GROQ_API_KEY` reemplaza a `COLAB_WHISPER_URL`.

---

## Sesión anterior — 2026-04-18
- ✅ `@remotion/bundler` instalado (4.0.448)
- ✅ `src/remotion/Root.tsx` + `index.ts` — entry con composition "Video" + calculateMetadata (9:16 / 16:9 automático)
- ✅ `POST /api/video/export` — recibe FormData (file + payload JSON), bundle, selectComposition, renderMedia h264, devuelve MP4 stream con Content-Disposition
- ✅ Cleanup de tmp dir best-effort + error handling con detail
- ✅ UI: botón "🎬 Exportar MP4" con loading 1–5 min, banner azul de progreso, banner rojo de error

**Thumbnail strip mejorado:**
- ✅ Miniaturas 128×128 (antes 64×64) con título visible (3 líneas con line-clamp)
- ✅ Badge número arriba izquierda + badge de status (✓ aprobado / ✏ marcado)
- ✅ Gradient overlay para legibilidad del texto sobre imagen
- ✅ Hover lift (-2px translate) en inactivas, active con shadow naranja

**Home UI refresh:**
- ✅ Hero con gradient navy → #1a1e5e → primaryDark + decoraciones blur
- ✅ Pill "✨ Content Studio con IA" + título 32px bold + subtítulo explicativo
- ✅ Ancho aumentado a 5xl para mejor balance

---

## Sesión anterior — 2026-04-17 (continuación)

### Completado esta sesión

**Multi-cliente brand kits:**
- ✅ `SavedBrandKit` interface (extends BrandKit con id, builtin?, createdAt?)
- ✅ `data/brandkits.json` — All Aideas precargado como builtin (primary `#FF931E`, secondary `#2E3192`, logo `/brand/logo.png`)
- ✅ `GET/POST/DELETE /api/brandkits` — persistencia JSON local, no permite eliminar builtins
- ✅ UI: dropdown selector para cargar kits guardados, 💾 Guardar kit actual, 🗑 Eliminar (solo no-builtin)
- ✅ All Aideas aparece con ⭐ en el selector, se carga automáticamente al elegir

---

## Sesión anterior — 2026-04-18

### Completado esta sesión

**Sesión anterior (Sprint 3 parte 1):**
- ✅ Análisis de tendencias antes de generar (score + sugerencias + hook recomendado)
- ✅ Persistencia de sesión (sessionStorage — datos sobreviven exports y refreshes)
- ✅ Múltiples temas visuales (Dark, Light, Bold, Minimal + All Aideas) en Remotion + PNG/PDF/PPTX
- ✅ Caption visual multimodal (Gemini ve imágenes reales de slides)
- ✅ Export PPTX editable (pptxgenjs)
- ✅ Feedback de diseño IA global (revisa todos los slides)
- ✅ Revisión de copy por slide (Mejorar copy con IA)
- ✅ Error flags descartables + banners de loading de export
- ✅ Tooltips en todos los botones
- ✅ Botón Limpiar en header

**Sesión Sprint 3 parte 2:**
- ✅ Historial de generaciones (`data/history.json` + `/history` page con búsqueda, CSV, stats)
- ✅ Auto-save al historial después de cada generación
- ✅ Thumbnail de video con IA (`/api/video/thumbnail` + panel en video/new con imagen generada)
- ✅ Brand kit simplificado (toggle + color picker + logo URL → aplica a slides + exports)

**Sesión Sprint 3 parte 3 (esta):**
- ✅ Preview editable inline (botón "✏ Editar directo" sobre el Player → overlay con textarea)
- ✅ Hashtag panel mejorado (chips con ×, agregar manual con Enter, 🔄 Regenerar, 📋 Copiar todos, contador)
- ✅ Home dashboard renovado (stats del historial, 3 cards con hover, última publicación, header con link a historial)
- ✅ Skill `/te-docs` creado para cerrar sesiones eficientemente

---

## Próximas tareas sugeridas

| Tarea | Prioridad | Descripción |
|---|---|---|
| ~~Export MP4 (renderMedia)~~ | ✅ Listo | Render server-side con @remotion/bundler + renderMedia h264 |
| ~~UI refresh~~ | ✅ Listo | Hero con gradient + pill + título 32px en home |
| ~~Multi-cliente~~ | ✅ Listo | Guardar múltiples brand kits (uno por cliente) y elegir al generar |
| ~~Preview editable en thumbnail strip~~ | ✅ Listo | Miniaturas 128×128 con título + badges de status |

---

## Arquitectura de archivos clave

```
src/
├── app/
│   ├── page.tsx                      # Home dashboard (stats + cards + last post)
│   ├── history/page.tsx              # Historial de generaciones
│   ├── post/new/page.tsx             # Feature 1: form + player + export (≈1400 líneas)
│   ├── video/new/page.tsx            # Feature 2: upload + transcribe + preview + thumbnail
│   └── api/
│       ├── generate-post/route.ts    # Gemini → JSON de slides
│       ├── history/route.ts          # GET/POST/DELETE historial (data/history.json)
│       ├── export/png|pdf|pptx       # Puppeteer/pptxgenjs → exports
│       ├── image/unsplash|ai         # Fotos stock + Imagen 3
│       ├── slide-review/route.ts     # mode:design|copy → Gemini review
│       ├── trending-analysis/        # Gemini → score + sugerencias + hook
│       ├── visual-caption/           # Gemini multimodal → caption visual
│       └── video/transcribe|analyze|thumbnail
├── remotion/
│   ├── SlideComposition.tsx          # Slide con themeId + brandKit
│   └── video/VideoComposition.tsx
├── lib/
│   ├── themes.ts                     # 5 temas: allaideas/dark/light/bold/minimal
│   ├── types.ts                      # PostForm + BrandKit + SlideWithStatus
│   ├── gemini.ts                     # generateJSON + generateText + generateWithImages
│   └── slide-html.ts                 # HTML para Puppeteer (themeId + brandKit)
data/
└── history.json                      # Historial local (máx 200 entradas)
```

---

## Variables de entorno requeridas

```env
GEMINI_API_KEY=      # Google AI Studio
UNSPLASH_ACCESS_KEY= # Unsplash Developers
GROQ_API_KEY=        # Groq Console para Whisper API
```
