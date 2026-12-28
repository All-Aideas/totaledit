"use client";

// Dibuja una Escena (src/lib/escena3d.ts) con three.js. No hay relojes propios:
// cada cuadro se calcula desde el número de cuadro.

import { Component, useMemo, type ReactNode } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { interpolate, useVideoConfig } from "remotion";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { paresConectados, posicionCamara, transformar, type Escena, type Forma, type Objeto3D, type Vec3 } from "../../lib/escena3d";

interface Colores { primary: string; primaryDark: string; navy: string }

const colorDe = (c: string, p: Colores) => (c === "primario" ? p.primary : c === "secundario" ? p.primaryDark : c === "blanco" ? "#F4F7FB" : c);

function Geometria({ forma }: { forma: Forma }) {
  switch (forma) {
    case "esfera": return <sphereGeometry args={[1, 32, 22]} />;
    case "cubo": return <boxGeometry args={[1, 1, 1]} />;
    case "cilindro": return <cylinderGeometry args={[1, 1, 1, 36]} />;
    case "cono": return <coneGeometry args={[1, 1, 36]} />;
    case "anillo": return <torusGeometry args={[1, 0.022, 14, 96]} />;
    case "gema": return <icosahedronGeometry args={[1, 0]} />;
    case "capsula": return <capsuleGeometry args={[0.62, 0.8, 8, 20]} />;
  }
}

/** Mancha de luz suave, calculada acá: sin archivos que cargar. */
let halo: THREE.DataTexture | null = null;
function texturaHalo(): THREE.DataTexture {
  if (halo) return halo;
  const L = 64, d = new Uint8Array(L * L * 4);
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    const r = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5);
    d.set([255, 255, 255, Math.round(255 * (1 - r) ** 2.4)], (y * L + x) * 4);
  }
  halo = new THREE.DataTexture(d, L, L);
  halo.magFilter = halo.minFilter = THREE.LinearFilter;
  halo.needsUpdate = true;
  return halo;
}

/** Un estudio virtual que se refleja en los objetos: les da volumen. */
function Reflejos() {
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene);
  useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    pm.dispose();
  }, [gl, scene]);
  return null;
}

/** Un tubo fino entre dos puntos (las líneas de WebGL salen de 1 px y no se ven). */
function Union({ a, b, color, brillo }: { a: Vec3; b: Vec3; color: string; brillo: number }) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const largo = dir.length();
  if (largo < 0.001) return null;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const m = va.clone().add(vb).multiplyScalar(0.5);
  return (
    <mesh position={m} quaternion={q} scale={[0.014, largo, 0.014]}>
      <cylinderGeometry args={[1, 1, 1, 6]} />
      <meshBasicMaterial color={color} transparent opacity={0.16 + 0.5 * brillo} toneMapped={false} />
    </mesh>
  );
}

function Grupo({ o, t, colores }: { o: Objeto3D; t: number; colores: Colores }) {
  const pares = useMemo(() => (o.conexiones ? paresConectados(o) : []), [o]);
  const color = colorDe(o.color, colores);
  const tam: Vec3 = typeof o.tamano === "number" ? [o.tamano, o.tamano, o.tamano] : o.tamano;
  const seg = t * o.velocidad;
  const poses = Array.from({ length: o.cantidad }, (_, i) => transformar(o.animacion, i, o.cantidad, seg, o.disposicion, o.separacion));
  // Un tubo horizontal largo (caño): el alto manda y la fila va acostada.
  const cano = o.forma === "cilindro" && o.cantidad === 1 && tam[1] > tam[0] * 10;
  const chico = Math.max(...tam) < 0.26;
  return (
    <group position={o.pos}>
      {pares.map(([a, b]) => <Union key={`${a}-${b}`} a={poses[a].pos} b={poses[b].pos} color={color} brillo={(poses[a].brillo + poses[b].brillo) / 2} />)}
      {poses.map((p, i) => {
        const sy = tam[1] * p.escala * p.escalaY;
        // Las barras crecen desde el piso, no desde el centro.
        const y = o.disposicion === "barras" ? p.pos[1] + sy / 2 : p.pos[1];
        return (
          <group key={i} position={[p.pos[0], y, p.pos[2]]} rotation={cano ? [0, 0, Math.PI / 2] : o.forma === "anillo" ? [Math.PI / 2 + p.rot[0] * 0.3, p.rot[1] * 0.25, 0] : p.rot}>
            <mesh scale={[tam[0] * p.escala, sy, tam[2] * p.escala]}>
              <Geometria forma={o.forma} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={chico ? 0.06 + p.brillo * 0.75 : 0.02 + p.brillo * 0.22} roughness={0.26} metalness={0.28} flatShading={o.forma === "gema"} />
            </mesh>
            {chico && p.brillo > 0.3 && (
              <sprite scale={tam[0] * p.escala * (4 + p.brillo * 5)}>
                <spriteMaterial map={texturaHalo()} color={color} transparent opacity={0.62 * Math.min(1, p.brillo)} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
              </sprite>
            )}
          </group>
        );
      })}
    </group>
  );
}

