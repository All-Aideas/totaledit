# /te-manual — Sincronizar manual de usuario tras cambios user-facing

Ejecutá esto **inmediatamente después de implementar cualquier cambio que afecte al usuario final** (UI, flujos, errores visibles, comandos nuevos, mensajes de error, opciones, etc).

Es el equivalente de `/rf-schema` pero para el manual de usuario de Total Edit.

## Por qué existe

El "manual" de Total Edit vive en **dos lugares** que deben mantenerse sincronizados:

1. **`docs/manual-usuario.md`** — documento canónico para el usuario final
2. **Panel `<details>` "📖 Cómo usar"** dentro de `src/app/video/new/page.tsx` (y eventualmente `src/app/post/new/page.tsx`) — visible directamente en el front

Si solo se actualiza el código y no la doc, el usuario queda sin saber qué cambió y la herramienta deja de ser usable sin pedirle ayuda al dev. Este skill fuerza la actualización.

## Instrucciones

1. **Listá los cambios user-facing** de la sesión actual (qué ve / hace distinto el usuario respecto de antes)
2. **Leé** `C:/Users/ASUS/Documents/TotalEdit/docs/manual-usuario.md`
3. **Leé** los paneles `<details>` de ayuda en:
   - `C:/Users/ASUS/Documents/TotalEdit/src/app/video/new/page.tsx`
   - `C:/Users/ASUS/Documents/TotalEdit/src/app/post/new/page.tsx` (si existe panel)
4. **Por cada cambio user-facing**, decidí dónde corresponde documentar:
   - Cambio en flujo de video → panel de `/video/new` + manual
   - Cambio en carruseles → panel de `/post/new` + manual
   - Cambio en setup / variables de entorno → README + manual
   - Error nuevo o troubleshooting → tabla "⚠️ Si algo falla" del panel correspondiente
5. **Actualizá los archivos** con redacción simple, sin tecnicismos
6. **Verificá** corriendo el preview server que el panel sigue renderizando bien
7. **Commiteá** con `docs: actualizar manual usuario — <feature>`

## Qué cuenta como "cambio user-facing"

| ✅ Sí actualizar manual | ❌ No hace falta |
|---|---|
| Botón nuevo, label cambiado, flujo distinto | Refactor interno sin cambio visible |
| Error nuevo que el usuario puede ver | Optimización de performance |
| Variable de entorno nueva requerida | Tipos TypeScript |
| Comando o atajo nuevo | Tests |
| Paso adicional en el setup | Logs internos |
| Mensaje de stage / progress nuevo | Refactor de archivos |

## Estructura del panel `<details>` (mantener consistente)

Cada panel debe tener estas secciones en orden:

1. **Setup inicial** — solo la primera vez
2. **Cada vez** — flujo de uso normal
3. **Health check** o verificación previa (si aplica)
4. **Procesar** — pasos del flujo principal con tabla de stages
5. **🔄 Cómo reiniciar todo** — paso a paso si algo se traba
6. **⚠️ Si algo falla** — tabla síntoma → solución

## Tokens que ahorra

Sin este skill, cada vez que se cambia algo user-facing hay que recordar manualmente actualizar dos archivos. Con `/te-manual`, Claude lee el diff de la sesión, identifica qué afecta al usuario, y actualiza ambos lugares en una sola corrida.
