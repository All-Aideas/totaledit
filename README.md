# Total Edit — Content Studio con IA

Herramienta personal de **All Aideas** para crear contenido de redes sociales con inteligencia artificial.
Transforma texto en carruseles de Instagram y PDFs de LinkedIn con identidad de marca, en segundos.

---

## ✨ Features

### Sprint 1 — Text → Carousel (disponible)
- **Genera carruseles** de Instagram (PNG 1080×1080) y LinkedIn (PDF multipágina)
- **Gemini AI** reestructura y mejora el texto, decide la arquitectura de slides (hook, contenido, estadística, cita, CTA)
- **Identidad de marca All Aideas** aplicada automáticamente: tipografía Roboto, paleta naranja/navy, watermark
- **Selector de cantidad de slides** con control min/max (rango 3–15)
- **Revisión iterativa**: aprobá slides individuales y regenerá solo los marcados
- **Tracking de etapas** con feedback visual de qué stage falló y por qué
- **Exportar ZIP** con todos los PNGs o PDF multipágina listo para publicar

### Sprint 2 — En progreso
- Preview editable inline por slide
- Generador de hashtags avanzado

### Sprint 3 — Roadmap
- Edición de video con Remotion
- Subtítulos automáticos vía Whisper (Google Colab + ngrok)
- Split-screen, filtros B&W, zoom, efectos de sonido
- Export 9:16 y 16:9

---

## 🛠 Stack

| Capa | Tecnología |
|---|---|
| Framework | Next.js 15 + TypeScript + App Router |
| Estilos | Tailwind CSS |
| IA | Google Gemini 1.5 Flash (`application/json` response) |
| Renderizado | Puppeteer (headless Chrome → PNG/PDF) |
| Export | JSZip (bundle PNGs) |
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
echo "GEMINI_API_KEY=tu_api_key_aqui" > .env.local

# 4. Dev server
npm run dev
# → http://localhost:3000
```

### Variables de entorno

```env
GEMINI_API_KEY=tu_api_key_aqui
```

Obtené tu API key en [Google AI Studio](https://aistudio.google.com/app/apikey).

---

## 📁 Estructura

```
src/
├── app/
│   ├── page.tsx                    # Home / selector de herramientas
│   ├── post/new/page.tsx           # Formulario principal + resultados
│   └── api/
│       ├── generate-post/route.ts  # Gemini → slides JSON
│       └── export/png/route.ts     # Puppeteer → ZIP de PNGs
├── components/
│   ├── slides/SlideRenderer.tsx    # 5 tipos de slide con brand styling
│   └── StageProgress.tsx           # Progress tracker con flags de error
└── lib/
    ├── brand.ts                    # Brand guide All Aideas
    ├── gemini.ts                   # Cliente Gemini AI
    ├── prompts.ts                  # Prompt engineering para slides
    └── types.ts                    # TypeScript types
```

---

## 🎨 Tipos de slides

| Tipo | Descripción | Estilo |
|---|---|---|
| `hook` | Slide de apertura que engancha | Gradiente naranja |
| `content` | Desarrollo del contenido | Blanco + acento navy |
| `stat` | Estadística o dato impactante | Fondo navy + naranja |
| `quote` | Cita o frase destacada | Gris claro + itálica |
| `cta` | Call to action de cierre | Gradiente navy |

---

## 🔄 Flujo de generación

```
Formulario → validate → build_prompt → gemini_call → parse_response → process_hashtags
                ↓              ↓              ↓               ↓                ↓
           [Stage flags con error detail en cada etapa — visible en UI]
```

1. El usuario ingresa texto + configura opciones (plataforma, objetivo, tono, hashtags, rango de slides)
2. Gemini AI mejora el texto y genera la estructura JSON de slides
3. El frontend renderiza los slides con brand guide aplicado
4. Por slide: ✓ Aprobar / ✏️ Marcar para revisión
5. "Regenerar N slides" → solo regenera los marcados, preserva los aprobados
6. Exportar ZIP (PNGs) o PDF

---

## 📋 Skills Claude Code

```bash
/te       # Cargar contexto del proyecto
/te-push  # Commit rápido
/te-qa    # Push + marcar en Notion como QA
/te-done  # Marcar tareas como Listo en Notion
```

---

## 🏢 All Aideas

Consultora de inteligencia artificial — Buenos Aires, Argentina.
Esta herramienta es de uso interno.
