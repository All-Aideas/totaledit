// Los efectos de src/lib/acabado.ts dibujados con three.js. Nada usa azar: el
// export reparte los cuadros entre varios Chrome y, si dos no calculan lo mismo,
// la imagen titila.

import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import type { Niveles } from "../../lib/acabado";

// ─── 1, 2 y 3: ruido procedural, mapa de normales y mapa de rugosidad ────────

const azarFijo = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const suave = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
/** Ruido que se repite sin costura cada `p` celdas. */
function celda(x: number, y: number, p: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = suave(x - i), v = suave(y - j);
  const h = (a: number, b: number) => azarFijo(((a % p) + p) % p, (((b % p) + p) % p) + p * 13);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
const LADO = 256;
interface Mapas { pbr: THREE.DataTexture; ruido: THREE.DataTexture; normales: THREE.DataTexture; rugosidad: THREE.DataTexture }
let mapas: Mapas | null = null;
export function texturas(): Mapas {
  if (mapas) return mapas;
  const alto = new Float32Array(LADO * LADO);
  for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) {
    let a = 0.5, s = 0;
    for (const p of [4, 8, 16, 32, 64, 128]) { s += a * celda((x / LADO) * p, (y / LADO) * p, p); a *= 0.5; }
    alto[y * LADO + x] = s;
  }
  const en = (x: number, y: number) => alto[((y + LADO) % LADO) * LADO + ((x + LADO) % LADO)];
  const crear = (f: (x: number, y: number) => [number, number, number]) => {
    const d = new Uint8Array(LADO * LADO * 4);
    for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) { const c = f(x, y); d.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], (y * LADO + x) * 4); }
    const t = new THREE.DataTexture(d, LADO, LADO);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.repeat.set(2, 2); t.needsUpdate = true;
    return t;
  };
  const claro = (h: number) => Math.max(0, Math.min(1, (h - 0.22) / 0.5));
  mapas = {
    ruido: crear((x, y) => { const h = 0.86 + 0.14 * claro(en(x, y)); return [h, h, h]; }),
    normales: crear((x, y) => {
      const n = new THREE.Vector3((en(x - 1, y) - en(x + 1, y)) * 14, (en(x, y - 1) - en(x, y + 1)) * 14, 1).normalize();
      return [n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, n.z * 0.5 + 0.5];
    }),
    // PBR en una sola textura, como los motores de juegos: rojo = huecos con menos luz,
    // verde = rugosidad, azul = cuánto es metal.
    pbr: crear((x, y) => { const h = claro(en(x, y)), g = claro(en(y + 40, x + 90)); return [0.45 + 0.55 * h, 0.35 + 0.65 * g, 1 - 0.75 * g]; }),
    // El canal verde es la rugosidad: manchas más lisas y más mates.
    rugosidad: crear((x, y) => [0, 0.35 + 0.65 * claro(en(y + 40, x + 90)), 0]),
  };
  return mapas;
}

// ─── 6 y 9: luz que atraviesa el objeto y luz de borde. 8: cáusticas ─────────

const CAUSTICAS = /* glsl */ `
vec2 teAzar(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float teCeldas(vec2 p,float t){ vec2 i=floor(p),f=fract(p); float d=1.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=.5+.42*sin(t+6.2831*teAzar(i+g)); d=min(d,length(g+o-f)); } return d; }
float teCausticas(vec2 p,float t){ p+=.18*vec2(sin(p.y*1.7+t*.6),cos(p.x*1.5-t*.5)); float a=teCeldas(p*.95,t*1.1),b=teCeldas(p*1.4+7.3,-t*.9); return clamp(pow(a,3.)*1.5+pow(b,3.4)*1.2+pow(a*b,2.)*2.2,0.,2.); }
`;

export interface Uniformes { uT: { value: number }; uSub: { value: number }; uBorde: { value: number }; uCau: { value: number }; uPiso: { value: number }; uLuz: { value: THREE.Color } }

