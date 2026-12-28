# CLAUDE.md — Total Edit

Instrucciones que Claude Code lee automáticamente al abrir este proyecto.

---

## 🚨 Regla crítica: manual de usuario siempre actualizado

**Si hacés cualquier cambio user-facing, AUTOMÁTICAMENTE ejecutá `/te-manual` antes de cerrar la sesión.** No esperes a que el usuario te lo pida.

### Qué cuenta como cambio user-facing
- Botón nuevo, label cambiado, flujo distinto
- Variable de entorno nueva requerida
- Mensaje de stage / progress nuevo
- Error nuevo que el usuario puede ver
- Comando o atajo nuevo
- Paso adicional en el setup

### Qué NO cuenta (no necesita /te-manual)
- Refactor interno sin cambio visible
- Optimización de performance
- Tipos TypeScript / tests
- Logs internos / refactor de archivos

### Qué actualizar (siempre los dos lugares)
1. **Panel `<details>` "📖 Cómo usar"** en `src/app/video/new/page.tsx` (y `src/app/post/new/page.tsx` si tiene panel)
2. **`docs/manual-usuario.md`**

Si no actualizás el panel del front, el usuario no ve cómo usar lo nuevo y queda dependiendo del dev. Eso es bug, no feature.

---

## 📍 Acceso a la guía desde el front
- Header de `/` → botón naranja **📖 Guía** → lleva a `/video/new#guia-uso`
- Header de `/post/new` → mismo botón
- Header de `/video/new` → botón que abre y scrollea al panel
- Anchor `#guia-uso` auto-abre el `<details>` (efecto `useEffect` con `hashchange` listener)

Cualquier página nueva user-facing **debe incluir** un link a `/video/new#guia-uso` en su header.

---

## 🛠 Stack rápido
- Next.js 15 + TypeScript + App Router
- Tailwind + estilos inline con `BRAND` constants (`src/lib/brand.ts`)
- Remotion `@remotion/player` (preview) + `@remotion/bundler` + `@remotion/renderer` (export MP4 server-side) + `@remotion/gif` (GIFs animados)
- Recorte in/out en `src/lib/video-trim.ts` — funciones puras compartidas por preview y export. **Si tocás timestamps, correr `npm run qa`**: tiene 15 casos sobre esto
- **IA de texto: Claude** (`src/lib/ia.ts`, modelo `CLAUDE_MODEL` o `claude-opus-5-5`). Si no hay `ANTHROPIC_API_KEY` o Claude falla, cae a Gemini `3.8-flash` → `3.6-flash` → `flash-latest` → `3.5-flash-lite` (`src/lib/gemini.ts`). **Las rutas importan `generateJSON` de `@/lib/ia`, nunca de `@/lib/gemini`**
- Imágenes IA: `generateImage()` en `src/lib/gemini.ts` (chain `3.1-flash-image` → `2.5-flash-image`) — **requiere facturación**
- Whisper en Groq API para transcripción de video ultra rápida (extrae audio localmente con ffmpeg)
- JSON local en `data/` (`history.json`, `brandkits.json`)

---

## 📋 Skills

| Skill | Cuándo |
|---|---|
| `/te` | Inicio de cada sesión |
| `/te-push` | Commit rápido sin Notion |
| `/te-qa` | Push + marcar tarea en Notion como QA |
| `/te-done` | Marcar tarea como Listo en Notion |
| `/te-docs` | Cierre de sesión: actualiza README + status + manual + Notion |
| `/te-manual` | **Auto-ejecutar tras cualquier cambio user-facing** (regla crítica de arriba) |

---

## 🔌 Variables de entorno (`.env.local`)

```env
ANTHROPIC_API_KEY=   # IA de texto (Claude) + búsqueda de material oficial
CLAUDE_MODEL=        # opcional — vacío = claude-opus-5-5
GEMINI_API_KEY=      # opcional con Claude: respaldo de texto + imágenes IA
UNSPLASH_ACCESS_KEY=
GROQ_API_KEY=
PEXELS_API_KEY=      # opcional — videos de stock del panel superior
PIXABAY_API_KEY=     # opcional — respaldo de Pexels para videos de stock
REMOTION_GL=         # opcional — motor WebGL del export con 3D; vacío = angle
REMOTION_CONCURRENCY= # opcional — sólo para experimentar; vacío = default de Remotion
```

