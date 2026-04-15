# /te-push — Commit rápido sin tocar Notion

Para fixes pequeños, ajustes de UI o cambios que no son una tarea formal de Notion.

## Cuándo usarlo
- Bugfix puntual
- Ajuste de estilo / typo
- Cambio en un solo archivo que no corresponde a una tarea del Notion

## Cuándo NO usarlo
- Si el cambio corresponde a una tarea de Notion → usar `/te-qa`
- Si el usuario aprobó → usar `/te-done`

## Instrucciones

1. `git status` en `C:/Users/ASUS/Documents/TotalEdit` — verificá qué cambió
2. `git add` de los archivos relevantes (NUNCA `.env*`, `node_modules/`)
3. Si hay `index.lock`: `rm -f .git/index.lock`
4. Commiteá con el mensaje pasado como argumento (o generá uno breve):
   ```
   fix: <descripción en una línea>

   Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
   ```
5. `git push origin main`
6. Mostrá: ✅ `<hash corto>` pusheado

## Reglas
- NUNCA commitear `.env*` ni credenciales
- Siempre push a `main`
- Working dir: `C:/Users/ASUS/Documents/TotalEdit`