function Camara({ escena, t, dur }: { escena: Escena; t: number; dur: number }) {
  const camera = useThree((s) => s.camera);
  // Se fija durante el dibujo, no en un efecto: si no, el cuadro sale un paso atrás.
  // Con texto arriba la escena baja y se aleja un poco: no se pisan.
  const c = escena.etiqueta ? { lejos: 1.13, y: 0.62 } : { lejos: 1, y: 0 };
  const [x, y, z] = posicionCamara(escena.camara, t, dur);
  camera.position.set(x * c.lejos, y + c.y, z * c.lejos);
  camera.lookAt(0, c.y, 0);
  camera.updateMatrixWorld();
  return null;
}

let webgl: boolean | null = null;
function hayWebGL(): boolean {
  if (webgl === null) {
    try { const c = document.createElement("canvas"); webgl = !!(c.getContext("webgl2") ?? c.getContext("webgl")); } catch { webgl = false; }
  }
  return webgl;
}

class Red extends Component<{ children: ReactNode; respaldo: ReactNode }, { roto: boolean }> {
  state = { roto: false };
  static getDerivedStateFromError() { return { roto: true }; }
  componentDidCatch(e: unknown) { console.warn("[Escena3D] no se pudo dibujar:", e); }
  render() { return this.state.roto ? this.props.respaldo : this.props.children; }
}

export function Escena3DVista({ escena, localFrame, durationFrames, width, height, arrancaLleno, respaldo, ...colores }: Colores & {
  escena: Escena; localFrame: number; durationFrames: number; width: number; height: number; arrancaLleno?: boolean; respaldo: ReactNode;
}) {
  const { fps } = useVideoConfig();
  // Si abre el video se adelanta el reloj: el cuadro 0 es la miniatura.
  const t = Math.max(0, localFrame) / fps + (arrancaLleno ? 1.6 : 0);
  const dur = durationFrames / fps;
  const fondo = escena.fondo ?? "#0C1119";
  if (typeof document !== "undefined" && !hayWebGL()) return <>{respaldo}</>;
  const entra = arrancaLleno ? 1 : interpolate(localFrame, [4, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div data-escena3d style={{ position: "relative", width, height, overflow: "hidden", background: `radial-gradient(95% 85% at 50% 42%, ${escena.fondo ? fondo : colores.navy} 0%, ${fondo} 70%, #05070B 100%)` }}>
      <Red respaldo={respaldo}>
        <ThreeCanvas width={width} height={height} dpr={1} frameloop="demand" camera={{ fov: 42, near: 0.1, far: 60, position: [0, 1.3, 8.4] }} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}>
          <Camara escena={escena} t={t} dur={dur} />
          <Reflejos />
          <directionalLight position={[5, 7, 6]} intensity={1.7} />
          <directionalLight position={[-6, 2, -5]} intensity={2.2} color={colores.primary} />
          <pointLight position={[-3, -4, 4]} intensity={16} color="#6FA8FF" />
          {escena.objetos.map((o, i) => <Grupo key={i} o={o} t={t} colores={colores} />)}
        </ThreeCanvas>
      </Red>
      {escena.etiqueta && (
        <div style={{ position: "absolute", left: 80, right: 80, top: 92, textAlign: "center", fontSize: 58, fontWeight: 800, lineHeight: 1.08, color: "#fff", textWrap: "balance", opacity: entra, textShadow: "0 4px 24px rgba(0,0,0,0.75)" }}>
          {escena.etiqueta}
        </div>
      )}
    </div>
  );
}