`GROQ_API_KEY` es necesaria para la transcripción de video con Whisper.
`PEXELS_API_KEY` y `PIXABAY_API_KEY` son opcionales y **no requieren facturación** (a diferencia de
las imágenes de Gemini). `intentarStock()` prueba Pexels primero (mejor catálogo vertical) y cae a
Pixabay si Pexels no trae clip; sin ninguna de las dos, la estrategia 🎬 queda apagada y el resto
funciona igual. Pixabay exige cachear cada búsqueda 24h (`pixabayCache`) — no lo saques.

## 🏢 Material oficial (`src/lib/media-oficial.ts`)

Estrategia "oficial": para algo NOMBRADO (producto, modelo de IA, app, lanzamiento), Claude con
`web_search_20260209` sólo elige la página oficial (devuelve URLs, es barato); después esta máquina baja
el HTML y saca lo que la página declara: video (og:video, `<video>`, URLs .mp4) → GIF → og:image.
La lectura del HTML (`candidatosEnHtml`, en `red.ts`) es pura y no usa IA a propósito.
- El HTML minificado escribe atributos SIN comillas (`property=og:image`, pasó con deepmind.google):
  el parser de atributos tiene que aceptarlos. `npm run qa` tiene el caso.
- Todo lo bajado pasa por `urlPublica()` (bloquea destinos internos, también después de un redirect).
- Tope `MAX_OFICIAL=6` por video y timeout de segmento de 75s: cada búsqueda cuesta saldo de Claude.
- YouTube no sirve (no es un archivo). Si no hay nada, cae a imagen IA, nunca a stock.

## ✂️ Quitar silencios y muletillas (jump cuts)

`calcularCortes()` (en `video-trim.ts`) deriva los cortes de la transcripción + el form — no se
guardan. Usa tres fuentes: huecos entre palabras de Whisper, muletillas transcriptas (`MULETILLAS`,
sólo sonidos puros: nunca "este", "bueno", "o sea") y **silencios medidos en el audio**
(`transcription.silencios`, de `src/lib/silencios.ts`: loudnorm → umbral adaptativo → silencedetect).
Lo del audio no es opcional: Whisper estira palabras por encima de las pausas y, sin eso, una pausa
real de 0,94s quedaba sin cortar.

Se aplica **después** de `applyTrim` (`cortesEnVentana` → `aplicarCortes`). En la composición, el
video y el audio del speaker se arman con `<PorTramos>`: un `<Sequence>` por tramo conservado, con
frames encadenados (el fin de uno es el inicio del siguiente) para que el redondeo nunca deje un frame
negro. Sin cortes, `PorTramos` renderiza un solo elemento, igual que antes.

**Reglas que rompen cosas si se olvidan:**
- `getDuracionFinal()` tiene que recibir la transcripción con `silencios`, en `Root.tsx` y en el
  preview. Si le pasás menos datos que a la composición, la duración no coincide con los cortes.
- Si agregás otra cosa con tiempos a `VideoAnalysis`/`VideoForm`, remapeala en `aplicarCortes` con
  `mapearTiempo`, igual que en `applyTrim`.
- Los cortes hacen saltar `<OffthreadVideo>` a otros puntos del original y presionan su caché: el
  export reintenta solo con concurrencia 4 si aparece "No frame found at position" (paso
  `remotion_render_retry`). Pasó de forma intermitente con un video de celular de 17 Mbps.

## 🖼 Pantalla por segmento (`TopVisual.pantalla`)

`"dividida" | "visual" | "cara"`, o sin valor = como el resto. La decisión es pura y vive en
`video-trim.ts`: `layoutEn()` (el pedido del segmento le gana al layout general y a los tramos en
off) y `progresoPantalla()` (0→1 con la rampa ADENTRO de la ventana y fundiendo segmentos seguidos
del mismo modo). En split, "visual" y "cara" no cambian de layout: se animan dentro de `SplitLayout`
con `visualProgress` / `fsProgress`. Si movés la rampa afuera de la ventana, un "visual" pegado a un
"cara" anima las dos cosas a la vez — `npm run qa` tiene el check.

Subtítulos en posición "custom": `subtituloYpx()` pasa el % del ALTO a píxeles. Nunca vuelvas a
`paddingTop: "${y}%"`: en CSS ese % es del ANCHO, y en vertical "80%" caía al 45% de la pantalla.

## 🏷️ Flags de error: cada falla dice dónde pasó

Cada ruta anota su etapa antes de arrancarla (`paso` / `step`) y la devuelve en el error junto con
`funcion`. Los `throw` de helpers llevan el nombre de la función entre corchetes
(`[detectarSilencios] ...`). El front concatena `funcion → paso` en la traza. Si agregás una ruta
o un helper que puede fallar, seguí el mismo patrón: sin flag, un error es "algo falló en algún lado".

