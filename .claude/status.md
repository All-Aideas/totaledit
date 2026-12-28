# Status — Total Edit

Historial de sesiones de desarrollo. Actualizar con `/te-docs` al cerrar cada sesion.

---

## Sesión 2026-12-28 — Vuelve la búsqueda, más grande: 3D, zoom, GIF y bot (Claude con ChatGPT Astra)

**Qué pasó:** la sesión del 27/12 les dio prioridad a las tarjetas dibujadas y casi no aparecían videos buscados. Error de Claude. La búsqueda nunca se borró, pero quedaba tapada.

**Qué se hizo:** `busqueda.ts`, `mezcla.ts`, `movimiento.ts`, `escena3d.ts`, `asistente.ts`, `media-local.ts`, `historial.ts`, `Escena3D.tsx`, `AsistentePanel.tsx`, `HerramientasSegmento.tsx`, rutas `buscar` y `asistente`.

**Qué aportó ChatGPT:** ids fijos por segmento, bajar los archivos antes de exportar, duplicar y dividir, memoria de los últimos pedidos, escenas de embeddings, documentos y producción, y órdenes dictadas con errores para las pruebas.

**Pruebas:** `npm run qa:logica` (56) y `npm run qa:editor` (16), más un export real de 21 s.

**Pendiente**
- [ ] Probar en la compu de César con sus claves: Pexels, Unsplash y Gemini reales.
- [ ] Medir cuánto tarda un export con 3D en su placa.

---

## Sesión 2026-12-28 (noche) — 16 efectos de imagen (Claude)

- César pidió 12 efectos y después 6 más; dos repetidos (reflejos planares, brillo emisivo): 16 en total.
- `src/lib/acabado.ts`, `src/remotion/video/acabado3d.ts`, `src/components/AcabadoPanel.tsx`, operación `acabado` del bot.
- Comprobado: apagar cada uno cambia la imagen, el mismo cuadro da la misma imagen, el video no titila.

## Sesión 2026-12-27 — Edición recomendada, explicadores y diseño "aire" (Claude, debatido con ChatGPT Astra)

**De dónde salió:** se miraron los videos publicados en TikTok @all.aideas. El primer cuadro del panel de arriba salía vacío (portada), el texto de arriba repetía la voz sin explicar, los subtítulos caían sobre la frente y se cortaban a mitad de idea.

**Qué aportó cada uno**
- 🟠 Claude: portada desde el cuadro 0, explicadores dibujados por código, diseño aire, edición recomendada.
- 🟢 Astra: detectar la cara para no taparla, empezar con pocas plantillas, subtítulos por sentido y no por cantidad fija, control previo, versiones cortas, vetos del motor local.
- Quedó afuera por ahora: barra de progreso, transiciones y sonidos (los dos coinciden en que son secundarios).

**Arreglos que aparecieron en el camino**
- Montserrat se bajaba de Google en cada render; ahora va en `public/fuentes`.
- El efecto zoom latía una vez por segundo; ahora entra, se queda y sale.
- En pantalla dividida el encuadre fijo cortaba la boca; ahora se centra con la cara detectada.
- Re-analizar con archivos extra borraba los visuales del panel.
- 5 commits de septiembre y noviembre no estaban en GitHub.

**Pruebas:** `npm run qa:logica` y `npm run qa:editor`.

**Pendiente**
- [ ] Probar con las keys reales qué propone Gemini como explicador (acá se probó con las APIs simuladas).
- [ ] Comparar vistas de los próximos videos contra los 400 a 700 de antes.

---

## Sesión 2026-06-10 (2) — Filtros de color por sección + Ken Burns controlable

**Filtros de color por panel:**
- Nuevo tipo `ColorFilter` en `src/lib/video-types.ts`: `none | bw | sepia | vintage | cool | warm | vivid | muted | noir`.
- `VideoForm.topFilter` y `VideoForm.bottomFilter` (default `none`). En split, cada panel usa el suyo; en single el video usa `bottomFilter`.
- En `VideoComposition.tsx`: helper `colorFilterCss(filter)` → cadena CSS `filter`, y `combineFilters(...)` que junta el efecto temporal `bw` con el filtro persistente del panel (evita `filter:""`). Aplicado en `TopPanelDynamic` (prop `colorFilter`), `BottomPanelSpeaker` (prop `colorFilter`) y `SingleLayout` (usa `form.bottomFilter`).

