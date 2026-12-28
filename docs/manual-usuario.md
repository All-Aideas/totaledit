# Manual de Usuario — Total Edit

**Herramienta de All Aideas para crear contenido de redes sociales con IA**
Sin conocimientos técnicos requeridos.

---

## ¿Qué es Total Edit?

Total Edit convierte texto en contenido listo para publicar:
- **Carruseles** de Instagram (imágenes) y **presentaciones** de LinkedIn (PDF)
- **Videos editados** con subtítulos animados y efectos automáticos

---

## Feature 1 — Crear un carrusel a partir de texto

### Paso 1: Abrir la herramienta

1. Abrí el navegador y entrá a `http://localhost:3000`
2. Hacé clic en **"Crear Carrusel"** (o ir a `/post/new`)

---

### Paso 2: Completar el formulario

Vas a ver un formulario con los siguientes campos:

| Campo | Qué poner |
|---|---|
| **Texto** | Pegá el texto que querés convertir (artículo, nota, idea, etc.) |
| **Plataforma** | Elegí Instagram o LinkedIn |
| **Objetivo** | ¿Qué querés lograr? (educar, inspirar, vender, etc.) |
| **Tono** | ¿Cómo querés sonar? (profesional, cercano, motivador) |
| **Cantidad de slides** | Cuántas diapositivas querés (mínimo 3, máximo 15) |
| **Tema visual** | El estilo de color de los slides (ver abajo) |
| **Prompt global** *(opcional)* | Instrucción extra para toda la IA. Ej: "Usá lenguaje inclusivo" o "Enfocate en el público joven" |
| **Estilo de copy → Generar sin emoji** | Toggle. Activado: la IA genera slides y caption en texto plano sin ningún emoji. Útil para tono corporativo / LinkedIn formal. |

#### Temas visuales disponibles

| Tema | Estilo | Cuándo usarlo |
|---|---|---|
| 🟠 **All Aideas** | Naranja oficial (`#FFA800`) + Slate (`#425066`) — paleta del manual de marca | Contenido de marca All Aideas |
| 🟣 **Dark** | Violeta oscuro premium | Contenido tech, nocturno o impactante |
| 🔵 **Light** | Azul cielo limpio | Contenido corporativo o educativo |
| 🟢 **Bold** | Verde esmeralda vibrante | Contenido de salud, sustentabilidad o energía |
| ⚫ **Minimal** | Blanco y negro clásico | Cuando el texto es el protagonista |

El tema afecta la vista previa, el export PNG, el PDF y el PPTX.

---

### Paso 3: Generar

1. Hacé clic en **"Generar Carrusel"**
2. Vas a ver una barra de progreso con 4 etapas:
   - **Valida** → revisa que el texto esté bien
   - **Gemini API** → la IA procesa y arma los slides
   - **Procesa respuesta** → convierte el resultado en slides
   - **Renderiza** → muestra la vista previa
3. Esperá unos segundos — cuando termine, aparece el carrusel en pantalla

> **Si tarda mucho o da error**: la IA tiene picos de demanda. La herramienta prueba automáticamente con otro modelo. Si sigue sin funcionar, esperá 1 minuto y volvé a intentar.

---

### Paso 4: Revisar y editar cada slide

Una vez generado, vas a ver:
- **Preview** del slide activo (grande, a la derecha)
- **Tira de miniaturas** abajo para navegar entre slides
- **Controles por slide** a la izquierda

#### Qué podés hacer con cada slide:

**✓ Aprobar** — el slide está bien, no se va a regenerar
**✏ Marcar** — el slide necesita cambios, se va a regenerar

**Retocar un slide individual:**
1. Escribí una instrucción en el campo de texto debajo del slide. Ej: "Hacé el título más impactante" o "Acortá el texto a 2 líneas"
2. Hacé clic en **↻ Retocar** — solo ese slide se regenera, los demás no cambian

**Cambiar la imagen de fondo:**
- **📷 Nueva Unsplash** → busca una foto real relacionada al tema del slide
- **✨ Generar con IA** → la IA crea una imagen original con Gemini. Podés escribir qué querés que tenga la imagen en el campo "Prompt imagen" antes de hacer clic.
- **Generar IA todos** → genera imagen con IA para todos los slides de una vez (batch).
- **↶ Deshacer** → vuelve a la imagen anterior (guarda historial de las últimas 5 imágenes por slide).

**Sliders de visualización (sobre el preview):**
- **Tamaño letra** (60%–140%) — escala todos los textos del slide en tiempo real (título, cuerpo, emoji, stat). Sirve para ajustar legibilidad cuando el texto es muy largo o muy corto.
- **Imagen** (10%–100%) — controla la opacidad de la imagen de fondo. Bajo = más texto / overlay. Alto = imagen más visible.

**🎙️ Lower third en portada (opcional):**
- Antes del botón "Generar", hay 2 campos: **Nombre** y **Handle o cargo**
- Si los completás, aparece en el primer slide (portada) una barra animada con el nombre en blanco y el handle/cargo en el color del brand kit
- Ejemplo: "Mara López" + "@maralopez · CEO All Aideas"
- El preview del carrusel lo muestra en tiempo real al tipear

**🎨 Brand Kit por cliente:**
- Activá el toggle **"Usar colores de marca propios"** en el formulario
- En el dropdown **"Cargar kit guardado"** aparece **All Aideas ⭐** precargado — hacé clic para cargar sus colores automáticamente
- Para otro cliente: completá nombre, colores primario/secundario y URL del logo, luego hacé clic en **💾 Guardar** para guardarlo para el futuro
- Para eliminar un kit propio, cargalo en el dropdown y hacé clic en 🗑 (All Aideas no se puede eliminar)

**✏ Editar directo:**
- Hacé clic en **"✏ Editar directo"** (botón flotante en la esquina inferior izquierda del preview)
- Se abre un panel oscuro encima del slide con campos para editar **título** y **cuerpo** directamente
- Hacé clic en **"✓ Guardar cambios"** — el slide se actualiza en tiempo real sin llamar a la IA

**Herramientas de IA por slide:**
- **💬 Mejorar copy** → la IA analiza el texto del slide y sugiere una versión mejorada. Aparece con botón "✓ Aplicar" para reemplazar el texto con un clic.
- **🎨 Revisar diseño** (en el toolbar arriba) → la IA revisa todos los slides juntos y da sugerencias de mejora globales.

**Caption visual:**
- En el panel de caption (abajo del carrusel) hay un botón **🖼 Caption visual**
- La IA analiza las imágenes reales de los slides y genera un caption que describe lo que se ve visualmente
- Más específico y natural que el caption generado solo desde el texto
- Podés usar "✓ Usar este" para reemplazar el caption original