## 🎯 El panel superior lo decide una IA, no un round-robin

`segment-visuals` **no reparte estrategias por posición**. Una sola llamada a Gemini (`orquestar()`)
recibe la transcripción completa, el material del usuario con nombres de archivo y el objetivo, y
devuelve por segmento: `tratamiento`, `assetId`, `importancia` y `razon`.

Si agregás una fuente nueva, sumala al prompt de `orquestar()` con **el criterio de cuándo usarla** —
no alcanza con habilitarla en el pool. Y respetá que `importancia` llega hasta `KineticTypography`
para variar el tamaño de la tipografía.

**Regla de contenido específico vs. genérico:** un tema puntual o técnico (un modelo científico, un
proceso industrial, una persona nombrada) NUNCA va a `stock`/`unsplash` — un banco de fotos no tiene
eso y devuelve cualquier cosa con una etiqueta parecida (pasó de verdad: un video sobre el modelo de
Kuramoto trajo una pareja besándose). Ante la duda, `orquestar()` tiene que preferir `imagen`: generar
siempre da algo relacionado, buscar no.

## 🔎 Buscar es la base; lo dibujado es el condimento

Pedido explícito de César (28/12/2026): **no achicar el scope**. El 27/12 los explicadores quedaron con
prioridad sobre la búsqueda y desaparecieron los videos. `mezclar()` (`src/lib/mezcla.ts`) garantiza que
más de la mitad de los segmentos sean material buscado, con techo para 3D, tarjetas y texto. No subas esos
techos ni saques fuentes sin preguntarle. Si la IA falla, `consultaLocal()` arma las búsquedas: nunca más
un video entero en texto.

- Los bancos viven en `src/lib/busqueda.ts` (Pexels, Pixabay, Unsplash, Wikimedia). Lo usan la generación,
  el buscador de cada segmento y el bot.
- Wikimedia exige todas las palabras y se satura con búsquedas simultáneas: `buscarWikimedia` acorta la consulta
  si vuelve vacía y hay una fila de a dos. No la saques.
- `carrera()` (`gemini.ts`): si un modelo no contesta en 6 s arranca el siguiente en paralelo y gana el primero.
- Wikimedia no pide clave. `leerCommons()` descarta licencias NC/ND; **el crédito tiene que verse**.
- El export baja todo antes de renderizar (`media-local.ts`); un link caído deja ese segmento en texto.

## 🎤 Bot del editor (`src/lib/asistente.ts`)

Orden → `entenderLocal()` (gratis) → si no entiende, IA → `validarOps()` → `aplicarOps()`. Puras y con pruebas.
- La lista de operaciones es CERRADA y **nunca se ejecuta código que venga de una IA**.
- Los números se resuelven a `TopVisual.id` antes de aplicar. Todo segmento nuevo necesita `id` (`conIds`).
- `entenderLocal` devuelve null ante la duda: hacer la mitad es peor que preguntarle a la IA.
- Para sumar una operación: tipo `Op`, `validarOps`, `aplicarOps`, `promptBot` y un caso en `qa-mezcla.mjs`.
- `useHistorial` cubre TODO cambio de visuales y form, no sólo el bot.

## ✨ Efectos de imagen (`acabado.ts` + `acabado3d.ts`)

- `form.acabado`: 16 niveles de 0 a 2; lo que falta vale 1. `lib/acabado.ts` es puro; `acabado3d.ts` dibuja.
- **Nada de azar.** `GTAOPass` de three trae ruido con `Math.random()`: se reemplaza por `ruidoFijo()`. Si no, titila,
  porque el export reparte los cuadros entre varios Chrome.
- Los halos y el polvo se esconden al calcular la oclusión: si no, dejan recuadros negros.
- El material lleva `key={fin.clave}`: prender o apagar un mapa obliga a armarlo de nuevo.
- Al subir el brillo, mirar la plantilla `embeddings`: si los grupos dejan de distinguirse por color, está pasado.
- En lo filmado, `FiltroCine` (SVG). Nunca en `wiki` ni GIF: ahí el color es dato. Nunca en la cara.
- Con 3D y efectos el export usa 4 Chrome y no 8: cada uno guarda sus capas en la placa de video.
- Efecto nuevo: `EFECTOS`, `NOMBRE_EFECTO`, `DICHOS`, el dibujo y comprobar que apagarlo cambia la imagen.

## 🧊 3D y movimiento