/** Se engancha al material estándar de three: conserva sus luces y sombras. */
export function superficie(u: Uniformes) {
  return (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vTeMundo;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvTeMundo=(modelMatrix*vec4(transformed,1.)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vTeMundo;\nuniform float uT,uSub,uBorde,uCau,uPiso; uniform vec3 uLuz;\n${CAUSTICAS}`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        { vec3 V=normalize(vViewPosition); vec3 base=diffuseColor.rgb;
          float fr=pow(1.-saturate(dot(normal,V)),3.);
          fr*=1.-.85*saturate(inverseTransformDirection(normal,viewMatrix).y);
          outgoingLight+=uBorde*fr*mix(uLuz,base,.45)*.6;
          #if NUM_DIR_LIGHTS > 0
          if(uSub>0.){ vec3 dentro=base*mix(vec3(1.),vec3(1.25,.72,.5),.6);
            for(int k=0;k<NUM_DIR_LIGHTS;k++){ vec3 L=directionalLights[k].direction; float nl=dot(normal,L);
              float envuelve=saturate((nl+.55)/1.55)-saturate(nl);
              float atras=pow(saturate(dot(V,-normalize(L+normal*.35))),3.);
              outgoingLight+=uSub*dentro*directionalLights[k].color*(envuelve*.1+atras*.17); } }
          #endif
          if(uCau>0.){ float abajo=saturate(.35-inverseTransformDirection(normal,viewMatrix).y); float cerca=smoothstep(3.2,0.,vTeMundo.y-uPiso);
            outgoingLight+=uCau*abajo*cerca*teCausticas(vTeMundo.xz*1.3+vTeMundo.y*.6,uT)*vec3(.35,.62,.9)*.12; }
        }
        #include <opaque_fragment>`);
  };
}

// ─── 7: el piso que refleja (y recibe sombras y cáusticas) ───────────────────

export function crearPiso(y: number, color: THREE.Color, n: Niveles, uT: { value: number }, ancho: number, alto: number): Reflector {
  const piso = new Reflector(new THREE.PlaneGeometry(70, 70), { textureWidth: Math.round(ancho * 0.6), textureHeight: Math.round(alto * 0.6), multisample: 2, clipBias: 0.003 });
  const deFabrica = piso.material as THREE.ShaderMaterial;
  const uReflejo = deFabrica.uniforms.tDiffuse, uMatriz = deFabrica.uniforms.textureMatrix;
  deFabrica.dispose();
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, transparent: true, depthWrite: true, envMapIntensity: 0.12 });
  const uAgua = { value: texturas().normales };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uT, tReflejo: uReflejo, uMatriz, tAgua: uAgua, uRef: { value: n.reflejo }, uCau: { value: n.causticas } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vTeMundo; varying vec4 vTeRef; uniform mat4 uMatriz;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvTeMundo=(modelMatrix*vec4(transformed,1.)).xyz; vTeRef=uMatriz*vec4(transformed,1.);");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vTeMundo; varying vec4 vTeRef; uniform sampler2D tReflejo,tAgua; uniform float uT,uRef,uCau;\n${CAUSTICAS}`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        { float r=length(vTeMundo.xz);
          if(uRef>0.){ vec2 olas=(texture2D(tAgua,vTeMundo.xz*.07+uT*.012).xy+texture2D(tAgua,vTeMundo.zx*.11-uT*.016).xy-1.)*.022;
            vec2 q=vTeRef.xy/vTeRef.w+olas; vec3 c=vec3(0.); float p=0.;
            for(int a=-2;a<=2;a++)for(int b=-2;b<=2;b++){ float w=1./(1.+float(a*a+b*b)); c+=texture2D(tReflejo,q+vec2(a,b)*vec2(.0022,.0042)).rgb*w; p+=w; }
            float fr=.3+.7*pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.);
            outgoingLight+=min(c/p,vec3(4.))*fr*uRef*.5; }
          if(uCau>0.) outgoingLight+=uCau*teCausticas(vTeMundo.xz*.85,uT)*vec3(.3,.56,.85)*.085*smoothstep(7.5,1.,r);
          diffuseColor.a*=smoothstep(15.,5.,r);
        }
        #include <opaque_fragment>`);
  };
  piso.material = m;
  piso.rotation.x = -Math.PI / 2;
  piso.position.y = y;
  piso.receiveShadow = true;
  // La oclusión dibuja la escena otra vez con otro material: ahí el espejo no se rehace.
  const reflejar = piso.onBeforeRender;
  piso.onBeforeRender = function (this: Reflector, ...a: Parameters<typeof reflejar>) { if (n.reflejo > 0 && !(a[1] as THREE.Scene).overrideMaterial) reflejar.apply(this, a); };
  return piso;
}