---

### Paso 5: Regenerar slides marcados

Si marcaste varios slides como "a mejorar":
1. Hacé clic en **"Regenerar N slides marcados"**
2. Los slides aprobados se mantienen intactos
3. Solo los marcados se regeneran

---

### Paso 6: Revisar hashtags

Debajo del carrusel hay un **panel de hashtags**:

- Cada hashtag tiene un **botón ×** para eliminarlo
- Hacé clic en cualquier hashtag para **copiarlo al portapapeles**
- **📋 Copiar todos** → copia todos los hashtags de una vez
- **🔄 Regenerar** → la IA genera nuevos hashtags basados en el texto y objetivo
- Para agregar uno propio, escribilo en el campo y presioná **Enter** (o el botón +)
  - El # se agrega automáticamente si no lo ponés

---

### Paso 7: Exportar

Cuando estés conforme con todos los slides:

- **📸 PNG (ZIP)** → descarga todas las imágenes en un archivo comprimido. Listo para subir a Instagram.
- **💼 PDF** → descarga un PDF multipágina. Listo para subir a LinkedIn como documento.
- **📊 PPTX** → descarga una presentación de PowerPoint editable. Podés abrirla en PowerPoint o Google Slides para modificar texto y colores.

> La descarga puede tardar 10–30 segundos dependiendo de la cantidad de slides. Mientras descarga aparece un banner azul de progreso.

---

## Feature 2 — Editar un video

### Paso 1: Abrir el editor de video

Lo más fácil: doble clic en **Abrir Total Edit.cmd**, en la carpeta del proyecto. Se abre solo en Chrome. Dejá esa ventana negra abierta mientras lo usás.

1. En `http://localhost:3000`, hacé clic en **"Editar Video"** (o ir a `/video/new`)

---

### Paso 2: Configurar la API (Solo la primera vez)

Antes de subir el video, necesitás configurar la clave de API de Groq (Whisper).