- `escena3d.ts` es puro y declarativo; `Escena3D.tsx` sólo dibuja. Todo sale del cuadro: nada de `Math.random()`.
- WebGL en el export necesita `gl: "angle"`; se prende sólo si hay 3D (`GL_3D`).
- `movimiento.ts`: en una transición conviven dos visuales. Al terminar, el que entra queda exacto.

## 🧩 Explicadores: ante la duda, no se pone tarjeta

`src/lib/explicadores.ts` lee la transcripción y detecta qué se puede dibujar. Una tarjeta equivocada es
peor que ver la cara, así que los vetos (negación, hipótesis, frases vagas, cifra sin unidad) no se
aflojan para que "aparezcan más". Lo que propone una IA pasa SIEMPRE por `validarExplicador()`.
Nombrar un tema no alcanza: "Kuramoto" solo no dispara nada, tiene que estar explicado.

- **Portada:** el cuadro 0 es la miniatura en redes. Ninguna animación de entrada puede arrancar en
  opacidad 0 si el visual abre el video (`arrancaLleno`).
- **Aire** = pantalla dividida + segmentos `pantalla: "cara"` que pone `dirigirAire()`. No es otro layout.
- `analysis.rostro` va en tiempo del video ORIGINAL; `applyTrim` y `aplicarCortes` lo corren.
- `src/lib/explicadores.ts` y `edicion.ts` los importa Node directo en el QA: imports con `.ts`, sin `@/`.
- Pruebas: `npm run qa:logica` (sin keys ni red) y `npm run qa:editor` (navegador, con las APIs simuladas).

## 🎬 Ritmo de corte: escala con la duración, no es un número fijo

`TARGET_SEC` (4s) define cada cuánto tiene que cambiar algo en pantalla — benchmark de retención de
video corto: "algo cambia cada 3-5s", con edición de alto rendimiento en 1-3s por corte. `maxSegmentsFor(duration)`
calcula el techo de segmentos apuntando a ese ritmo (`SAFETY_MAX_SEGMENTS=60` es sólo una protección
contra casos patológicos, no el objetivo normal).

**Si tocás `buildSegments`, `cubrirHuecos` o el recorte por `maxSegmentsFor`, correr el chequeo
"Ritmo de corte" de `npm run qa`** — verifica que un video de 45s dé ~11 segmentos, no un puñado. Dos
bugs reales que rompieron esto en el pasado:
- `cubrirHuecos` capeaba cada hueco de silencio en 4 partes **sin importar cuánto durara** → un
  silencio de 170s quedaba en 4 segmentos de 42s cada uno.
- El recorte de excedente fusionaba **todos los pares adyacentes de una pasada** (reduce-by-half) en
  vez de fusionar de a un par por vez → pasarse del techo por 1 solo segmento duplicaba la duración de
  cada corte.

## 🌐 Pexels no tiene `sort_by` — el orden del array ES la relevancia

Confirmado en la documentación oficial: `/videos/search` no acepta ordenar por relevancia porque ya
es el default. **Nunca re-ordenes el array de resultados de Pexels por duración ni por ningún otro
campo** — filtrá (por duración, por tipo de archivo) pero conservá el orden que trae la respuesta.
Fue exactamente el bug de la pareja besándose: se reordenaba por duración ascendente antes de elegir,
así que el resultado más corto (pero menos relacionado) le ganaba al más relevante.

## 🔒 Lock + reflow en el editor de segmentos

`TopVisual.locked` fija un segmento: `reflowTopVisuals()` (en `video-trim.ts`) nunca toca su
`atSec`/`durationSec`, y reescala proporcionalmente los segmentos libres alrededor para que sigan
llenando exactamente el hueco que les queda, sin superponerse jamás con uno bloqueado.

Se llama después de: agregar segmento, borrar segmento, bloquear/desbloquear, y editar a mano los
tiempos de un segmento que YA está bloqueado (reubicar el lock). **No** se llama al editar un
segmento libre (sería sorpresivo que mover uno solo mueva a los demás) ni al reordenar con ↑/↓
(ahí el contrato es "viaja el contenido, no los tiempos").

Si el hueco libre es más chico que el piso (`MIN_UNLOCKED_SEC=0.5s`), la función **descarta**
segmentos sobrantes en vez de comprimirlos a cero o dejarlos invadir el siguiente bloqueado — un lock
roto en un caso raro es peor que perder un segmento de relleno.

