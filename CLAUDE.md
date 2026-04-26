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
- Remotion `@remotion/player` (preview) + `@remotion/bundler` + `@remotion/renderer` (export MP4 server-side)
- Gemini 2.5-flash → 2.0-flash fallback chain (`src/lib/gemini.ts`)
- Imagen 3 (`imagen-3.0-generate-002`) para imágenes IA
- Whisper en Colab + ngrok para transcripción de video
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
GEMINI_API_KEY=
UNSPLASH_ACCESS_KEY=
COLAB_WHISPER_URL=
```

`COLAB_WHISPER_URL` cambia cada vez que el usuario reinicia Colab — la guía del front explica cómo actualizarla.

---

## 🐛 Bugs frecuentes

| Síntoma | Causa | Fix |
|---|---|---|
| Port 3000 en uso pero no responde | Proceso node zombi | `taskkill //PID <PID> //F`, después `npm run dev` |
| `COLAB_WHISPER_URL no configurado` | `.env.local` vacío o sin reiniciar | Pegar URL nueva + reiniciar `npm run dev` |
| `ERR_NGROK_3200` | Colab cerró | Reabrir notebook, Ejecutar todas, copiar URL nueva |
