# Pruebas y riesgos

## Control de cierre · 01/01/2027

| Función | Pruebas | Riesgo | Alcance comprobado |
|---|---|---|---|
| Pausas y umbrales | `tests/umbral.test.mjs`, `tests/pausas.test.mjs` | Alto | 6 casos aislados sin consumir servicios. Pendiente conciliar la carpeta local antes de integrar. Para la suite ampliada usar únicamente npm run qa -- --no-image. |
| Documentación y registro | `scripts/test_cierre.py` | Alto | Detecta divergencias, ausencia y archivos vacíos. |
