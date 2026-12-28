"use client";

// Tarjetas dibujadas por código: sin imágenes, sin IA y sin costo.
// Todo sale del número de cuadro, así el preview y el export son idénticos.

import { useMemo } from "react";
import { Easing, interpolate, spring, useVideoConfig } from "remotion";
import type { Explicador } from "../../lib/video-types";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const BLANCO = "#FFFFFF";
const SUAVE = "rgba(255,255,255,0.72)";

interface Colores { primary: string; primaryDark: string; navy: string }
interface Props extends Colores {
  data: Explicador;
  localFrame: number;
  durationFrames: number;
  width: number;
  height: number;
  /** "panel" llena la mitad de arriba; "tarjeta" flota sobre el video. */
  variante: "panel" | "tarjeta";
  /** El segmento abre el video: tiene que verse completo desde el cuadro 0. */
  arrancaLleno?: boolean;
}

export function ExplicadorVista(p: Props) {
  const { fps } = useVideoConfig();
  // Si abre el video se adelanta el reloj de ENTRADA: el cuadro 0 es la portada.
  const f = p.arrancaLleno ? p.localFrame + fps * 2 : p.localFrame;
  const entra = spring({ frame: f, fps, config: { damping: 18, stiffness: 170 } });
  const sale = p.variante === "tarjeta" ? interpolate(p.localFrame, [p.durationFrames - 7, p.durationFrames], [1, 0], CLAMP) : 1;
  const u = Math.min(p.height / 460, p.width / 936); // unidad de escala

  return (
    <div style={{
      width: p.width, height: p.height, position: "relative", overflow: "hidden", boxSizing: "border-box",
      display: "flex", alignItems: "center", justifyContent: "center",
      ...(p.variante === "panel"
        ? { background: `radial-gradient(120% 90% at 50% 0%, ${p.navy} 0%, #12161D 62%, #0B0E13 100%)` }
        : {
            background: "rgba(13,17,23,0.86)", borderRadius: 40, border: "2px solid rgba(255,255,255,0.14)",
            boxShadow: "0 24px 60px rgba(0,0,0,0.45)", opacity: Math.min(entra, sale),
            transform: `translateY(${(1 - entra) * -36}px) scale(${0.96 + entra * 0.04})`,
          }),
    }}>
      <Cuerpo {...p} f={f} u={u} fps={fps} />
    </div>
  );
}

type Interno = Props & { f: number; u: number; fps: number };

function Cuerpo(p: Interno) {
  switch (p.data.tipo) {
    case "dato": return <Dato {...p} d={p.data} />;
    case "comparacion": return <Comparacion {...p} d={p.data} />;
    case "proceso": return <Proceso {...p} d={p.data} />;
    case "definicion": return <Definicion {...p} d={p.data} />;
    case "sincronizacion": return <Sincronizacion {...p} d={p.data} />;
  }
}

/** Tamaño que hace entrar `letras` en `ancho` (Montserrat 800 ≈ 0,64 em por letra). */
const ajustar = (letras: number, ancho: number, max: number, lineas = 1) => Math.min(max, (ancho * lineas) / (Math.max(1, letras) * 0.64));

function Dato({ d, f, u, fps, width, height, primary, primaryDark }: Interno & { d: Extract<Explicador, { tipo: "dato" }> }) {
  const t = interpolate(f, [4, 4 + fps * 0.7], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });
  const dec = Number.isInteger(d.valor) ? 0 : 1;
  // El contador llega a la cifra exacta: nunca queda en un valor intermedio.
  const n = t >= 1 ? d.valor : d.valor * t;
  const pegada = /^(%|°)/.test(d.unidad);
  const cifra = n.toLocaleString("es-AR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const largo = d.valor.toLocaleString("es-AR").length + (pegada ? d.unidad.length * 0.7 : 0);
  const esTemp = d.unidad.startsWith("°");
  const esPct = d.unidad === "%" && d.valor <= 100;
  const lado = esTemp ? 150 * u : esPct ? 280 * u : 0;
  const size = ajustar(largo, width - 140 * u - lado, 230 * u);
  const label = interpolate(f, [fps * 0.55, fps * 0.85], [0, 1], CLAMP);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 44 * u, padding: `0 ${56 * u}px`, maxHeight: height }}>
      {esTemp && <Termometro alto={300 * u} t={t} primary={primary} primaryDark={primaryDark} />}
      {esPct && <Anillo lado={260 * u} pct={n} primary={primary} />}
      <div>
        <div style={{ fontSize: size, fontWeight: 900, color: BLANCO, lineHeight: 0.98, letterSpacing: -4 * u, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
          {cifra}<span style={{ color: primary, fontSize: pegada ? size * 0.62 : size * 0.4, letterSpacing: 0, marginLeft: pegada ? 6 * u : 18 * u }}>{d.unidad}</span>
        </div>
        <div style={{ marginTop: 18 * u, fontSize: 48 * u, fontWeight: 700, color: SUAVE, lineHeight: 1.15, opacity: label, transform: `translateY(${(1 - label) * 14}px)`, maxWidth: width - 140 * u - lado }}>
          {d.etiqueta}
        </div>
      </div>
    </div>
  );
}

