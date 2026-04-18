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

#### Temas visuales disponibles

| Tema | Estilo | Cuándo usarlo |
|---|---|---|
| 🟠 **All Aideas** | Naranja y azul marino | Contenido de marca All Aideas |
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
- **✨ Generar con IA** → la IA crea una imagen original. Podés escribir qué querés que tenga la imagen antes de hacer clic.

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

1. En `http://localhost:3000`, hacé clic en **"Editar Video"** (o ir a `/video/new`)

---

### Paso 2: Configurar el servidor de transcripción

Antes de subir el video, necesitás tener corriendo el servidor de Whisper en Google Colab:

1. Abrí `colab/whisper_server.ipynb` en Google Colab
2. En el menú: **Entorno de ejecución → Cambiar tipo → GPU**
3. Ejecutá todas las celdas (▶ botón Play en cada una, de arriba hacia abajo)
4. La última celda te va a dar una URL tipo `https://abc123.ngrok-free.app`
5. Copiá esa URL y pegála en el campo **"URL de Colab/Whisper"** en Total Edit

> ¿Por qué Colab? Whisper necesita GPU para transcribir rápido. Colab da una GPU gratis.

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

### Paso 4: Procesar

Hacé clic en **"Procesar Video"**. El proceso tiene varias etapas:

| Etapa | Qué pasa |
|---|---|
| **Subiendo** | El video se manda al servidor Colab |
| **Transcribiendo** | Whisper convierte el audio a texto con timestamps por palabra |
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

### Paso 6: Exportar

- Hacé clic en **"🎬 Exportar MP4"** para renderizar y descargar el video final
- El render tarda entre **1 y 5 minutos** según la duración del video (la herramienta usa Remotion + ffmpeg server-side)
- Durante el render vas a ver un banner azul de progreso — no cierres la pestaña
- Cuando termina, el MP4 se descarga automáticamente a tu carpeta de Descargas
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
| El video tarda mucho en transcribir | Es normal para videos largos. Whisper procesa en tiempo real + algo de overhead de red. |
| La URL de Colab no conecta | La URL de ngrok cambia cada vez que se reinicia Colab. Copiá la nueva URL de la última celda ejecutada. |
| El servidor dice "offline" | Volvé a Colab y asegurate de que todas las celdas estén ejecutadas y sin error. |

---

## Contacto

Esta herramienta es de uso interno de **All Aideas**.
Si tenés dudas o encontrás un bug, avisale a Mara.