**El lock también sobrevive a "Regenerar visuales del top"**, no sólo al reflow del editor. El front
manda `lockedVisuals` (los `TopVisual` con `locked: true` del estado actual) en el body de
`POST /api/video/segment-visuals`; el backend usa `liberarVentana()` — el mismo recorte que ya usaba
la ubicación manual de material propio — para sacar de la línea de tiempo cualquier cosa que se pise
con un bloqueado, y lo vuelve a insertar tal cual llegó, sin pasar por `orquestar()` ni por
`resolverSegmento()`. Si agregás una vía nueva para regenerar visuales (no sólo el botón principal),
tiene que mandar `lockedVisuals` también — si no, ese camino le pasa por encima a cualquier cosa que
el usuario haya bloqueado. `npm run qa` tiene el check "Segmentos bloqueados sobreviven Regenerar".

## 🩺 Reporte de errores

Regla: **un fallo silencioso es un bug.** Cuando una estrategia del panel superior no puede cumplir,
`segment-visuals` devuelve `diagnostics[]` con qué se intentó, con qué terminó y el motivo en
castellano; el front lo muestra en un panel plegable. Si agregás una estrategia nueva, sumale el
motivo de fallo — no devuelvas `null` pelado.

Lo mismo para rutas nuevas: devolvé `hint` con la acción concreta, no sólo el error.

---

## 🐛 Bugs frecuentes

| Síntoma | Causa | Fix |
|---|---|---|
| Port 3000 en uso pero no responde | Proceso node zombi | `taskkill //PID <PID> //F`, después `npm run dev` |
| `ENOENT .next/server/app/page.js` — la home 404/500 y el resto anda | Bug del dev server de Next con webpack en Windows: escribe `page_client-reference-manifest.js` pero no `page.js`, aunque el manifiesto lo declare | Resuelto: `npm run dev` usa `--turbopack`. El bundler viejo quedó en `npm run dev:webpack` |
| "GROQ_API_KEY no configurado" | `.env.local` vacío o sin reiniciar | Pegar API Key + reiniciar `npm run dev` |
| Gemini 404 "no longer available to new users" | Google dio de baja el modelo para keys nuevas (sigue listado en `/v1beta/models`) | `npm run qa` dice cuál cayó → actualizar `MODEL_CHAIN` en `src/lib/gemini.ts` |
| Imágenes IA 429 quota | La generación de imágenes no entra en el free tier | Habilitar facturación en el proyecto de Google Cloud. La app degrada sola a Unsplash |
| Unsplash 401 | Pegaste la Secret key en vez de la Access key | Copiar la **Access key** de unsplash.com/oauth/applications |
| "Transcripción falló: Cannot find ffmpeg" | `fluent-ffmpeg` busca el binario en el PATH del sistema | Ya resuelto con `setFfmpegPath(ffmpegInstaller.path)` en `transcribe/route.ts`. No depender del PATH: el binario viene en `@ffmpeg-installer/ffmpeg` |
| Panel superior del video muestra siempre el mismo cartel | `/api/video/segment-visuals` caído → `topVisuals` vacío → fallback a `KineticTypography(title)` | `npm run qa` tiene el check de regresión. Ver `src/app/api/video/segment-visuals/route.ts` |
| "Se traba" generando visuales del panel superior (llegó a tardar 3 min) | Ningún fetch a Gemini/Unsplash/Pexels tenía timeout — un proveedor lento se llevaba puesta toda la request, porque `Promise.all` espera al más lento | Resuelto: timeout de 15-20s por proveedor + techo de 40s por segmento en `resolverSegmento()`. `npm run qa` mide el tiempo real y falla si se acerca a los 70s |
| Video largo (3 min) con muy pocos segmentos, imágenes fijas ~20s | `MAX_SEGMENTS=12` era fijo para cualquier duración, y `cubrirHuecos` capeaba cada hueco de silencio en 4 partes sin importar cuánto durara | Resuelto: `maxSegmentsFor(duration)` escala el techo apuntando a `TARGET_SEC=4`. `npm run qa` tiene el check "Ritmo de corte" |
| El recorte de segmentos duplicaba la duración de cada corte al pasarse del techo por poco | El paso de fusión mergeaba TODOS los pares adyacentes de una pasada (reduce-by-half) en vez de fusionar de a uno | Resuelto: fusiona un par por vez (el de menor duración combinada) y re-chequea después de cada fusión |
| Video de stock sin relación con el tema (ej. trajo contenido random para un tema técnico) | `fetchPexelsVideo` reordenaba los resultados por duración ascendente, descartando el ranking de relevancia que ya trae la API de Pexels | Resuelto: se filtra por duración SIN reordenar; el orden de la API manda. Ver la regla de Pexels arriba |

**Antes de cerrar sesión: `npm run qa`.** Detecta modelos deprecados, keys vencidas y regresiones
de endpoints sin tener que subir un video a mano.