**Ken Burns controlable** (ya existía always-on, ahora con control):
- `VideoForm.kenBurns` (default `true`) y `kenBurnsIntensity` (1.02-1.25, default 1.08).
- `kenBurnsTransform(localFrame, durationFrames, dirIdx, intensity)` parametriza el zoom máximo (`z`) y el paneo proporcional. Si `kenBurns === false`, `TopPanelDynamic` no aplica transform (imagen fija).

**UI** (`src/app/video/new/page.tsx`, después de la sección de Encuadre): bloque "Filtros de color" con chips por panel (arriba/abajo), y bloque "Animación de imágenes (Ken Burns)" con toggle + slider de intensidad (que aparece solo si está activado).

**Verificación:** `tsc --noEmit` OK; controles renderizan en `/video/new`; toggle Ken Burns alterna estado OK; sin errores de consola.

**Nota producto:** el video generado con IA (Veo) quedó pendiente como fase 3 (costo/latencia por segundo).

---

## Sesión 2026-06-10 — Efecto Split-screen (speaker fullscreen + subtítulos en proporción)

**Problema:** El toggle "🔀 Split-screen" en efectos visuales era un toggle muerto — `useActiveEffects` solo manejaba `bw` y `zoom`, y Gemini emite `splitScreenAt[]` (timestamps) en vez de entradas `effects[type=splitscreen]`, así que nunca se renderizaba nada.

**Solución (en `src/remotion/video/VideoComposition.tsx`):**
- `SplitLayout` acepta prop `fsProgress` (0→1). El panel inferior (speaker) crece de la mitad inferior a pantalla completa: `speakerTop = 50 - fsProgress*50`, `speakerHeight = 50 + fsProgress*50`, con `zIndex:6` para cubrir el top panel; el divider se desvanece (`opacity: 1 - fsProgress`).
- En el componente principal `VideoComposition` se computa `fsProgress` con fade de ~0.3s. Las ventanas de fullscreen se derivan de DOS fuentes: `analysis.effects[type=splitscreen]` (start/end) Y `analysis.splitScreenAt[]` (timestamps puntuales → ventana de `FS_WINDOW = 2.5s` c/u). Solo aplica si el form tiene tildado `splitscreen` y `layout === "split"`.
- **Subtítulos suben en proporción:** el panel speaker ocupa 50%→100% de pantalla, así que la posición relativa del subtítulo dentro del panel es `(baseY-50)/50`; en fullscreen el mismo relativo da `fsTargetY = (baseY-50)*2`. Se interpola `effectiveSubY = baseY + (fsTargetY-baseY)*fsProgress` y se pasa a los layers de subtítulo con `position="custom"` cuando `fsProgress > 0`.

**Verificación:** `tsc --noEmit` OK.

---

## Sesión 2026-05-04 — Sprint 8: Editor de posts ampliado (sin emoji + sliders + IA imágenes)

**Task 1 — Toggle "Generar sin emoji":**
- `PostForm.noEmoji?: boolean` en `src/lib/types.ts`
- `buildPostPrompt` (en `src/lib/prompts.ts`) omite el campo `emoji` del JSON esperado y agrega instrucción explícita "NO incluyas emojis" cuando `noEmoji=true`
- `/api/generate-post` valida con Zod + strip defensivo de emojis (regex Unicode 1F000-1FFFF / 2600-26FF / 2700-27BF / FE00-FEFF / 1F1E6-1F1FF) en title/body/highlight/caption/improvedText/hashtags
- `SlideComposition` recibe prop `noEmoji` y oculta el bloque emoji
- UI: nuevo `Field "Estilo de copy"` en `/post/new` con toggle estilo Brand Kit (naranja activado, gris desactivado)