function Termometro({ alto, t, primary, primaryDark }: { alto: number; t: number; primary: string; primaryDark: string }) {
  const h = 150 * t;
  return (
    <svg width={alto * 0.36} height={alto} viewBox="0 0 90 250" style={{ flexShrink: 0 }}>
      <rect x="25" y="10" width="40" height="180" rx="20" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.4)" strokeWidth="4" />
      <circle cx="45" cy="205" r="34" fill={primaryDark} />
      <rect x="36" y={180 - h} width="18" height={h + 20} rx="9" fill={primaryDark} />
      <rect x="36" y={180 - h} width="18" height="26" rx="9" fill={primary} />
      {[40, 75, 110, 145].map((y) => <rect key={y} x="72" y={y} width="14" height="4" rx="2" fill="rgba(255,255,255,0.45)" />)}
    </svg>
  );
}

function Anillo({ lado, pct, primary }: { lado: number; pct: number; primary: string }) {
  const c = 2 * Math.PI * 84;
  return (
    <svg width={lado} height={lado} viewBox="0 0 200 200" style={{ flexShrink: 0 }}>
      <circle cx="100" cy="100" r="84" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="24" />
      <circle cx="100" cy="100" r="84" fill="none" stroke={primary} strokeWidth="24" strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 100 100)" />
    </svg>
  );
}

function Comparacion({ d, f, u, fps, width, primary, primaryDark }: Interno & { d: Extract<Explicador, { tipo: "comparacion" }> }) {
  const col = (width - 200 * u) / 2;
  const caja = (texto: string, desde: number, fuerte: boolean) => {
    const s = spring({ frame: f - desde, fps, config: { damping: 16, stiffness: 170 } });
    const masLarga = Math.max(...texto.split(" ").map((w) => w.length));
    return (
      <div style={{
        width: col, minHeight: 230 * u, boxSizing: "border-box", padding: 28 * u, borderRadius: 30 * u, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center",
        background: fuerte ? `linear-gradient(150deg, ${primaryDark}, ${primary})` : "rgba(255,255,255,0.10)", color: BLANCO,
        fontSize: Math.min(ajustar(masLarga, col - 60 * u, 60 * u), ajustar(texto.length, col - 60 * u, 60 * u, 3)), fontWeight: 800, lineHeight: 1.12,
        opacity: s, transform: `translateX(${(1 - s) * (fuerte ? 60 : -60)}px)`,
      }}>{texto}</div>
    );
  };
  const vs = spring({ frame: f - fps * 0.35, fps, config: { damping: 10, stiffness: 200 } });
  return (
    <div>
      {d.atributo && <div style={{ textAlign: "center", color: SUAVE, fontSize: 42 * u, fontWeight: 700, marginBottom: 24 * u }}>{d.atributo}</div>}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18 * u }}>
        {caja(d.a, 0, false)}
        <div style={{ width: 84 * u, textAlign: "center", fontSize: 44 * u, fontWeight: 900, color: primary, transform: `scale(${vs})` }}>vs</div>
        {caja(d.b, Math.round(fps * 0.6), true)}
      </div>
    </div>
  );
}

function Proceso({ d, f, u, fps, durationFrames, width, height, primary, primaryDark }: Interno & { d: Extract<Explicador, { tipo: "proceso" }> }) {
  // Los pasos se prenden a lo largo del 70% del tiempo: acompañan lo que se dice.
  const cada = Math.max(fps * 0.5, (durationFrames * 0.7) / d.pasos.length);
  const alto = Math.min(112 * u, (height - 70 * u) / d.pasos.length);
  const ancho = width - 120 * u;
  return (
    <div style={{ width: ancho, position: "relative" }}>
      {d.pasos.map((paso, i) => {
        const s = spring({ frame: f - i * cada, fps, config: { damping: 18, stiffness: 160 } });
        const actual = f >= i * cada && (i === d.pasos.length - 1 || f < (i + 1) * cada);
        return (
          <div key={i} style={{ height: alto, display: "flex", alignItems: "center", gap: 28 * u, position: "relative" }}>
            {i > 0 && <div style={{ position: "absolute", left: alto * 0.36 - 3 * u, top: -alto * 0.18, width: 6 * u, height: alto * 0.32 * s, background: primary, borderRadius: 3 }} />}
            <div style={{
              width: alto * 0.72, height: alto * 0.72, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: alto * 0.36, fontWeight: 900, color: BLANCO, background: s > 0.5 ? `linear-gradient(150deg, ${primaryDark}, ${primary})` : "rgba(255,255,255,0.14)",
              transform: `scale(${actual ? 1.06 : 1})`,
            }}>{i + 1}</div>
            <div style={{ fontSize: ajustar(paso.length, ancho - alto - 20 * u, 54 * u), fontWeight: 800, color: BLANCO, opacity: s * (actual ? 1 : 0.68), transform: `translateX(${(1 - s) * 30}px)`, whiteSpace: "nowrap" }}>{paso}</div>
          </div>
        );
      })}
    </div>
  );
}

