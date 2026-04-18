# /te-docs — Cerrar sesión y actualizar toda la documentación

Ejecutá esto al **terminar una sesión de desarrollo** en Total Edit para mantener README, CLAUDE.md, status.md y Notion sincronizados sin gastar tokens manualmente.

## Instrucciones

1. **Leé** `C:/Users/ASUS/Documents/TotalEdit/README.md` — verificá si faltan features nuevas en las tablas/secciones
2. **Leé** `C:/Users/ASUS/Documents/TotalEdit/docs/manual-usuario.md` — verificá si hay features sin documentar para el usuario no-dev
3. **Leé** `C:/Users/ASUS/Documents/TotalEdit/.claude/status.md` — revisá el historial y las tareas pendientes
4. **Actualizá** los 3 archivos con lo implementado en la sesión actual
5. **Marcá en Notion** las tareas completadas como "Listo" usando el MCP de Notion (DB: `collection://43ac01b7-ef87-44ab-a8dc-253aefa50f37`)
6. **Commiteá** los cambios de documentación con mensaje `docs: actualizar estado sesión N`
7. **Mostrá resumen** de qué se actualizó

## Qué actualizar en cada archivo

### README.md
- Tabla de Features: agregar nuevas features con ✅
- Sección "En progreso": mover lo completado y agregar lo nuevo pendiente
- Sección de temas visuales / brand kit / historial si aplica

### docs/manual-usuario.md
- Agregar sección para cada feature nueva orientada al usuario final
- Sin tecnicismos — solo qué hace y cómo usarlo

### .claude/status.md
- Agregar entrada para la sesión terminada con: fecha, tareas completadas, próximas tareas
- Mantener el historial completo de sesiones anteriores

### Notion DB
- Cambiar Status de tareas completadas a "Listo"
- IDs de tareas en `.claude/commands/te-notion-ids.md`

## Tokens que ahorra
Este skill reemplaza tener que explicar qué se hizo cada vez. En lugar de describir el trabajo, Claude lee el código y los archivos y actualiza la documentación directamente.