**Task 2 — Slider tamaño de letra (`fontScale` 0.6–1.4):**
- State en `post/new/page.tsx` + paso por `inputProps` al Player
- `SlideComposition` multiplica todos los font-sizes (title, body, emoji, stat highlight) por `fontScale`

**Task 3 — Slider porcentaje de imagen (`imagePercent` 10–100):**
- State en `post/new/page.tsx` + paso por `inputProps`
- `SlideComposition` aplica `opacity: imagePercent / 100` a la imagen de fondo (`<Img>`)
- Thumbnails inferiores también respetan la opacidad

**Task 4 — Generación IA de imágenes en posts:**
- Botón `✨ Generar con IA` por slide y `Generar IA todos` para batch sobre `/api/image/ai` (`gemini-2.5-flash-image:generateContent` + `responseModalities: ["IMAGE", "TEXT"]`)
- Prompt sale de `slidePrompts[i] || imageQuery || title`
- Respuesta data:image/...;base64,... se setea en `slide.imageUrl` con history para deshacer (`↶`)

**Notion:** 4 tareas creadas como "Listo" (Sección Feature 1, Prioridad 🟡 Media):
- `356b7116-b2f0-8124-9c1e-fc2ca5e6cd00` — Toggle 'sin emoji'
- `356b7116-b2f0-81a7-b1b7-d435dbd3784c` — Slider tamaño de letra
- `356b7116-b2f0-819d-85f2-e506b172d579` — Slider porcentaje de imagen
- `356b7116-b2f0-8118-b372-c4d34ed102b6` — Integración Gemini para imágenes

**Verificación:** API `POST /api/generate-post` con `noEmoji:true` → `allClean:true` (0 emojis en slides/caption/hashtags/improvedText). Sliders responden en vivo.

**Commits Sprint 8:** `5f958ad` (feat toggle sin emoji + skill /setup-perms) — pusheado a `master`.

**Permisos:** `.claude/settings.local.json` creado con auto-allow para Bash/Read/Edit/Write/Preview/Notion en TotalEdit. Skill global `/setup-perms` en `~/.claude/commands/setup-perms.md`.

---

## Sesión 2026-05-05 — Sprint 8 fixes + overlay gradient

**Fix 1 — Zod v4 bug (`route.ts:52`):**
- `e.errors[0].message` → `e.issues[0].message` — evitaba 500 silencioso con body vacío en cualquier error de validación.

**Fix 2 — Emoji regex incompleta (`route.ts:36`):**
- Agregados rangos `U+2300-23FF` (⏰⏳) y `U+2B00-2BFF` (⬆⬇) que antes cuelaban aunque `noEmoji=true`.

**Fix 3 — Stale closure en toggle noEmoji (`page.tsx`):**
- `setForm({...form, noEmoji:...})` → `setForm(prev => ({...prev, noEmoji:...}))` — evita race condition en renders rápidos.

**Fix 4 — Sliders no persistían en sessionStorage (`page.tsx`):**
- `fontScale` e `imagePercent` ya se guardaban en el JSON pero no en el array de deps del `useEffect` → no disparaban el save.
- Corregido: ambos agregados a deps + restore al montar.

**Feature — Overlay gradient configurable:**
- `SlideComposition`: overlay sólido reemplazado por `linear-gradient` con 3 props nuevas: `overlayOpacity` (0-100), `overlayAngle` (0-360), `overlayColor` (hex|undefined=tema/brandkit).
- `page.tsx`: 2da fila de controles bajo los sliders: slider Overlay %, slider Ángulo °, toggle Tema/Custom + color picker nativo.
- Persist completo en sessionStorage (save + restore + deps corregidas).

**Commits:** `40d56d1` (fix 4 bugs), `34d753d` (feat overlay gradient) — ambos pusheados a `master`.

---

## Sesion 2026-05-03 — Sprint 7: Logo visible + Paleta custom