1. Entrá a [console.groq.com](https://console.groq.com) y creá una cuenta.
2. Generá una nueva API Key.
3. Pegá esa API Key en tu archivo `.env.local`:
   `GROQ_API_KEY=tu_api_key_aqui`
4. Reiniciá el servidor (`npm run dev`).

> Groq usa el mismo modelo Whisper que usábamos antes, pero en la nube y es gratis y súper rápido.

---

### Paso 3: Subir el video

1. Arrastrá tu archivo de video al área punteada (o hacé clic para elegir un archivo)
2. Formatos soportados: **MP4, MOV, WebM**
3. Elegí las opciones:
   - **Objetivo**: ¿Para qué es el video? (viral, educativo, promocional)
   - **Tono**: Cómo querés que suene
   - **Formato de exportación**: 9:16 vertical (Reels/TikTok) o 16:9 horizontal (YouTube)
   - **Estilo de subtítulos**: Cómo se ven las palabras animadas
   - **Efectos**: Qué efectos querés activar (zoom, blanco y negro, highlight naranja)

---

> **Va un solo video principal.** Es el que se transcribe y el que marca el ritmo de todo lo demás.
> Si soltás varios de una, el primero queda como principal y **el resto se suman automáticamente
> como material extra** para el panel de arriba — con un cartel que te dice exactamente qué pasó
> con cada uno. Antes se descartaban en silencio.

---

### Paso 3.5 (opcional): Sumar material extra (b-roll)

Antes de procesar podés agregar imágenes y videos cortos para que la IA los intercale en momentos relevantes del video principal:

1. En el bloque **"📎 Material extra (opcional)"**, hacé clic o arrastrá archivos (JPG, PNG, **GIF**, MP4, MOV — hasta 50MB c/u).
   Los **GIF se reproducen animados** en el render, no como imagen fija.

#### Ubicar cada archivo vos mismo (entra / sale)

Cada archivo de la lista tiene dos campos: **entra** y **sale**. Son segundos del **video principal**.

| Archivo | entra | sale | |
|---|---|---|---|
| `drone.mp4` | `0:20` | `0:30` | 10.0s |
| `grafico.mp4` | `1:00` | `1:20` | 20.0s 🔁 en loop |

- Podés escribir `0:20` o `20`, es lo mismo. Enter o salir del campo lo aplica.
- **Lo que escribas manda sobre la IA.** Es una instrucción, no una sugerencia: el archivo va a
  aparecer exactamente en ese tramo, y los visuales que había ahí se corren o se recortan.
- Si dejás los campos **vacíos**, dice *"lo ubica la IA"* y ella elige el mejor momento.
- El orden lo definen los tiempos: el que entra antes va antes. No hace falta numerarlos.
- Si tu clip **dura menos** que el tramo que le diste, aparece **🔁 en loop** y se repite para llenarlo.
- Si ponés una salida menor que la entrada, te avisa en rojo y no lo aplica.

> **Todo el material que subís se usa.** Antes la IA podía descartar un archivo si no encontraba
> relación con lo que decías — por ejemplo si se llamaba `IMG_4471.mp4`. Ahora entran todos: si
> alguno no tiene un momento obvio, va donde menos desentone, y el panel de detalle técnico te dice
> dónde lo puso.
2. Aparecen como miniaturas con botón ✕ para quitar.
3. Por cada asset podés ajustar:
   - **Duración** (1.0–10.0s) — cuánto se ve en pantalla. Por defecto 2.5s.
   - **Modo**:
     - 🟧 **fullscreen**: cubre todo el video por esos segundos (b-roll clásico).
     - 📐 **overlay**: picture-in-picture en la esquina, sin tapar el video.
4. Si ya analizaste el video, hacé clic en **"↻ Re-analizar con estos extras"** para que Gemini decida los mejores momentos.

> Gemini analiza la transcripción + el nombre del archivo (ej: "evidencia-grafico.png" → lo ubica donde se mencionan datos) y decide cuándo aparece cada uno.

---

### Paso 3.5: Entender los botones

> **¿No sabés qué hace cada botón?** Pasá el mouse encima sin hacer clic — aparece un tooltip con una explicación en lenguaje simple. Funciona en todos los controles del formulario: objetivo, formato, layout, estrategias, efectos, paleta, etc.

---

### ✨ Edición recomendada (empezá por acá)

Todo video nuevo arranca con esto puesto. No hay que tocar nada. Si cambiaste opciones y querés volver, tocá **Aplicar**.

| Qué hace | Para qué |
|---|---|
| **Portada con gancho** | El primer cuadro ya muestra el texto. Es la miniatura que toman las redes |
| **Vos abajo, algo siempre arriba** | Más de la mitad son **videos y fotos que salió a buscar** a internet |
| **🔬 Ciencia y técnica** | GIF, simulaciones y esquemas reales de Wikimedia, sin clave |
| **🧊 Animaciones 3D** | Redes neuronales, plantas industriales, moléculas, crecimiento… |
| **🔍 Zoom de una imagen a la otra** | La cámara se mete en una imagen y sale en la siguiente |
| **🧩 Explicadores** | Un dato o unos pasos aparecen dibujados, como mucho 1 de cada 5 veces |
| **💬 Subtítulos por frases** | Hasta dos líneas, quietas, sin tapar la cara |
| **✂️ Sin silencios** | Corta pausas y muletillas |

Todo es gratis. Quedan apagadas las dos fuentes que pueden cobrar: **Imagen IA** y **Material oficial**.

### 🎤 El bot: decile qué cambiar

Está al lado del video. Escribís o tocás el micrófono, y **lo cambia solo**. "Acá" es donde está parado el preview.

| Le decís | Qué hace |
|---|---|
| "poneme un video de camiones acá" | Lo busca, lo pone y te muestra otras opciones |
| "dale, la segunda" | Cambia por la segunda opción |
| "buscá un GIF de Kuramoto en el 3" | Busca en Wikimedia |
| "acá quiero un 3D de una red neuronal" | Pone la animación 3D |
| "inventame un 3D de tanques que se llenan" | La IA arma una escena nueva |
| "más zoom en todas las fotos" | Cambia el movimiento de todas |
| "que el 4 dure 6 segundos" · "borrá el 7" · "mové el 8 al 5" | Reordena sin dejar huecos |
| "el 5 a pantalla completa" · "acá mi cara a pantalla completa" | Cambia la pantalla de ese tramo |
| "sacá los subtítulos" · "sacá los silencios" | Ajustes de todo el video |
| "deshacé" · "volvé atrás los últimos 3 cambios" | Vuelve atrás |

- **↶ Deshacer** sirve para todo, también para lo que cambiaste a mano.
- Las órdenes simples no usan IA. Las libres usan tu clave de Gemini (o Claude).
- El micrófono usa el servicio de voz de Chrome, que es de Google.

### 🔎 Buscar para un segmento

En cada segmento, **🔎 Buscar** abre un buscador: **Videos** (Pexels, Pixabay, Wikimedia), **Fotos** (Unsplash, Wikimedia), **GIF** y **Ciencia** (Wikimedia). Tocás la miniatura que te gusta y listo. **▶ Ver** reproduce desde ahí.

El crédito de Wikimedia aparece chiquito arriba porque la licencia lo pide. No lo tapes. Las que dicen "BY-SA" piden además compartir igual lo que derives de esa imagen: si el video es para un cliente, preferí "CC BY", "CC0" o "Public domain".

### 🔍 Zoom y pasos entre imágenes

- **Tocá la miniatura** en el punto donde querés que se meta el zoom.
- **zoom:** automático, acercar, alejar, recorrer o meterse en un detalle.
- **entra con:** zoom a la otra imagen, cubo 3D, deslizar, fundido o corte.

### ✨ Efectos de imagen

Vienen prendidos. Están en el cuadro **Edición recomendada**, abajo de "Versión corta".

- **Fuerte / Normal / Suave / Sin efectos:** cambia los 16 juntos.
- **Ajustar uno por uno:** un control para cada efecto. En cero queda apagado.
- **Con el bot:** "sacá la niebla", "más reflejo", "sin efectos 3D".

| Dónde | Cuáles |
|---|---|
| Animaciones 3D | Los 16: ruido, normales, rugosidad, oclusión, sombras, subsuperficie, reflejo, cáusticas, luz de borde, niebla, resplandor, ACES, instancias, PBR, luz volumétrica y color |
| Videos y fotos de arriba | Resplandor, tonos ACES y corrección de color |
| Tu cara, los GIF y los esquemas de Wikimedia | Ninguno |

Las partes en 3D tardan más en exportar. Si estás apurado, **Sin efectos**.

### 🧊 Editar una animación 3D

- Cambiás la plantilla, el texto, los colores, el movimiento y la velocidad.
- **Ver código** muestra la escena como texto. La editás y tocás **Aplicar código**. Si algo está mal, te dice qué y no rompe nada.

#### 🧩 Qué tenés que decir para que aparezca una tarjeta

| Tarjeta | Ejemplo hablado |
|---|---|
| Dato | "Si llega a **100 grados centígrados** suena una alarma" |
| Pasos | "**Primero** medís los sensores, **después** buscás el patrón" |
| Comparación | "La **diferencia entre** una alarma fija **y** un aviso anticipado" |
| Definición | "Kuramoto **es un** modelo que explica cómo se sincronizan las cosas" |
| Se sincroniza | "Cada una tiene **su propio ritmo**, pero después **se sincronizan**" |

- Si no está seguro, no pone nada: es preferible verte a vos que mostrar algo equivocado.
- Nunca inventa cifras. Si una IA propone una que no dijiste, se descarta y el panel amarillo dice por qué.
- **Corregir una:** en la lista de segmentos cambiá la plantilla o los textos.
- **Crear una:** en el selector del segmento elegí **🧩 Explicador (dibujado)**.

#### ✨ Aire: cómo grabar

Dejá libre el tercio de arriba del cuadro. La compu ubica tu cara sola, sin subir el video a ningún lado. Si no hay lugar o no te encuentra, la tarjeta sale en pantalla dividida.

#### Versión corta

En videos largos aparecen botones de 30, 60 y 90 segundos con el tramo donde más explicás. **Completo** vuelve al original.

#### Antes de exportar

Arriba del botón Exportar hay una lista: ✓ está bien, ⚠️ conviene mirarlo. Los avisos no frenan el export.

### Paso 4: Procesar

Hacé clic en **"Procesar Video"**. El proceso tiene varias etapas:

| Etapa | Qué pasa |
|---|---|
| **Subiendo** | Se extrae el audio del video |
| **Transcribiendo** | Groq (Whisper) convierte el audio a texto con timestamps por palabra súper rápido |
| **Analizando** | Gemini lee la transcripción y decide dónde poner zoom, B&W, etc. |
| **Listo** | Aparece la vista previa con todos los efectos |

> El proceso puede tomar 1–5 minutos dependiendo de la duración del video.

---

### Paso 5: Revisar la vista previa

Cuando el video esté listo vas a ver:
- **Player de video** con subtítulos animados palabra a palabra
- Los efectos aplicados automáticamente
- El **caption** y **hashtags** generados por la IA

---

### Paso 5.5 (opcional): Corregir el panel superior del split

En el layout **"split"** (default), el video se divide en dos: arriba aparece un visual, abajo tu cara.

> **La IA decide qué va en cada momento — no reparte al azar.**
> Lee la transcripción completa, mira los nombres de los archivos que subiste, y arma una secuencia
> con criterio. Vos activás qué fuentes puede usar; ella elige cuál corresponde en cada segmento.

**Cómo decide:**

| Situación | Qué elige | Por qué |
|---|---|---|
| Subiste `foto-luciernagas.jpg` y hablás de luciérnagas | **Tu foto**, en ese segmento exacto | Tu material vale más que cualquier stock. Cada archivo se usa una sola vez, en su mejor momento |
| Nombrás algo puntual o técnico (el modelo de Kuramoto, un proceso de una planta química, una persona, tu empresa) | **Imagen IA** | Los bancos de stock no tienen eso — buscar algo así puede traer cualquier cosa con una etiqueta parecida. Generarla siempre da algo relacionado |
| Describís acción, movimiento o un lugar **genérico** (gente caminando, una ciudad, un laboratorio común) | **Video de stock** | Eso sí abunda en los bancos de stock reales |
| Conectores: "y bueno", "lo que quiero decirte es" | **Texto animado** | Meterle una foto genérica a esos momentos es ruido. Además da respiro: un video 100% imágenes cansa |

**Ritmo de corte:** apunta a que algo cambie en pantalla **cada 3-4 segundos** — es el rango que mejor
sostiene la atención en video corto. Un video de 20s da unos 5 segmentos; uno de 3 minutos, unos 40-45.
Se recalcula solo según cuánto dure tu video, no es un número fijo.

**Además decide cuánto pesa cada momento.** Los que marca **CLAVE** —la idea central, el dato fuerte,
el cierre— van con **tipografía más grande** y se llevan el mejor material. Los "de paso" pasan discretos.

**El Objetivo cambia el criterio.** No se arma igual un video viral (impacto y ritmo) que uno
educativo (que se entienda el concepto) o uno promocional (credibilidad y cierre).

**Cada segmento te dice 🧠 por qué** eligió lo que eligió. Si no estás de acuerdo, lo cambiás a mano.

Las fuentes que puede usar:

| Icono | Estrategia | Qué muestra |
|---|---|---|
| 📎 | **Asset** | Una de las imágenes/videos extras que subiste |
| 🌄 | **Unsplash** | Foto de stock relacionada al texto del segmento |
| 🎬 | **Stock (Pexels)** | Video de stock relacionado al texto del segmento — requiere `PEXELS_API_KEY` |
| 🤖 | **Imagen IA** | Imagen generada con IA (Gemini) a partir del texto del segmento |
| ✨ | **Kinetic** | Tipografía animada con el texto del segmento |

Las imágenes (📎/🌄/🤖) tienen **Ken Burns sutil** — un zoom o paneo leve que rota dirección por segmento, así no se ven estáticas.

#### Cambiar lo que la IA eligió

Debajo del selector de estrategias, en **"Corregir visuales (N segmentos)"** vas a ver la lista de cada visual con:

- Preview de la imagen (o "Aa" si es texto animado)
- Número de segmento y tipo (ej: `02 · 🌄 Unsplash`)
- **Entra en** / **dura** — dos campos editables para mover el segmento en el tiempo
- **Texto del segmento** — lo que se muestra si queda en modo texto animado
- Botón **"📎 Foto, GIF o video"** — subí tu propio archivo y queda como asset extra del render
- Botón **"✖ Quitar (usar texto)"** — vuelve a tipografía animada
- Botón **"🗑 Borrar segmento"** — lo elimina de la lista

Mientras se reconfeccionan los visuales (al regenerar o tocar estrategias) vas a ver una **barra animada** indicando que está procesando.

#### Cambiar UN segmento sin rehacer todo

Cada segmento tiene un desplegable **"cambiar a"**:

| Opción | Qué hace |
|---|---|
| 🎬 **Buscar VIDEO en internet** | Sale a buscar un clip en Pexels según lo que decís en ese segmento |
| 🌄 **Buscar FOTO en internet** | Busca una foto real en Unsplash |
| 🤖 **Generar imagen con IA** | Crea una imagen nueva. La única que puede ilustrar algo específico |
| ✨ **Texto animado** | La frase en pantalla, sin imagen |
| 📎 **Usar MI archivo subido** | Uno de los que cargaste en Material extra (aparece solo si subiste alguno) |

Elegís una y **solo ese segmento se rehace**. El resto del video queda intacto: no perdés los
tiempos, ni los textos, ni los ajustes que hiciste en los demás.

> Sirve justo para el caso típico: la IA te puso texto animado en un momento donde vos querés una
> imagen, o al revés. Antes había que regenerar todo y empezar de cero.

#### Cambiar el orden

Los botones **↑** y **↓** intercambian este segmento con el de al lado.

Lo que viaja es **el contenido**, no los tiempos: si el segundo 10 tenía texto y el 20 una foto, al
mover quedan al revés — foto en el 10, texto en el 20. La línea de tiempo nunca queda con huecos.

Para moverlo lejos —del segmento 43 al 5, por ejemplo— no hace falta clickear ↑ treinta y ocho veces:
al lado de ↑↓ hay un **cuadrito con el número de posición**. Escribís el número de destino y Enter, y
el contenido salta directo ahí (todos los segmentos intermedios se corren un lugar para hacerle sitio,
igual que si lo hubieras movido de a uno).

#### Agregar un segmento propio

El botón **"➕ Agregar segmento"** (arriba a la derecha de la lista) suma un segmento que la IA no propuso.

- Se ubica solo en el **hueco más grande** de la línea de tiempo, así no se pisa con los existentes.
- Nace en modo texto animado; después le cargás foto, GIF o video con **"📎 Foto, GIF o video"**.
- Ajustale **cuándo entra** y **cuánto dura** con los dos campos numéricos.
- La lista **se reordena sola por tiempo**: no importa en qué orden agregues los segmentos.
- Si tenés segmentos **🔒 bloqueados** (ver abajo), quedan quietos y el resto se achica para hacerle lugar al nuevo.

#### 🔒 Bloquear un segmento en su lugar

Cada segmento tiene un botón **🔓 / 🔒 fijo**. Sirve para fijar un segmento de una vez y para siempre,
sin importar qué más hagas después en la lista.

- **Bloqueado**, ese segmento **no cambia** de horario ni de duración pase lo que pase — ni al agregar
  otro segmento, ni al borrar uno vecino, ni al volver a generar los visuales.
- **El resto se reacomoda solo alrededor**: los segmentos libres se estiran o se achican
  proporcionalmente para seguir llenando exactamente el tiempo que les queda, sin superponerse nunca
  con uno bloqueado.
- **Caso de uso típico:** subís 2 videos propios en *Material extra*, les ponés **entra/sale** exactos
  (paso 3.5, tabla de ubicación manual), y los bloqueás con 🔒. A partir de ahí podés agregar tantos
  segmentos nuevos como quieras — esos dos quedan clavados donde los pusiste, y todo lo demás se
  achica alrededor para convivir con ellos.
- Editar **Entra** o **Dura** de un segmento bloqueado **reubica el lock**: el resto se reacomoda a
  partir de la nueva posición, no de la vieja.
- **"Regenerar visuales del top" también respeta el lock.** Ese botón le vuelve a pedir todo a la IA
  desde cero — pero un segmento bloqueado no entra en ese pedido: se devuelve intacto, con el mismo
  video/imagen/foto que ya tenía, en el mismo lugar. Es la forma de decir "esto ya me gustó, no lo
  vuelvas a tocar" mientras seguís retocando el resto.

> Ejemplo real (video de 20s, 5 segmentos): bloqueás el 1° (0→5.6s) y el 3° (9.2→12.8s), agregás un
> segmento nuevo. Resultado: los dos bloqueados quedan **exactamente** donde estaban; el segmento
> entre ellos (5.6→9.2s) no se mueve porque ya llenaba justo ese hueco; y los 3 segmentos que quedan
> después del último lock (los 2 viejos + el nuevo) se reparten proporcionalmente el tiempo que sobra
> hasta el final del video.

#### 🖼 Pantalla completa por segmento (el visual o tu cara)

Cada segmento tiene una fila **pantalla** con tres botones:

| Botón | Qué pasa durante ese segmento |
|---|---|
| **◧ dividida** | Arriba el visual, abajo vos (50/50), aunque el resto del video sea otra cosa |
| **🖼 visual completo** | La animación, foto o video ocupa toda la pantalla. Tu voz sigue sonando |
| **🙂 mi cara completa** | Vos a pantalla completa; el visual se esconde |

- Sin ningún botón elegido, el segmento va **"como el resto"** (el layout general y los tramos de
  audio en off). Tocá de nuevo el botón elegido para volver a eso.
- Lo que elegís en un segmento **manda** sobre el layout general y sobre los tramos de audio en off.
- En pantalla dividida el cambio es **animado**: el panel crece o se achica en ~0,3s en vez de saltar.
  Dos segmentos seguidos con el mismo modo quedan de corrido, sin volver a 50/50 en el medio.
- Los subtítulos bajan solos cuando la pantalla queda completa, para no taparte la cara ni el visual.
- "Regenerar visuales" rehace los segmentos no bloqueados y ahí el modo se pierde: **bloquealos con
  🔒** si querés conservarlo.

> Ejemplo: arrancás con tu cara a pantalla completa para el gancho, pasás a dividida mientras
> explicás, y en el segmento donde aparece el video que conseguiste lo ponés en **🖼 visual completo**.

---

### Paso 5.54 (opcional): Traer un video o GIF desde una URL

Si el material que querés usar ya está en internet, no hace falta que lo bajes a mano.

- En **Material extra** → botón **"🔗 Sumar desde una URL"**.
- También hay uno **por segmento**, en la lista de *Corregir visuales* → **"🔗 Pegar URL"**.

Pegás el link, el server lo descarga y queda como si lo hubieras subido vos.

> **Tiene que ser el link directo al archivo** — que termine en `.mp4`, `.gif`, `.webm`, `.mov`, `.png` o `.jpg`.
> **No sirve** el link de una publicación de YouTube, Instagram o TikTok: ahí el video no es un archivo suelto.
> Si pegás uno, la herramienta te lo dice con ese mismo mensaje en vez de fallar en silencio.

Para encontrar el link directo: clic derecho sobre el video → *"Copiar dirección del video"*.

Límite: 100 MB por archivo.

---

### Paso 5.544: La IA de texto es Claude (y Gemini queda de respaldo)

Todo lo que escribe o decide la IA —qué va en cada segmento, el título, el caption, los hashtags,
los carruseles— lo hace **Claude**. Gemini queda sólo como respaldo (si Claude no está o falla) y
para generar imágenes con IA, porque Claude no genera imágenes.

**Cómo se configura:**

1. Entrá a [console.anthropic.com](https://console.anthropic.com/) con tu cuenta y cargá saldo en
   **Billing** (la API se paga aparte de la suscripción de claude.ai).
2. En **API Keys**, creá una key.
3. Pegala en `.env.local` (no la pegues en el chat ni la subas a git):
   ```
   ANTHROPIC_API_KEY=tu_key_aca
   ```
4. Reiniciá `npm run dev` y corré `npm run qa`: el grupo **Claude** te dice si la key anda y si tiene saldo.

**Gasto aproximado** con el modelo por defecto (Claude Opus 5.5), estimado, no medido todavía:
- **USD 0,10-0,30 por video** para decidir los segmentos y escribir el texto (más largo el video, más).
- **USD 0,05-0,10 por cada búsqueda de material oficial**, con un máximo de 6 por video.

Con USD 20 son del orden de 30 a 100 videos, según cuánto material oficial uses. Para gastar menos,
poné `CLAUDE_MODEL=claude-sonnet-5-5` en `.env.local` (la mitad de precio) o apagá 🏢 Material oficial
en los videos donde no lo necesites. En console.anthropic.com → Usage ves el gasto real.

> ¿Querés sacar Gemini del todo? Borrá `GEMINI_API_KEY` de `.env.local`. Todo sigue andando con
> Claude; sólo se apaga la estrategia 🤖 Imagen IA.

---

### Paso 5.5445: 🏢 Material oficial — lo que publicó quien lo hizo

Si en el video nombrás algo concreto —*"salió el modelo Astra de Google"*, una app, un producto
nuevo, un evento— lo mejor que se puede mostrar es lo que publicó la propia empresa, no una foto de
stock parecida ni una imagen inventada.

Con la estrategia **🏢 Material oficial** activada:

1. La IA detecta en qué segmentos nombrás algo así.
2. Busca en la web la **página oficial** (el sitio, blog o anuncio de quien lo hizo; no notas de
   terceros, ni Wikipedia, ni redes).
3. De esa página toma el **video** que publica (si hay), si no un **GIF**, si no la **imagen oficial**
   del anuncio.
4. Arriba a la derecha aparece la fuente, por ejemplo *"Fuente: deepmind.google"*.

Ejemplo real probado: la página de Project Astra de Google DeepMind trae su video de presentación
(5 MB) y ése es el que se usa.

- Si no encuentra nada descargable, **genera una imagen del tema** (nunca cae a stock genérico).
- Para un segmento puntual: en *Corregir visuales* → **cambiar a → 🏢 Buscar material OFICIAL (web)**.
- Necesita `ANTHROPIC_API_KEY` y usa saldo de Claude: como máximo **6 búsquedas por video**.
- No sirve con YouTube: el video tiene que estar publicado como archivo en la página.

> ⚠️ Es material de terceros. Para contar una novedad o reseñar un producto, mostrarlo con la fuente
> es lo habitual; para una publicidad, revisá los derechos antes de publicar.

---

### Paso 5.545 (opcional): Que salga a buscar videos solo (Pexels)

Es una **estrategia más** del panel superior, al lado de Unsplash e Imagen IA: **🎬 Videos de stock**.
Por cada segmento busca un video corto relacionado con lo que estás diciendo y lo recorta al largo del segmento.
**Viene tildada por defecto** — no hay que activarla a mano, sólo cargar la key para que funcione.

**Cómo se habilita** (es distinto a las imágenes de Gemini — acá **no hace falta tarjeta ni facturación**):

1. Entrá a [pexels.com/api](https://www.pexels.com/api/) y creá una cuenta gratis.
2. Copiá la API key.
3. Pegala en `.env.local`:
   ```
   PEXELS_API_KEY=tu_key_aca
   ```
4. Reiniciá `npm run dev`.

Son 200 búsquedas por hora y 20.000 por mes, gratis, con uso comercial permitido.
La atribución al autor aparece sola arriba a la derecha del clip (la licencia de Pexels la exige).

**Respaldo con Pixabay (recomendado):** si Pexels no encuentra un clip para un segmento, o se queda
sin cuota, la app prueba en **Pixabay** antes de caer a una foto o a texto animado. También es gratis
y sin tarjeta:

1. Creá una cuenta en [pixabay.com](https://pixabay.com/) y entrá a [pixabay.com/api/docs](https://pixabay.com/api/docs/) — tu key aparece ahí mismo (buscá "Your API key").
2. Pegala en `.env.local`:
   ```
   PIXABAY_API_KEY=tu_key_aca
   ```
3. Reiniciá `npm run dev`.

Pixabay permite 100 búsquedas por minuto y no exige atribución. Si tenés sólo una de las dos keys,
la estrategia 🎬 igual funciona con esa.

> Si la key falta, esta estrategia simplemente no trae nada y el resto sigue funcionando igual —
> el panel amarillo de diagnóstico dice cuál segmento la pidió y por qué no se pudo. Si preferís no
> usar videos de stock, destildá **🎬 Videos de stock** en el form.

---

### Paso 5.55 (opcional): Recortar el video (desde / hasta)

El panel **"Recorte del video"** aparece **después** de subir el video, porque necesita saber cuánto dura.

1. Escribí **Desde** y **Hasta**. Podés usar `1:20` o `80` — son lo mismo.
2. El cartel naranja te muestra cuánto va a **durar** el clip resultante.
3. **"↺ Video completo"** deshace el recorte.

**Ejemplo:** *Desde* `0:20` y *Hasta* `0:50` exporta un clip de 30 segundos.

> Los subtítulos, efectos y visuales del panel superior **se recortan y se corren solos**. No hay que reajustar nada a mano.
> El preview de la derecha ya muestra el tramo recortado: lo que ves es exactamente lo que se exporta.

Además de acortar el video, sirve para que un export pesado no falle por timeout: recortás el tramo que te interesa y renderizás sólo eso.

#### ✂️ Quitar silencios y muletillas

Dentro del mismo panel de recorte hay un check **"✂️ Quitar silencios y muletillas"**. Saca las
pausas largas entre frases y los "eh", "mmm", y pega lo que queda de corrido (*jump cut*), que es el
ritmo típico de Reels y TikTok.

1. Tildá **✂️ Quitar silencios y muletillas**.
2. Elegí el nivel:
   - **Suave** — sólo pausas de 1 segundo o más. Conserva el ritmo natural.
   - **Normal** — pausas de más de 0,6s. El más usado.
   - **Fuerte** — casi todo el aire entre frases. Muy dinámico; puede sonar apurado.
3. Abajo te dice cuántas pausas y muletillas encontró, cuántos segundos ahorra y cuánto va a durar el video.

Los subtítulos, efectos y visuales del panel superior se acomodan solos al nuevo largo. Se combina con
el recorte: primero se aplica el *Desde/Hasta* y después se sacan los silencios de ese tramo.

> Los silencios se miden **en el audio** (no sólo en la transcripción), con un umbral que se adapta
> al volumen de tu video. Así se cortan también las pausas que Whisper "tapa" estirando una palabra.

> ⚠️ **Videos con música o ambiente:** esas partes sin voz cuentan como "silencio" y se van. Si el
> corte se lleva más de la mitad del video, aparece un aviso naranja: probá con **Suave** o dejalo
> apagado.

> Los tiempos que ves en la lista de segmentos siguen siendo los del video original: el corte se
> aplica al final, en el preview y en el export.

Whisper a veces "limpia" las muletillas y no las escribe. Cuando pasa, igual se cortan si dejan una
pausa suficientemente larga; si son muy cortas y pegadas a la voz, pueden quedar.

---

### Paso 5.56 (opcional): Audio en off

Debajo del selector de **Layout** está el bloque **"🎙️ Audio en off"**.

Sigue sonando **tu voz**, pero en pantalla se ve **el visual que vos elegís** a cuadro completo,
en vez de tu cara.

Hay dos formas de usarlo.

#### a) Todo el video en off

El check **"Todo el video en off"**. Para narraciones enteras donde no aparecés nunca en cámara.

#### b) Solo en ciertos tramos ← el caso más común

Con **"➕ Agregar tramo"** marcás desde y hasta qué segundo no se te ve.
Fuera de esos tramos vuelve el layout normal.

**Ejemplo concreto**, un video de 1 minuto:

| Tramo | Qué configurás | Qué se ve |
|---|---|---|
| 0:00 – 0:20 | *(nada)* | Pantalla dividida: visual arriba, vos abajo |
| 0:20 – 0:50 | Un tramo `desde 0:20 hasta 0:50` | Pantalla completa con el video lindo que conseguiste |
| 0:50 – final | *(nada)* | Vuelve la pantalla dividida |

Y tu voz sigue sonando parejo durante todo el minuto.

**Detalles que ya están resueltos:**

- Si cargás tramos, **ellos mandan** y el check de "todo el video" se ignora (queda gris).
- Los tramos que se **pisan se fusionan solos**, así el layout no parpadea en el borde.
- Tu voz **no se corta** en los cambios: la pista de audio se monta una sola vez para todo el
  video, independiente de lo que se esté mostrando. Verificado midiendo el volumen del MP4
  exportado tramo por tramo.
- Dentro de un tramo en off los **subtítulos bajan solos**, para no taparse con el texto del visual.
- Si recortás el video (paso 5.55), los tramos **se recortan y se corren solos** junto con todo lo demás.

> Qué poner en pantalla durante el tramo en off lo elegís en *Corregir visuales*: foto propia,
> GIF, un video que pegues por URL, o un clip de Pexels. Ver pasos 5.5 y 5.54.

---

### Paso 5.6 (opcional): Estilo de subtítulos

En la sección **"Subtítulos"** podés elegir cómo se muestran:

| Opción | Qué hace |
|---|---|
| 🔤 Palabra a palabra | Cada palabra aparece animada a medida que se habla (default). Muy legible. |
| 📝 Oración completa | Muestra toda la frase junta. Más tranquilo, estilo documental. |
| 🔥 Con palabra clave destacada | **Estilo Opus Clip / Captions.ai** — la keyword más importante de cada frase aparece grande y en el color de la paleta. El resto de la frase se muestra más pequeño en blanco. Alto impacto visual. |
| Sin subtítulos | No muestra nada. Útil si el video ya tiene captions propios. |

También podés cambiar **la posición**: Arriba / Centro / Abajo / Personalizada (slider exacto).

> **Tip**: El estilo "🔥 Con palabra clave destacada" funciona mejor con videos de habla rápida y frases cortas — ideal para TikTok y Reels.

---

### Paso 5.55 (opcional): Lower third / chyron

En la sección **"Lower third (chyron)"**:

1. Clic en **"🎙️ Activar chyron"**
2. Escribís el **nombre** (ej: "Mara López") y el **handle o cargo** (ej: "@maralopez · Directora Creativa")
3. Al exportar, aparece en la parte inferior del video: entra deslizándose desde la izquierda a los 0.5s, se queda 4 segundos y desaparece

El color del handle sigue la paleta de colores elegida en el form.

---

### Paso 5.65 (opcional): Música de fondo

En la sección **"Música de fondo"**:

1. Clic en **"🎵 Subir música"** y elegís un archivo MP3 o WAV
2. El sistema lo mezcla automáticamente con tu voz — **no tenés que ajustar volúmenes**
3. El sistema aplica **auto-ducking**: cuando hablás, la música baja sola para no tapar tu voz; en los silencios, la música sube
4. Si querés quitarla, clic en **"✖ Quitar"**

> **Tip**: Usá música sin copyright (YouTube Audio Library, Pixabay, Uppbeat). Duración mínima recomendada: igual al video. Si es más corta, se repite en loop automáticamente.

---

### Paso 5.7 (opcional): Intro / Outro con logo

En la sección **"Intro / Outro con logo"** elegís:

| Botón | Qué agrega |
|---|---|
| 🚫 Sin intro/outro | Nada (default) |
| ▶️ Solo intro | 1.5s de logo animado al INICIO — se desvanece para revelar el video |
| ⏹ Solo outro | 1.5s de logo animado al FINAL |
| 🎬 Intro + outro | 1.5s al inicio + 1.5s al final (3s extra total) |

**Logo propio**: si activás intro u outro, aparece un botón "🖼️ Subir logo propio". Subís un PNG o SVG (fondo transparente recomendado) y se muestra centrado. Si no subís nada, usa el rombo naranja de All Aideas.

> **Tip**: Para clientes, usá su logo + paleta personalizada + sin watermark → video 100% branded del cliente.

---

### Paso 5.75 (opcional): Marca y paleta

Al final del formulario tenés la sección **"Marca y paleta"**:

- **💧 Mostrar marca ALL AIDEAS** / **🚫 Sin marca de agua** — apagá la marca si vas a publicar el video sin branding (ej. para un cliente).
- **Paleta de colores** — 4 presets que reemplazan los acentos en el render final (subtítulos, divider del split, branding):
  - 🟧 **All Aideas** — naranja oficial + slate (default)
  - ⬛ **Blanco y negro** — minimalista, alto contraste
  - 🌈 **Vibrante** — colores saturados para llamar la atención
  - 🍑 **Pastel** — tonos suaves, look soft

---

### Preview en tiempo real

Mientras configurás las opciones del form, el **Player de la derecha se queda visible** (sticky) y se actualiza automáticamente con cada cambio — subtítulos, paleta, efectos, chyron. No necesitás exportar para ver cómo va quedando.

### Re-exportar sin volver a subir

Una vez que el video está procesado, podés **cambiar cualquier opción y exportar de nuevo** sin subir el video ni volver a transcribir. Vas a ver:
- Un **banner verde** que lo aclara arriba de las opciones
- Un **botón "🎬 Exportar MP4" flotante** en la esquina inferior derecha, visible en cualquier punto del scroll

---

### Paso 6: Exportar

- Hacé clic en **"🎬 Exportar MP4"** para renderizar y descargar el video final
- El render usa **trabajo asíncrono con barra de progreso real** — vas a ver el % concreto avanzando, no un spinner ciego
- Tarda **1 a 5 minutos** según la duración (videos largos pueden llegar hasta 30 min — el frontend pollea hasta 30 min sin abortar)
- Durante el render vas a ver:
  - Barra gradient con porcentaje
  - Mensaje del paso actual (ej: "Renderizando... 47% de frames")
- Cuando termina, el MP4 se descarga automáticamente vía streaming a tu carpeta de Descargas
- Si algo falla, vas a ver el paso exacto donde reventó + un hint de qué chequear (ej: "Bundle de Remotion falló — revisá imports en `src/remotion/*` sin alias `@/`")
- El formato (9:16 vertical o 16:9 horizontal) se elige desde el formulario antes de subir el video

---

## Feature 3 — Historial de generaciones

### Cómo acceder

- Desde la página de inicio: hacé clic en **📋 Historial**
- Desde `/post/new`: link "📋 Historial" en el header

### Qué podés hacer

- **Buscar**: filtrá por texto del post, caption o plataforma
- **Ver detalles**: hacé clic en cualquier fila para ver el caption completo y los hashtags
- **Copiar hashtags**: clic en cualquier chip de hashtag para copiarlo
- **Descargar CSV**: botón "📥 Exportar CSV" para abrir en Excel o Google Sheets
- **Eliminar entradas**: botón 🗑 dentro de cada fila expandida

> El historial se guarda automáticamente después de cada generación. No necesitás hacer nada.

---

## Problemas frecuentes

| Problema | Solución |
|---|---|
| "Error 503 / servicio no disponible" | La IA está con mucha demanda. Esperá 1 minuto y reintentá. |
| "Error 429 / cuota agotada" | Se acabaron los créditos de la API. Renovar la API key en Google AI Studio. |
| La descarga no arranca | Verificá que los slides estén generados. Si no pasa nada, recargá la página e intentá de nuevo. |
| El video tarda mucho en procesarse | Revisá tu conexión a internet o el tamaño del video original. El audio se extrae localmente. |
| "GROQ_API_KEY no configurado" | Setealo en `.env.local` y reiniciá `npm run dev`. |
| "Error analizando con Gemini" | Verificá `GEMINI_API_KEY` en `.env.local` o si llegaste al límite de cuota. |
| El export MP4 falla con timeout | Render largo: usá **"Recorte del video"** para exportar sólo el tramo que te interesa. Remotion + ffmpeg necesitan Chromium instalado. |
| Imágenes IA con tonos naranjas raros | Ya forzamos paleta oficial (`#FFA800` / `#FF6F00`) en el prompt. Si insiste, regenerá: el modelo es estocástico. |
| Material extra no aparece en el video | Verificá que tocaste **"↻ Re-analizar con estos extras"** después de subirlos (el primer análisis no los ve). |
| **El panel de arriba muestra siempre lo mismo** | Los visuales no se generaron y cayó al título animado. Tocá **"🔁 Regenerar visuales del top"**. Si sigue, corré `npm run qa`. |
| **Un segmento no salió como esperaba** | Abrí el cartel amarillo debajo de las estrategias: dice segmento por segmento qué pedía, con qué terminó y por qué. |
| **"Esa URL devuelve una página web"** | Pegaste el link de una publicación (YouTube/Instagram/TikTok), no el del archivo. Clic derecho sobre el video → *Copiar dirección del video*. |
| **La estrategia 🎬 no aparece o no hace nada** | Falta `PEXELS_API_KEY` en `.env.local`. Es gratis y sin tarjeta: [pexels.com/api](https://www.pexels.com/api/). Reiniciá `npm run dev` después de pegarla. |
| **Subí dos videos y solo tomó uno** | Es así: va **un solo** video principal, el que se transcribe. Los demás se suman solos como material extra y un cartel te lo avisa. |
| **Los clips de stock decían "✨ Texto" y sin miniatura** | Era un bug de la lista de segmentos: los clips estaban, la interfaz no los sabía mostrar. Corregido — ahora dicen **🎬 Video de stock** con miniatura y autor. |
| **La home (`/`) da 404 o 500 pero `/video/new` anda** | El caché de Next se corrompió, casi siempre por haber cortado el server de golpe. Pará el server, borrá la carpeta `.next` y volvé a levantarlo. |
| **Las imágenes IA dan error de cuota (429)** | La generación de imágenes de Gemini **no entra en el plan gratuito**. Hay que habilitar facturación en Google Cloud. La app degrada sola a Unsplash. |
| **El GIF no se mueve** | Verificá que sea un `.gif` real y no un `.mp4` renombrado. En la lista de segmentos tiene que figurar como GIF. |
| **"Transcripción falló: Cannot find ffmpeg"** | Ya está arreglado. Si reaparece: el binario viene con el proyecto, así que corré `npm install` y reiniciá `npm run dev`. `npm run qa` lo detecta antes de que subas un video. |
| **Los subtítulos quedaron desfasados tras recortar** | No debería pasar: el recorte corre los tiempos solo. Corré `npm run qa` — tiene 15 casos que chequean justo eso. |

---

## ⚠️ Si aparece "ENOENT ... .next\server\app\page.js"

Síntoma: `/video/new` anda bien pero la home (`/`) tira 404 o 500 con ese error.

**Causa:** un bug del dev server de Next con webpack en Windows. Al compilar la home escribía uno
de los dos archivos que necesita (`page_client-reference-manifest.js`) pero **no el otro**
(`page.js`), aunque su propio manifiesto lo daba por existente. Nada que ver con tu código.

**Ya está resuelto:** `npm run dev` ahora usa **Turbopack**, que no pasa por ese camino de
escritura. Probado con 6 pasadas seguidas sobre las cuatro páginas, todas 200.

Si por algún motivo necesitás volver al bundler viejo:

```
npm run dev:webpack
```

Y si alguna vez el caché queda raro con cualquiera de los dos, es seguro borrarlo — se regenera solo:

```
rmdir /s /q .next
npm run dev
```

### Nota sobre la ubicación del proyecto

El proyecto vive en `C:\Users\riat8\OneDrive\Documents\Totaledit`, es decir dentro de la carpeta de
OneDrive. **Hoy no molesta**, porque OneDrive no está corriendo ni configurado para arrancar solo
en esta máquina.

Pero si algún día se activa, va a intentar sincronizar `node_modules` (1,2 GB, 563 paquetes) y el
caché `.next` mientras Next lo escribe. En ese escenario conviene mover el proyecto a una ruta
fuera de OneDrive, por ejemplo `C:\Users\riat8\Proyectos\Totaledit`. La herramienta corre igual.

---

## 🧪 Verificar que todo funciona

Cuando algo dejó de andar sin que hayas cambiado nada, corré en la terminal:

```
npm run qa
```

Chequea las 3 API keys contra su proveedor real, que los modelos de IA sigan disponibles
(Google los da de baja seguido), que `ffmpeg` esté, la lógica de recorte, y los endpoints principales.
Te dice exactamente qué se rompió y qué hacer.

| Variante | Para qué |
|---|---|
| `npm run qa` | Todo. Genera una imagen IA real (se factura). |
| `npm run qa -- --no-image` | Igual pero sin generar imágenes — gratis. |
| `npm run qa -- --no-server` | Sólo las API keys, sin necesidad de `npm run dev` corriendo. |
| `npm run qa -- --bundle` | Suma el chequeo del motor de export (tarda ~1 min más). |

---

## 🔄 Cómo reiniciar todo (si quedó trabado)

1. **Frená el servidor de Next.js** — en la terminal donde corre `npm run dev` apretá <kbd>Ctrl + C</kbd>.
2. **Cerrá la pestaña** de localhost:3000 en el navegador.
3. **Abrí una terminal nueva** y ubicate en el proyecto:
   ```
   cd C:\Users\riat8\OneDrive\Documents\Totaledit
   ```
4. **Verificá `.env.local`** — debe tener `GROQ_API_KEY` y `GEMINI_API_KEY` seteadas (sin espacios, sin comillas).
5. **Levantá el server**:
   ```
   npm run dev
   ```
6. Esperá *"Ready in Xs"* y abrí http://localhost:3000/video/new.

> Si `localhost:3000` no carga, otro proyecto puede estar usando el puerto. Cerrá las otras terminales con `npm run dev` abiertas y reintentá.

---

## Contacto

Esta herramienta es de uso interno de **All Aideas**.
Si tenés dudas o encontrás un bug, avisale a Mara.
