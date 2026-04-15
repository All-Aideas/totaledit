# /te-done — Marcar tareas como Listo en Notion

Usalo cuando Mara aprobó el QA de una o más tareas.

## Uso
- Por nombre: `/te-done "Slide renderer"`
- Por sprint: `/te-done Sprint 1`
- Lista: `/te-done "Form publicación, Gemini API"`
- Sin args: mostrar tareas en QA para que Mara elija

## Pasos

1. **Consultá primero `.claude/commands/te-notion-ids.md`** — tiene los IDs de las tareas
   - Si el ID está en esa tabla → actualizá directo con `notion-update-page`, sin buscar
   - Solo usá `notion-search` si la tarea no aparece en el mapa
2. Actualizá a `Status: "Listo"`
3. Mostrá confirmación: qué tareas pasaron a Listo
4. Si se completó un Sprint entero, preguntá si arrancamos el siguiente

## Notion
- Proyecto: `343b7116-b2f0-8151-8d07-c93e41818e44`
- Tareas DB: `43ac01b7-ef87-44ab-a8dc-253aefa50f37`