**Task 1 — Logo siempre visible + localStorage:**
- Logo movido de intro/outro (condicional) a seccion "Marca y paleta" (siempre visible)
- `brandLogoUrl` como campo unificado — `VideoComposition` usa `brandLogoUrl ?? introLogoUrl`
- Persiste en `localStorage` clave `te_brand_logo`; se recarga al montar con `useEffect`

**Task 2 — Paleta personalizada:**
- `ColorPalette` += `"custom"`, `CustomPaletteColors` interface en `video-types.ts`
- 3 `<input type="color">` (primary, primaryDark, navy) visibles si `palette === "custom"`
- Paleta persiste en `localStorage` clave `te_custom_palette` (JSON)
- `setForm` persiste `brandLogoUrl` y `customPalette` automaticamente

**Commit:** `0b6eda4` — Notion: Listo

---

## Sesión — 2026-05-02 (cont.) — Sprint 6B: Historial de video + Frame picker + Fix thumbnail IA

### Completado esta sesión

**Task 3 — Historial de exports de video:**
- ✅ `src/lib/video-history.ts` — helper `readVideoHistory / appendVideoHistory / deleteVideoHistory` con lockfile (máx 100 entradas)
- ✅ `src/app/api/video/history/route.ts` — GET / POST / DELETE sobre `data/video-history.json`
- ✅ `src/app/api/video/export/download/route.ts` — guarda entrada al descargar: title, filename, durationSec, format, objective
- ✅ `src/lib/export-jobs.ts` — estado `done` extendido con `title`, `durationSec`, `format`, `objective`
- ✅ `src/app/api/video/export/route.ts` — persiste esos campos al finalizar el render
- ✅ `src/app/history/page.tsx` — sección "🎬 Historial de Videos Exportados" con date, título, filename, duración, formato, objetivo, botón eliminar

**Task 4 — Frame picker + fix thumbnail IA:**
- ✅ `src/app/api/video/thumbnail/route.ts` — migra `imagen-3.0-generate-002:predict` → `gemini-2.5-flash-image:generateContent + responseModalities`; acepta `frameUrl?: string`
- ✅ `src/app/video/new/page.tsx`:
  - `capturedFrameUrl` state + `frameSeekSec` state
  - `<video ref={hiddenVideoRef}>` + `<canvas ref={captureCanvasRef}>` ocultos
  - `captureFrame()` — seek + `canvas.drawImage` → JPEG base64
  - UI: slider de seek + "📸 Capturar frame" + preview 80×45 con badge "✓ Frame en Xs"
  - `handleGenerateThumbnail` pasa `frameUrl: capturedFrameUrl` al API

**Commit:** `5b4b3e2` — pushed a master

---

## Sesión — 2026-05-02 (continuación) — Sprint 6A: Lower third carruseles + Preview sticky + Intro/outro logo + UX re-export

### Completado esta sesión (cont.)

**Intro/outro — logo propio + posición elegible:**
- ✅ `VideoForm.showIntroOutro` → reemplazado por `introOutroMode: "none"|"intro"|"outro"|"both"` + `introLogoUrl?: string`
- ✅ `BrandLogo` — componente compartido: usa `<Img>` si hay logoUrl, sino rombo gradiente All Aideas
- ✅ `IntroLayer` + `OutroLayer` reciben `logoUrl`; si hay logo se muestra centrado sin texto de marca
- ✅ UI: 4 botones (Sin / Solo intro / Solo outro / Intro+outro) + upload logo inline con preview y botón Quitar
- ✅ Logo se lee como DataURL (base64) — no requiere servidor extra

**UX re-exportar sin volver a subir:**
- ✅ Banner verde encima de opciones del form cuando `isReady`: explica que podés cambiar y re-exportar sin re-subir
- ✅ Botón `🎬 Exportar MP4` flotante sticky (position:fixed, bottom-right) visible en cualquier punto del scroll
- ✅ Mini-label arriba del botón flotante: "Cambiá opciones y re-exportá sin volver a subir"
- ✅ Desaparece automáticamente mientras `exportLoading`

