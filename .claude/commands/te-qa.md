# /te-qa — Commit + Push + marcar tareas como QA en Notion

Usalo cuando terminaste de codear y querés subir todo para que Mara lo revise.

## Instrucciones (en orden, sin saltear pasos)

1. `git status` en `C:/Users/ASUS/Documents/TotalEdit`
2. `git add` de archivos relevantes (NUNCA `.env*`, `node_modules/`)
3. Generá un commit descriptivo:
   ```
   feat|fix|refactor: <descripción breve>

   Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
   ```
4. `git push origin main`
5. **Actualizar Notion** — usá los IDs de `.claude/commands/te-notion-ids.md` directamente
   - Si el ID está en esa tabla → actualizá directo con `notion-update-page`, sin buscar
   - Solo usá `notion-search` si la tarea no aparece en el mapa de IDs
   - Actualizá a `Status: "QA"`
6. Mostrá resumen: qué se pusheó · qué quedó en QA · próximo paso

## Reglas
- NUNCA commitear `.env*` ni credenciales
- Siempre push a `main`
- Si hay `index.lock`: `rm -f .git/index.lock`
- Working dir: `C:/Users/ASUS/Documents/TotalEdit`

## Notion
- Proyecto: `343b7116-b2f0-8151-8d07-c93e41818e44`
- Tareas DB: `43ac01b7-ef87-44ab-a8dc-253aefa50f37`
