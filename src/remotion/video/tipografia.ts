// Montserrat incluida en el proyecto (public/fuentes, licencia OFL). Antes se
// bajaba de Google en cada render (90 pedidos): sin red, o con uno que fallara,
// el video salía con otra letra.
import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";

const NOMBRE = "Montserrat Total Edit";
export const FUENTE = `"${NOMBRE}", Montserrat, sans-serif`;

let carga: Promise<void> | null = null;
function cargar(): Promise<void> {
  carga ??= new FontFace(NOMBRE, `url(${staticFile("fuentes/montserrat-latin-wght-normal.woff2")}) format("woff2")`, { weight: "100 900" })
    .load()
    .then((f) => { document.fonts.add(f); });
  return carga;
}

/**
 * Frena el render hasta que la letra esté lista. El delayRender va adentro del
 * componente a propósito: llamado al importar el módulo, Remotion reinicia su
 * lista de esperas después y el aviso de "timeout" salta igual a los 10 s.
 */
export function useFuente(): void {
  const [espera] = useState(() => delayRender("Cargando Montserrat", { retries: 2 }));
  useEffect(() => {
    cargar().then(
      () => continueRender(espera),
      (e) => cancelRender(new Error(`[tipografia] no se pudo cargar Montserrat de public/fuentes: ${e}`)),
    );
  }, [espera]);
}