**Preview en tiempo real sticky (Tarea 1 Sprint 6A):**
- ✅ Columna derecha del editor de video: `position: sticky; top: 16px; alignSelf: start`
- ✅ El Player ya recibía `form` como inputProps reactivo — ahora se mantiene visible al scrollear el form
- ✅ Cambiás subtítulos, paleta, efectos, chyron, intro/outro → preview se actualiza inmediatamente sin exportar

**Lower third en Feature 1 — carruseles (Tarea 2 Sprint 6A):**
- ✅ `PostForm`: nuevos campos `speakerName?: string` + `speakerHandle?: string` en `src/lib/types.ts`
- ✅ `SlideComposition`: nueva prop `speakerName` + `speakerHandle`; renderiza barra vertical acento + nombre blanco 28px + handle en accentColor 20px; visible solo en slide tipo `hook` (portada) o `index === 0`
- ✅ Player de preview en `/post/new` pasa ambos campos como `inputProps` → live update
- ✅ UI en `/post/new`: 2 inputs antes del botón Generar con tooltips descriptivos

**Commits:**
- `bc1feba` — intro/outro logo propio + posición elegible
- `d365cd6` — UX banner re-exportar + botón flotante sticky
- `8e34fb7` — preview sticky + lower third carruseles

---

## Sesión — 2026-05-02 — Sprint 5: UX tooltips + Captions pro + Audio mixing + fix IA

### Completado esta sesión

**Tooltips no-diseñador (1):**
- ✅ `title=""` en TODOS los botones del form `/video/new`: Objetivo, Formato, Layout, Top strategies, Subtítulos, Posición, Efectos, Paleta, Watermark, Regenerar visuales
- ✅ `STRATEGY_HELP` — textos por estrategia del top panel
- ✅ `PALETTE_HELP` — textos de uso recomendado por paleta (AllAideas / BW / Vibrant / Pastel)
- ✅ Párrafos de ayuda cortos encima de cada sección del form

**Captions estilizados pro / highlighted (2):**
- ✅ `SubtitleStyle` extendido: agrega `"highlighted"` al union type en `video-types.ts`
- ✅ `buildHighlightedPhrases()` — agrupa palabras en frases de ≤6 o hasta puntuación
- ✅ Keyword detectada por score: longitud + no-stopword (lista ES ~60 palabras)
- ✅ `HighlightedSubtitlesLayer` — keyword: fontSize 88 + color paleta + bounce spring + glow; resto: fontSize 56 + uppercase + blanco; frase entra con spring fade+scale
- ✅ UI: opción "🔥 Con palabra clave destacada" en selector de subtítulos con tooltip

**Audio mixing con auto-ducking (3):**
- ✅ `musicFile: File | null` state en page.tsx; `<input type="file" accept="audio/*">` + botón Quitar
- ✅ FormData campo `"music"` → server guarda en tmpDir → servido por tmpServer como URL http
- ✅ `musicUrl?: string` en `VideoCompositionProps`; `<Audio src={musicUrl} loop volume={musicVolume}>` de Remotion
- ✅ Auto-ducking: `MUSIC_BASE = 0.45` silencio → `MUSIC_DUCK = 0.08` cuando `transcription.words` cubre el frame (±0.1s)

**Fix generación de imágenes IA (4):**
- ✅ `imagen-3.0-generate-002` daba 404 (requiere acceso especial no disponible con API key estándar)
- ✅ Migrado a `gemini-2.5-flash-image` vía `generateContent + responseModalities: ["IMAGE","TEXT"]`
- ✅ Verifica `inlineData.data` en las `parts[]` de la respuesta

**Infra:**
- ✅ GitHub PAT renovado (`ghp_...`) y guardado en `~/.git-credentials`
- ✅ Commits pusheados: `2bc2c41` y `65d7591`

---

## Sesión — 2026-04-30 — Sprint 4: Export robusto + edición fina del top panel

### Completado esta sesión

