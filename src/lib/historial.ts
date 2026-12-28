"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const JUNTAR_MS = 700;
const TOPE = 60;

/**
 * Deshacer y rehacer para TODO lo que cambia en el editor, a mano o con el bot.
 * Los cambios muy seguidos (mover una barrita) cuentan como uno.
 */
export function useHistorial<T>(valor: T | null, igual: (a: T, b: T) => boolean, poner: (v: T) => void) {
  const pasado = useRef<T[]>([]), futuro = useRef<T[]>([]), actual = useRef<T | null>(null), hora = useRef(0), propio = useRef(false);
  const [n, setN] = useState({ d: 0, r: 0 });
  const contar = () => setN({ d: pasado.current.length, r: futuro.current.length });
  useEffect(() => {
    if (valor === null) { pasado.current = []; futuro.current = []; actual.current = null; contar(); return; }
    const antes = actual.current;
    if (antes && igual(antes, valor)) return;
    actual.current = valor;
    if (propio.current) { propio.current = false; return; }
    if (!antes) return;
    const ahora = Date.now();
    if (ahora - hora.current > JUNTAR_MS || pasado.current.length === 0) pasado.current = [...pasado.current, antes].slice(-TOPE);
    hora.current = ahora;
    futuro.current = [];
    contar();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  const mover = useCallback((de: typeof pasado, a: typeof pasado, veces: number) => {
    let k = 0;
    let v = actual.current;
    while (k < veces && de.current.length > 0 && v) { a.current = [...a.current, v]; v = de.current[de.current.length - 1]; de.current = de.current.slice(0, -1); k++; }
    if (k > 0 && v) { propio.current = true; hora.current = 0; poner(v); }
    contar();
    return k;
  }, [poner]);
  /** Corta la agrupación: lo próximo es un paso aparte. */
  const separar = useCallback(() => { hora.current = 0; }, []);
  return { deshacer: useCallback((veces = 1) => mover(pasado, futuro, veces), [mover]), rehacer: useCallback(() => mover(futuro, pasado, 1), [mover]), separar, puede: { deshacer: n.d > 0, rehacer: n.r > 0 } };
}