// ─── 13: instancias procedurales ─────────────────────────────────────────────
// Cientos de objetos en UN solo dibujo de la placa: piedras alrededor del piso y
// polvo que flota. Dónde va cada uno sale de su número, no del azar.

export interface Instancias { grupo: THREE.Group; mover: (t: number) => void; soltar: () => void }
export function crearInstancias(nivel: number, piso: number, luz: THREE.Color, roca: THREE.Color): Instancias {
  const h = (i: number, k: number) => azarFijo(i + 1.37, k * 17.3 + 0.61);
  const grupo = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color();
  const geoP = new THREE.DodecahedronGeometry(1, 0), matP = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.15, flatShading: true });
  const nP = Math.round(120 * nivel), piedras = new THREE.InstancedMesh(geoP, matP, nP);
  for (let i = 0; i < nP; i++) {
    // En anillo y con lugar libre en el medio: acompañan, no tapan lo que se explica.
    const a = h(i, 1) * Math.PI * 2, r = 4.3 + 8 * h(i, 2) ** 0.8, s = 0.05 + 0.3 * h(i, 3) ** 3;
    o.position.set(Math.cos(a) * r, piso + s * 0.35, Math.sin(a) * r);
    o.rotation.set(h(i, 4) * 6, h(i, 5) * 6, h(i, 6) * 6);
    o.scale.set(s * (0.8 + 0.6 * h(i, 7)), s * (0.5 + 0.5 * h(i, 8)), s);
    o.updateMatrix(); piedras.setMatrixAt(i, o.matrix); piedras.setColorAt(i, c.copy(roca).multiplyScalar(0.7 + 0.8 * h(i, 9)));
  }
  piedras.castShadow = piedras.receiveShadow = true; piedras.frustumCulled = false;
  const geoM = new THREE.OctahedronGeometry(1, 0), matM = new THREE.MeshBasicMaterial({ color: luz, transparent: true, opacity: 0.75, depthWrite: false });
  const nM = Math.round(170 * nivel), motas = new THREE.InstancedMesh(geoM, matM, nM);
  motas.frustumCulled = false; motas.userData.esPolvo = true;
  const mover = (t: number) => {
    for (let i = 0; i < nM; i++) {
      const alto = 5.6, y = (h(i, 2) * alto + t * (0.05 + 0.12 * h(i, 5))) % alto;
      o.position.set((h(i, 1) - 0.5) * 13 + Math.sin(t * 0.5 + i) * 0.18, piso + y, (h(i, 3) - 0.5) * 9 + Math.cos(t * 0.4 + i * 1.7) * 0.18);
      o.rotation.set(0, 0, 0);
      // Nace y se apaga de a poco: no se ve el salto cuando vuelve a empezar.
      o.scale.setScalar((0.007 + 0.016 * h(i, 4)) * Math.min(1, y * 1.6, (alto - y) * 1.6) * (0.6 + 0.4 * Math.sin(t * 2 + i * 2.3)));
      o.updateMatrix(); motas.setMatrixAt(i, o.matrix);
    }
    motas.instanceMatrix.needsUpdate = true;
  };
  mover(0);
  grupo.add(piedras, motas);
  return { grupo, mover, soltar: () => { piedras.dispose(); motas.dispose(); geoP.dispose(); matP.dispose(); geoM.dispose(); matM.dispose(); } };
}