**Async export pipeline (1) — barra de progreso real:**
- ✅ `src/lib/export-jobs.ts` — store in-memory de jobs (`globalThis.__teExportJobs`) que sobrevive HMR; auto-GC > 30 min.
- ✅ `POST /api/video/export` ahora retorna **202 + `{ jobId, filename }`** y corre `runExportJob` en background.
- ✅ `GET /api/video/export/status?jobId=X` — devuelve `{ status, step, progress, message }` para polling cada ~800ms.
- ✅ `GET /api/video/export/download?jobId=X` — streamea el MP4 con `Readable.toWeb()` y dispara cleanup al cerrar.
- ✅ Frontend con polling hasta **30 min**, barra gradient 8px + % + mensaje del step actual.
- ✅ Convención `te-trace`: `step` breadcrumbs + `{ error, step, hint }` + helper `safeJson(res)`.

**Servidor http efímero para Remotion:**
- ✅ `startTmpServer(tmpDir)` levanta `http.createServer` en `127.0.0.1:0` y sirve `input.mp4` + assets extra (Range bytes incluido).
- ✅ Resuelve el error `Can only download URLs starting with http:// or https://` (Remotion rechaza `file://` y `data:`).
- ✅ Cierre del server en `finally` del job, cleanup de tmpDir tras /download.

**Timeouts Remotion bumped:**
- ✅ `selectComposition` y `renderMedia`: `timeoutInMilliseconds: 5 * 60 * 1000` (default era 28s, fallaba con videos pesados por proxy interno de fetch).
- ✅ `onProgress: ({ progress }) => setJobState(jobId, { progress: 0.12 + progress * 0.83 })` — mapea el 0–1 de Remotion al rango visible para el usuario.

**Top visuals con Ken Burns sutil (2):**
- ✅ `kenBurnsTransform(localFrame, durationFrames, directionIdx)` — 4 direcciones rotativas (zoom-in 1.0→1.08, zoom-out 1.08→1.0, pan-left, pan-right).
- ✅ `TopPanelDynamic` aplica wrapper a `Img` para `kind: asset | unsplash | imagen`; rota dirección por `activeIdx`.
- ✅ Movimiento leve, no brusco; combina bien con kinetic typography.
- ❌ Hyperframes descartado — overlap completo con Remotion (HyperFrames es alternativa, no complemento). Kinetic typography da resultados suficientes.

**Editor por-visual del top panel:**
- ✅ Lista de los visuales elegidos por la IA con preview thumbnail (o "Aa" placeholder), frase, badge de tipo (📎 foto / 🌄 Unsplash / 🤖 IA / ✨ texto), rango temporal.
- ✅ Botón **"📎 Reemplazar con mi foto"** — sube como nuevo asset extra y muta `analysis.topVisuals[i].kind = "asset"`.
- ✅ Botón **"✖ Quitar foto (usar texto)"** — muta a `kind: "kinetic"` para que caiga al texto animado.
- ✅ Barra de progreso indeterminada (`@keyframes te-indeterminate`) durante reconfección de visuales (cuando `topVisualsLoading=true`).

**Watermark toggle + paleta de colores (4):**
- ✅ `VideoForm.showWatermark?: boolean` — default `true`. `BrandingLayer` recibe el flag y oculta "ALL AIDEAS" si `false`.
- ✅ `VideoForm.palette?: ColorPalette` — `"allAideas" | "bw" | "vibrant" | "pastel"`.
- ✅ `getPaletteColors(palette)` devuelve `{primary, primaryDark, navy}` y se threadea por toda la composición (subtítulos, divider del split, branding, kinetic typography, asset border).
- ✅ UI en page.tsx: botón watermark + 4 botones paleta con 3 swatches cada uno.

### Archivos tocados
- `src/lib/export-jobs.ts` (NUEVO)
- `src/app/api/video/export/route.ts` (refactor a job pattern + ephemeral http server + timeouts)
- `src/app/api/video/export/status/route.ts` (NUEVO)
- `src/app/api/video/export/download/route.ts` (NUEVO)
- `src/lib/video-types.ts` (+ `ColorPalette`, `showWatermark`, `palette`)
- `src/remotion/video/VideoComposition.tsx` (Ken Burns, palette threading, watermark conditional)
- `src/app/video/new/page.tsx` (polling 30min, progress bar, editor por-visual, palette + watermark UI, regen progress)