function Definicion({ d, f, u, fps, width, primary, primaryDark }: Interno & { d: Extract<Explicador, { tipo: "definicion" }> }) {
  const linea = interpolate(f, [2, fps * 0.45], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) });
  const palabras = d.texto.split(" ");
  const ancho = width - 130 * u;
  return (
    <div style={{ width: ancho }}>
      <div style={{ fontSize: ajustar(d.concepto.length, ancho, 100 * u), fontWeight: 900, color: BLANCO, letterSpacing: -2 * u, lineHeight: 1.05 }}>{d.concepto}</div>
      <div style={{ height: 10 * u, width: `${linea * 38}%`, background: `linear-gradient(90deg, ${primaryDark}, ${primary})`, borderRadius: 5 * u, margin: `${16 * u}px 0 ${24 * u}px` }} />
      <div style={{ fontSize: ajustar(d.texto.length, ancho, 52 * u, 3), fontWeight: 600, color: "rgba(255,255,255,0.9)", lineHeight: 1.25 }}>
        {palabras.map((w, i) => (
          <span key={i} style={{ opacity: interpolate(f, [fps * 0.35 + i * 2, fps * 0.35 + i * 2 + 6], [0, 1], CLAMP) }}>{w}{i < palabras.length - 1 ? " " : ""}</span>
        ))}
      </div>
    </div>
  );
}

// ─── Sincronización ──────────────────────────────────────────────────────────
// No es un dibujo "parecido": integra el modelo de Kuramoto de verdad,
//   dθi/dt = ωi + K·r·sen(ψ − θi)
// con el acople K en cero al principio y subiendo después. Cada luz brilla según
// su fase, así que se ordenan solas igual que las luciérnagas.

const N = 24;
function simular(frames: number, fps: number): Float32Array[] {
  const azar = (i: number) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  const fase = Array.from({ length: N }, (_, i) => azar(i) * Math.PI * 2);
  const ritmo = Array.from({ length: N }, (_, i) => 2 * Math.PI * (0.95 + (azar(i + 50) - 0.5) * 0.5));
  const out: Float32Array[] = [];
  for (let k = 0; k < frames; k++) {
    out.push(Float32Array.from(fase, (t) => ((1 + Math.cos(t)) / 2) ** 4));
    const K = interpolate(k / Math.max(1, frames), [0.3, 0.62], [0, 7], CLAMP);
    for (let s = 0; s < 4; s++) {
      let x = 0, y = 0;
      for (const t of fase) { x += Math.cos(t); y += Math.sin(t); }
      const r = Math.hypot(x, y) / N, psi = Math.atan2(y, x);
      for (let i = 0; i < N; i++) fase[i] += (ritmo[i] + K * r * Math.sin(psi - fase[i])) / (fps * 4);
    }
  }
  return out;
}

function Sincronizacion({ d, localFrame, durationFrames, fps, u, width, height, primary }: Interno & { d: Extract<Explicador, { tipo: "sincronizacion" }> }) {
  const brillos = useMemo(() => simular(durationFrames + 1, fps), [durationFrames, fps]);
  const b = brillos[Math.min(Math.max(0, localFrame), brillos.length - 1)];
  const cambio = interpolate(localFrame / durationFrames, [0.52, 0.6], [0, 1], CLAMP);
  const cols = 8, w = width - 130 * u, h = Math.min(250 * u, height * 0.58);
  const r = Math.min(w / cols, h / 3) * 0.24;
  return (
    <div style={{ textAlign: "center" }}>
      <svg width={w} height={h} style={{ overflow: "visible" }}>
        {Array.from(b, (v, i) => {
          const cx = ((i % cols) + 0.5) * (w / cols), cy = (Math.floor(i / cols) + 0.5) * (h / 3);
          return (
            <g key={i}>
              <circle cx={cx} cy={cy} r={r * (1.5 + v * 0.9)} fill={primary} opacity={v * 0.28} />
              <circle cx={cx} cy={cy} r={r} fill={primary} opacity={0.16 + v * 0.84} />
              <circle cx={cx} cy={cy} r={r * 0.45} fill={BLANCO} opacity={v * 0.9} />
            </g>
          );
        })}
      </svg>
      <div style={{ position: "relative", height: 74 * u, marginTop: 22 * u, fontSize: ajustar(Math.max(d.antes.length, d.despues.length), w, 58 * u), fontWeight: 800 }}>
        <div style={{ position: "absolute", inset: 0, color: SUAVE, opacity: 1 - cambio }}>{d.antes}</div>
        <div style={{ position: "absolute", inset: 0, color: primary, opacity: cambio }}>{d.despues}</div>
      </div>
    </div>
  );
}