/** Fondo en degradé, con más precisión que 8 bits para que no se vean escalones. */
export function crearFondo(centro: THREE.Color, borde: THREE.Color): THREE.DataTexture {
  const L = 96, d = new Float32Array(L * L * 4), c = new THREE.Color();
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    c.copy(centro).lerp(borde, Math.min(1, Math.hypot((x / (L - 1) - 0.5) * 1.05, (y / (L - 1) - 0.56) * 1.2) * 1.35));
    d.set([c.r, c.g, c.b, 1], (y * L + x) * 4);
  }
  const t = new THREE.DataTexture(d, L, L, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true;
  return t;
}

// ─── 10: niebla con volumen, recorriendo cada rayo de la cámara ──────────────

const VERTICE = "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }";
class PaseNiebla extends Pass {
  private chico = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private marcha: THREE.ShaderMaterial;
  private junta: THREE.ShaderMaterial;
  private quad = new FullScreenQuad();
  constructor(private camara: THREE.PerspectiveCamera, hondo: THREE.Texture, nivel: number, nivelLuz: number, piso: number, luz: THREE.Color, aire: THREE.Color, uT: { value: number }) {
    super();
    this.marcha = new THREE.ShaderMaterial({
      uniforms: { tHondo: { value: hondo }, tRuido: { value: texturas().ruido }, uT, uNivel: { value: nivel }, uHaz: { value: nivelLuz }, uPiso: { value: piso }, uLuz: { value: luz }, uAire: { value: aire }, uInv: { value: new THREE.Matrix4() }, uMundo: { value: new THREE.Matrix4() }, uOjo: { value: new THREE.Vector3() } },
      vertexShader: VERTICE, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D tHondo,tRuido; uniform float uT,uNivel,uPiso,uHaz; uniform vec3 uLuz,uAire,uOjo; uniform mat4 uInv,uMundo;
        float r(vec2 p){ return (texture2D(tRuido,p).r-.86)/.14; }
        void main(){
          vec4 v=uInv*vec4(vec3(vUv,texture2D(tHondo,vUv).x)*2.-1.,1.); vec3 fin=(uMundo*vec4(v.xyz/v.w,1.)).xyz;
          vec3 dir=fin-uOjo; float largo=min(length(dir),20.); dir=normalize(dir);
          float paso=largo/16.; float x=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          vec3 suma=vec3(0.); float pasa=1.; vec3 sol=normalize(vec3(6.,9.,3.6));
          for(int i=0;i<16;i++){
            vec3 p=uOjo+dir*paso*(float(i)+x);
            float n=r(p.xz*.045+vec2(uT*.006,p.y*.03))*.65+r(p.xy*.07-vec2(uT*.009,p.z*.02))*.55;
            float d=uNivel*(.012+.085*exp(-max(0.,p.y-uPiso)*.75))*smoothstep(.35,.95,n)*smoothstep(1.,4.,distance(p,uOjo));
            float a=1.-exp(-d*paso); suma+=pasa*a*uAire*.9; pasa*=1.-a;
            // Luz volumétrica: rayos que bajan desde la luz principal. El corte en franjas
            // depende sólo de la distancia al eje, por eso siguen la dirección de la luz.
            if(uHaz>0.){ vec3 eje=p-sol*dot(p,sol); vec2 e=vec2(dot(eje,normalize(vec3(sol.z,0.,-sol.x))),dot(eje,normalize(cross(sol,vec3(sol.z,0.,-sol.x)))));
              float franja=smoothstep(.25,.9,r(e*.11+vec2(uT*.004,.3)));
              suma+=pasa*uLuz*uHaz*paso*.015*exp(-dot(e,e)*.05)*franja*smoothstep(uPiso-.1,uPiso+.6,p.y)*(1.-exp(-distance(p,uOjo)*.3)); }
          }
          gl_FragColor=vec4(suma,pasa);
        }`,
    });
    this.junta = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tNiebla: { value: this.chico.texture } }, vertexShader: VERTICE, depthTest: false, depthWrite: false,
      fragmentShader: "varying vec2 vUv; uniform sampler2D tDiffuse,tNiebla; void main(){ vec4 n=texture2D(tNiebla,vUv); gl_FragColor=vec4(texture2D(tDiffuse,vUv).rgb*n.a+n.rgb,1.); }",
    });
  }
  setSize(w: number, h: number) { this.chico.setSize(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 3))); }
  render(r: THREE.WebGLRenderer, escribe: THREE.WebGLRenderTarget, lee: THREE.WebGLRenderTarget) {
    this.marcha.uniforms.uInv.value.copy(this.camara.projectionMatrixInverse);
    this.marcha.uniforms.uMundo.value.copy(this.camara.matrixWorld);
    this.marcha.uniforms.uOjo.value.setFromMatrixPosition(this.camara.matrixWorld);
    r.setRenderTarget(this.chico); this.quad.material = this.marcha; this.quad.render(r);
    this.junta.uniforms.tDiffuse.value = lee.texture;
    r.setRenderTarget(this.renderToScreen ? null : escribe); this.quad.material = this.junta; this.quad.render(r);
  }
  dispose() { this.chico.dispose(); this.marcha.dispose(); this.junta.dispose(); this.quad.dispose(); }
}

// ─── 4, 10, 11 y 12: oclusión, niebla, resplandor y tonos, en ese orden ──────

/** El filtro de three para la oclusión trae ruido con Math.random(): se cambia por uno fijo. */
function ruidoFijo(): THREE.DataTexture {
  const L = 64, d = new Uint8Array(L * L * 4);
  for (let i = 0; i < L * L; i++) for (let k = 0; k < 4; k++) d[i * 4 + k] = Math.floor(azarFijo(i % L, Math.floor(i / L) + k * 97) * 255);
  const t = new THREE.DataTexture(d, L, L);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}

export function crearTuberia(gl: THREE.WebGLRenderer, escena: THREE.Scene, camara: THREE.PerspectiveCamera, w: number, h: number, n: Niveles, o: { piso: number; luz: THREE.Color; aire: THREE.Color; uT: { value: number } }) {
  const px = gl.getPixelRatio();
  const c = new EffectComposer(gl, new THREE.WebGLRenderTarget(w * px, h * px, { type: THREE.HalfFloatType, samples: 4 }));
  // La escena se dibuja siempre en renderTarget2: el otro no necesita suavizado (ahorra memoria de video).
  c.renderTarget1.samples = 0;
  c.addPass(new RenderPass(escena, camara));
  if (n.oclusion > 0 || n.niebla > 0 || n.luz > 0) {
    const ao = new GTAOPass(escena, camara, w * px, h * px);
    ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 8, rings: 2, samples: 12 });
    ao.pdNoiseTexture.dispose();
    ao.pdNoiseTexture = ruidoFijo();
    ao.pdMaterial.uniforms.tNoise.value = ao.pdNoiseTexture;
    ao.blendIntensity = Math.min(1, n.oclusion * 0.85);
    // Los halos son cuadrados transparentes: si entran en la cuenta, dejan un recuadro negro.
    const conHalos = ao.render.bind(ao);
    ao.render = (...a) => {
      const ocultos: THREE.Object3D[] = [];
      escena.traverseVisible((x) => { if ((x as THREE.Sprite).isSprite || x.userData.esPolvo) ocultos.push(x); });
      ocultos.forEach((x) => { x.visible = false; });
      conHalos(...a);
      ocultos.forEach((x) => { x.visible = true; });
    };
    c.addPass(ao);
    if (n.niebla > 0 || n.luz > 0) c.addPass(new PaseNiebla(camara, (ao as unknown as { depthTexture: THREE.Texture }).depthTexture, n.niebla, n.luz, o.piso, o.luz, o.aire, o.uT));
  }
  if (n.resplandor > 0) c.addPass(new UnrealBloomPass(new THREE.Vector2(w * px, h * px), 0.5 * n.resplandor, 0.55, 0.82));
  c.addPass(new OutputPass());
  c.setPixelRatio(px);
  c.setSize(w, h);
  gl.toneMapping = n.aces > 0 ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  gl.toneMappingExposure = n.aces > 0 ? 1.05 : 1;
  return { dibujar: () => { c.writeBuffer = c.renderTarget1; c.readBuffer = c.renderTarget2; c.render(1 / 30); }, soltar: () => { c.passes.forEach((p) => p.dispose()); c.dispose(); } };
}
