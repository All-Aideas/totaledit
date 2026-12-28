"use client";

// Dibuja una Escena (src/lib/escena3d.ts) con three.js. No hay relojes propios:
// cada cuadro se calcula desde el número de cuadro.

import { Component, useEffect, useMemo, type ReactNode } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useFrame, useThree } from "@react-three/fiber";
import { interpolate, useRemotionEnvironment, useVideoConfig } from "remotion";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { estaApagado, nivelesDe, type Acabado, type Niveles } from "../../lib/acabado";
import { crearFondo, crearInstancias, crearPiso, crearTuberia, superficie, texturas, type Uniformes } from "./acabado3d";
import { paresConectados, pisoDe, posicionCamara, transformar, type Escena, type Forma, type Objeto3D, type Vec3 } from "../../lib/escena3d";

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
function Reflejos({ nivel }: { nivel: number }) {
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene);
  useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  }, [gl, scene]);
  scene.environmentIntensity = nivel;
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

/** Lo que comparten todos los materiales de una escena. null = sin efectos. */
interface Terminado { /** Qué está prendido: si cambia, el material se arma de nuevo. */ clave: string; n: Niveles; u: Uniformes; enganche: ReturnType<typeof superficie> }

function Grupo({ o, t, colores, fin }: { o: Objeto3D; t: number; colores: Colores; fin: Terminado | null }) {
  const pares = useMemo(() => (o.conexiones ? paresConectados(o) : []), [o]);
  const color = colorDe(o.color, colores);
  const tam: Vec3 = typeof o.tamano === "number" ? [o.tamano, o.tamano, o.tamano] : o.tamano;
  const seg = t * o.velocidad;
  const poses = Array.from({ length: o.cantidad }, (_, i) => transformar(o.animacion, i, o.cantidad, seg, o.disposicion, o.separacion));
  // Un tubo horizontal largo (caño): el alto manda y la fila va acostada.
  const cano = o.forma === "cilindro" && o.cantidad === 1 && tam[1] > tam[0] * 10;
  const chico = Math.max(...tam) < 0.26;
  // En algo muy chico la textura no se ve y sólo mete ruido.
  const mapas = fin && !chico ? texturas() : null;
  const conBrillo = !!fin && fin.n.resplandor > 0;
  return (
    <group position={o.pos}>
      {pares.map(([a, b]) => <Union key={`${a}-${b}`} a={poses[a].pos} b={poses[b].pos} color={color} brillo={(poses[a].brillo + poses[b].brillo) / 2} />)}
      {poses.map((p, i) => {
        const sy = tam[1] * p.escala * p.escalaY;
        // Las barras crecen desde el piso, no desde el centro.
        const y = o.disposicion === "barras" ? p.pos[1] + sy / 2 : p.pos[1];
        return (
          <group key={i} position={[p.pos[0], y, p.pos[2]]} rotation={cano ? [0, 0, Math.PI / 2] : o.forma === "anillo" ? [Math.PI / 2 + p.rot[0] * 0.3, p.rot[1] * 0.25, 0] : p.rot}>
            <mesh scale={[tam[0] * p.escala, sy, tam[2] * p.escala]} castShadow receiveShadow={!chico}>
              <Geometria forma={o.forma} />
              {fin ? (
                <meshStandardMaterial
                  key={fin.clave} color={chico && conBrillo ? opaco(color, 0.3 + 0.7 * Math.min(1, p.brillo)) : color} emissive={color} emissiveIntensity={chico ? 0.03 + p.brillo ** 1.6 * (conBrillo ? 1.45 : 0.75) : 0.02 + p.brillo * (conBrillo ? 0.3 : 0.2)}
                  map={mapas && fin.n.ruido > 0 ? mapas.ruido : null}
                  normalMap={mapas && fin.n.normales > 0 ? mapas.normales : null} normalScale={[0.15 * fin.n.normales, 0.15 * fin.n.normales]}
                  roughnessMap={mapas && fin.n.rugosidad > 0 ? (fin.n.pbr > 0 ? mapas.pbr : mapas.rugosidad) : null} roughness={mapas && fin.n.rugosidad > 0 ? 0.3 + 0.32 * fin.n.rugosidad : 0.28}
                  metalnessMap={mapas && fin.n.pbr > 0 ? mapas.pbr : null} metalness={mapas && fin.n.pbr > 0 ? Math.min(1, 0.25 + 0.4 * fin.n.pbr) : 0.22}
                  aoMap={mapas && fin.n.pbr > 0 ? mapas.pbr : null} aoMapIntensity={fin.n.pbr}
                  flatShading={o.forma === "gema"} onBeforeCompile={fin.enganche} customProgramCacheKey={CLAVE}
                />
              ) : <meshStandardMaterial key="simple" color={color} emissive={color} emissiveIntensity={chico ? 0.06 + p.brillo * 0.75 : 0.02 + p.brillo * 0.22} roughness={0.26} metalness={0.28} flatShading={o.forma === "gema"} />}
            </mesh>
            {!conBrillo && chico && p.brillo > 0.3 && (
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

/** Una luz apagada tiene que verse apagada: si no, no se nota cuál prende. */
const opaco = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k);
const CLAVE = () => "te-superficie";

/** Fondo, piso y los pases que corren sobre la imagen ya dibujada. */
function Acabado3D({ fin, t, piso, centro, borde, luz, oscura }: { oscura: boolean; fin: Terminado; t: number; piso: number; centro: string; borde: string; luz: string }) {
  const { gl, scene, camera, size } = useThree();
  const todo = useMemo(() => {
    const cc = new THREE.Color(centro), cb = new THREE.Color(borde);
    const suelo = crearPiso(piso, cc.clone().lerp(cb, 0.4), fin.n, fin.u.uT, size.width, size.height);
    const fondo = crearFondo(cc.clone().multiplyScalar(0.95), cb);
    const aire = cc.clone().lerp(new THREE.Color("#8FB4E8"), 0.16);
    const tuberia = crearTuberia(gl, scene, camera as THREE.PerspectiveCamera, size.width, size.height, fin.n, { piso, luz: new THREE.Color(luz).lerp(new THREE.Color("#DCE8FF"), 0.72).multiplyScalar(oscura ? 0.45 : 1), aire, uT: fin.u.uT });
    const extras = fin.n.instancias > 0 ? crearInstancias(fin.n.instancias, piso, new THREE.Color(luz).lerp(new THREE.Color("#ffffff"), 0.5), cc.clone().lerp(new THREE.Color("#8A93A3"), 0.35)) : null;
    return { suelo, fondo, tuberia, extras };
  }, [gl, scene, camera, size.width, size.height, fin, piso, centro, borde, luz, oscura]);
  // Durante el dibujo, igual que la cámara: así el cuadro sale completo de entrada.
  scene.background = todo.fondo;
  todo.extras?.mover(t);
  useEffect(() => () => { todo.extras?.soltar(); todo.tuberia.soltar(); todo.fondo.dispose(); todo.suelo.dispose(); todo.suelo.geometry.dispose(); }, [todo]);
  // Con prioridad 1, fiber deja de dibujar por su cuenta y dibuja esto.
  useFrame(() => todo.tuberia.dibujar(), 1);
  return <><primitive object={todo.suelo} />{todo.extras && <primitive object={todo.extras.grupo} />}</>;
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

export function Escena3DVista({ escena, localFrame, durationFrames, width, height, arrancaLleno, respaldo, acabado, ...colores }: Colores & {
  acabado?: Acabado; escena: Escena; localFrame: number; durationFrames: number; width: number; height: number; arrancaLleno?: boolean; respaldo: ReactNode;
}) {
  const { fps } = useVideoConfig();
  // Si abre el video se adelanta el reloj: el cuadro 0 es la miniatura.
  const t = Math.max(0, localFrame) / fps + (arrancaLleno ? 1.6 : 0);
  const dur = durationFrames / fps;
  const fondo = escena.fondo ?? "#0C1119";
  const { isRendering } = useRemotionEnvironment();
  const firma = JSON.stringify(nivelesDe(acabado));
  const piso = useMemo(() => pisoDe(escena), [escena]);
  const fin = useMemo<Terminado | null>(() => {
    const n = JSON.parse(firma) as Niveles;
    if (estaApagado(n)) return null;
    const u: Uniformes = { uT: { value: 0 }, uSub: { value: n.subsuperficie }, uBorde: { value: n.borde }, uCau: { value: n.causticas }, uPiso: { value: piso }, uLuz: { value: new THREE.Color(colores.primary) } };
    return { clave: Object.values(n).map((v) => (v > 0 ? 1 : 0)).join(""), n, u, enganche: superficie(u) };
  }, [firma, piso, colores.primary]);
  if (fin) fin.u.uT.value = t;
  if (typeof document !== "undefined" && !hayWebGL()) return <>{respaldo}</>;
  const entra = arrancaLleno ? 1 : interpolate(localFrame, [4, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div data-escena3d style={{ position: "relative", width, height, overflow: "hidden", background: `radial-gradient(95% 85% at 50% 42%, ${escena.fondo ? fondo : colores.navy} 0%, ${fondo} 70%, #05070B 100%)` }}>
      <Red respaldo={respaldo}>
        <ThreeCanvas width={width} height={height} style={fin && fin.n.color > 0 ? { filter: "url(#te-color)" } : undefined} dpr={isRendering || !fin ? 1 : 0.6} shadows={fin && fin.n.sombras > 0 ? { type: THREE.VSMShadowMap } : false} frameloop="demand" camera={{ fov: 42, near: 0.1, far: 60, position: [0, 1.3, 8.4] }} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}>
          <Camara escena={escena} t={t} dur={dur} />
          <Reflejos nivel={fin ? 0.26 : 0.55} />
          {fin && <Acabado3D oscura={!!escena.fondo} fin={fin} t={t} piso={piso} centro={escena.fondo ? fondo : colores.navy} borde={escena.fondo ? fondo : "#06080D"} luz={colores.primary} />}
          <directionalLight
            position={fin ? [6, 9, 3.6] : [5, 7, 6]} intensity={fin ? 2.6 : 1.7} castShadow={!!fin && fin.n.sombras > 0}
            shadow-mapSize={[1024, 1024]} shadow-radius={5} shadow-blurSamples={14} shadow-bias={-0.0006} shadow-normalBias={0.02} shadow-intensity={Math.min(1, 0.95 * (fin?.n.sombras ?? 0))}
            shadow-camera-left={-7} shadow-camera-right={7} shadow-camera-top={7} shadow-camera-bottom={-7} shadow-camera-near={1} shadow-camera-far={26}
          />
          <directionalLight position={[-6, 2, -5]} intensity={fin ? 1.5 : 2.2} color={colores.primary} />
          <pointLight position={[-3, -4, 4]} intensity={fin ? 6 : 16} color="#6FA8FF" />
          {escena.objetos.map((o, i) => <Grupo key={i} o={o} t={t} colores={colores} fin={fin} />)}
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