---

## Sesión anterior — 2026-04-26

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

## Sesión 2026-05-30 — Fix: edición de transcript se refleja en todas las capas del video

**Bug:** Al corregir el texto de Whisper en el editor de transcript, las correcciones no se reflejaban en el video exportado. El subtítulo pequeño podía verse correcto pero las letras grandes (kinetic typography / HighlightedSubtitlesLayer) mostraban el texto original de Whisper.

**Causa raíz:** El botón "Guardar" del editor sólo actualizaba `transcription.text` (string plano). El video usa dos fuentes de texto:
1. `transcription.words[]` → `SubtitlesLayer` y `HighlightedSubtitlesLayer`
2. `analysis.topVisuals[i].text` → `KineticTypography` en el panel superior

**Fix aplicado en `src/app/video/new/page.tsx` línea ~1747:**
- Al guardar, se remap de `transcription.words[]` usando proporción de índice (preserva timestamps originales)
- Se recalcula `analysis.topVisuals[i].text` para cada visual: filtra palabras del nuevo array `mapped` que caen dentro del rango `[atSec, atSec + durationSec]` y las une como string
- Resultado: ambas capas (`HighlightedSubtitlesLayer` + `KineticTypography`) muestran el texto corregido en el export

**Commit:** `8349d6e` — pusheado a `master`

---

## Sesión 2026-06-09 — Feature: video clips en panel superior + trim de clip

**Features agregadas en `src/app/video/new/page.tsx`, `video-types.ts` y `VideoComposition.tsx`:**

**1 — Video como visual del panel superior:**
- El botón "📎 Reemplazar con mi foto" renombrado a "📎 Foto o video"
- `replaceTopVisualWithUpload` ahora es async: detecta duración real del clip con un `<video>` element (`onloadedmetadata`) antes de guardar
- Preview thumbnail en editor por-visual muestra `<video>` para videos, `<img>` para fotos
- Badge del visual muestra "🎞 Video subido" o "📎 Foto subida" según el tipo

**2 — Trim del clip (offset de inicio):**
- Nuevo campo `clipOffsetSec?: number` en `TopVisual` (video-types.ts)
- Nuevo handler `setVisualClipOffset(visualIdx, offsetSec)` en page.tsx
- UI de trim: aparece solo cuando el visual es un video con duración conocida
  - Slider `0 → clipDuration - 1` con step 0.5s
  - Label "✂️ Trim — empezar en Xs · clip: Xs total"
  - Label secundario "Se reproducirán Xs del clip (el slot dura Xs)"
- `VideoComposition.tsx`: `OffthreadVideo` del panel superior recibe `startFrom={Math.round((active.clipOffsetSec ?? 0) * fps)}`
- `extraAssets` map extendido a `{ url, kind, durationSec? }` — se pasa al Player y al export

**Commit:** `667b524` — pusheado a `master`

---

## Sesión 2026-06-09 (cont.) — Encuadre independiente del panel superior

**Feature:** Antes el encuadre X/Y (`videoPosX`/`videoPosY`) solo aplicaba al panel inferior (speaker). Ahora hay encuadre independiente para el panel superior (imágenes/videos del top).

**Cambios:**
- `video-types.ts`: `VideoForm` += `topPosX?` / `topPosY?` (default 50/50, centro)
- `VideoComposition.tsx`: `TopPanelDynamic` recibe `posX`/`posY` y aplica `objectPosition: ${posX}% ${posY}%` a las 3 fuentes visuales del top (asset image, asset video, unsplash/imagen). `SplitLayout` pasa `form.topPosX`/`form.topPosY`
- `page.tsx`: sección "Encuadre del video" dividida en dos sub-bloques con sliders X/Y + reset independientes:
  - ⬆️ Encuadre parte de arriba (imágenes/videos) → `topPosX`/`topPosY`
  - ⬇️ Encuadre parte de abajo (cara del speaker) → `videoPosX`/`videoPosY`

**Commit:** ver hash abajo — pusheado a `master`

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
