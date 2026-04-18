# /te — Cargar contexto del proyecto Total Edit

Ejecutá esto al inicio de cada sesión de trabajo en Total Edit.

## Instrucciones

1. Leé `C:/Users/ASUS/Documents/TotalEdit/.claude/commands/te-notion-ids.md` para tener los IDs frescos
2. Mostrá el resumen de estado actual del proyecto:
   - Sprint activo
   - Tareas En curso / QA / Listas
   - Próximo paso sugerido

## Contexto del proyecto

- **Proyecto:** Total Edit — Content Studio para All Aideas
- **Path local:** `C:/Users/ASUS/Documents/TotalEdit`
- **Dev local:** http://localhost:3000 (`npm run dev`)
- **GitHub:** https://github.com/All-Aideas/totaledit (privado)
- **Notion:** https://www.notion.so/343b7116b2f081518d07c93e41818e44
- **Deploy:** `git push origin main` (sin CI/CD por ahora, herramienta local)

## Stack

- Next.js 15 + TypeScript + Tailwind + ShadCN
- Gemini API (key en `.env.local`, billing separado de Red Faro)
- Puppeteer → export PNG/PDF
- Remotion → video editing (Sprint 3)
- Whisper via Google Colab → transcripción (Sprint 3)

## Brand All Aideas

- Primary: `#FF931E` | Dark: `#F15A24` | Navy: `#2E3192`
- Font: Roboto (Thin/Light/Regular/Medium)
- Config: `brand/brand.json`

## Skills disponibles

| Comando | Cuándo usarlo |
|---|---|
| `/te` | Al iniciar cada sesión |
| `/te-qa` | Al terminar de codear — push + Notion QA |
| `/te-done [tarea]` | Cuando Mara aprueba — marca Listo en Notion |
| `/te-push` | Fix rápido sin Notion |
| `/te-docs` | **Al cerrar sesión** — actualiza README + manual + status.md + Notion sin gastar tokens |
