"use client";

// Bot del editor. Escribís o hablás, se traduce a operaciones y se aplican solas.
// Todo queda editable a mano y se puede deshacer.

import { useCallback, useEffect, useRef, useState } from "react";
import { BRAND } from "@/lib/brand";
import { entenderLocal, validarOps, type Op, type PedidoBot } from "@/lib/asistente";
import type { Hallazgo } from "@/lib/busqueda";
import type { TopVisual } from "@/lib/video-types";

interface Mensaje { de: "vos" | "bot"; texto: string; hechos?: string[]; fallas?: string[]; opciones?: { id: string; n: number; consulta: string; hallazgos: Hallazgo[] }[]; deshacer?: boolean }
export interface ResultadoOps { hechos: string[]; fallas: string[] }

interface Props {
  visuals: TopVisual[];
  cabezal: () => number;
  armarPedido: (orden: string, cabezal: number) => Omit<PedidoBot, "historial">;
  /** Aplica ya con los hallazgos puestos. `ids` = segmentos tal como se veían al pedir. */
  aplicar: (ops: Op[], ids: string[]) => Promise<ResultadoOps>;
  ponerOpcion: (id: string, h: Hallazgo) => void;
  deshacer: (veces?: number) => number;
  rehacer: () => number;
  puede: { deshacer: boolean; rehacer: boolean };
}

// La API de voz del navegador no está en los tipos de TypeScript.
interface Reconocedor { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
const reconocedor = (): (new () => Reconocedor) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const EJEMPLOS = ["Poneme un video de camiones acá", "Acá quiero un 3D de una red neuronal", "Más zoom en todas las fotos", "Buscá un GIF de Kuramoto en el 3", "Inventame un 3D de tanques que se llenan", "Dejá más videos y menos texto"];
const ORDINAL: Record<string, number> = { primera: 0, primero: 0, segunda: 1, segundo: 1, tercera: 2, tercero: 2, cuarta: 3, cuarto: 3, quinta: 4, quinto: 4, ultima: -1, ultimo: -1 };

export function AsistentePanel({ visuals, cabezal, armarPedido, aplicar, ponerOpcion, deshacer, rehacer, puede }: Props) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState<string | null>(null);
  const [oyendo, setOyendo] = useState(false);
  const [hayVoz, setHayVoz] = useState(false);
  const historial = useRef<PedidoBot["historial"]>([]);
  const rec = useRef<Reconocedor | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  useEffect(() => { setHayVoz(!!reconocedor()); return () => rec.current?.stop(); }, []);
  useEffect(() => { lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: "smooth" }); }, [mensajes, pensando]);

  const decir = useCallback((m: Mensaje) => setMensajes((p) => [...p.slice(-30), m]), []);

  const ejecutar = useCallback(async (orden: string) => {
    const o = orden.trim();
    if (!o || pensando) return;
    setTexto("");
    decir({ de: "vos", texto: o });
    const ids = visuals.map((v) => v.id ?? "");
    const seg = cabezal();
    try {
      // "Poneme la segunda": elige entre lo último que se mostró.
      const ult = [...mensajes].reverse().find((m) => m.opciones?.length)?.opciones?.at(-1);
      const cual = o.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/\b(?:la|el) (primer[oa]|segund[oa]|tercer[oa]|cuart[oa]|quint[oa]|ultim[oa])\b(?! (?:segmento|parte|escena|toma))/);
      if (ult && cual && o.split(/\s+/).length <= 9) {
        const k = ORDINAL[cual[1]];
        const h = ult.hallazgos.at(k);
        if (h) { ponerOpcion(ult.id, h); decir({ de: "bot", texto: `Listo, puse esa en el ${ult.n}.`, deshacer: true }); return; }
      }

      let ops: Op[] | null = entenderLocal(o, visuals, seg);
      let respuesta = "";
      let rechazos: string[] = [];
      if (!ops) {
        setPensando("Pensando cómo hacerlo…");
        const res = await fetch("/api/video/asistente", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...armarPedido(o, seg), historial: historial.current }) });
        const d = (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as { ops?: unknown[]; respuesta?: string; rechazos?: string[]; error?: string; detail?: string; hint?: string };
        if (!res.ok) { decir({ de: "bot", texto: `${d.error ?? "No pude"}. ${d.hint ?? ""}`, fallas: d.detail ? [d.detail] : undefined }); return; }
        const v = validarOps(d.ops ?? [], visuals.length);
        ops = v.ops; respuesta = d.respuesta ?? ""; rechazos = [...(d.rechazos ?? []), ...v.rechazos];
      }

      const atras = ops.find((x) => x.op === "deshacer");
      if (atras) { const k = deshacer("veces" in atras ? atras.veces : 1); decir({ de: "bot", texto: k > 0 ? (k === 1 ? "Listo, volví atrás." : `Listo, volví ${k} pasos.`) : "No hay nada para deshacer." }); return; }
      if (ops.some((x) => x.op === "rehacer")) { decir({ de: "bot", texto: rehacer() > 0 ? "Listo, lo volví a poner." : "No hay nada para rehacer." }); return; }

      // Buscar todo antes de tocar el video: así cada orden es UN paso para deshacer.
      const busquedas = ops.filter((x): x is Extract<Op, { op: "buscar" }> => x.op === "buscar");
      const opciones: NonNullable<Mensaje["opciones"]> = [];
      const motivos: string[] = [];
      if (busquedas.length > 0) {
        setPensando(busquedas.length === 1 ? `Buscando “${busquedas[0].consulta}”…` : `Buscando ${busquedas.length} cosas…`);
        const usados = new Set(visuals.map((v) => v.videoUrl ?? v.imageUrl ?? ""));
        const caja = new Map<string, Promise<{ hallazgos: Hallazgo[]; motivos: string[] }>>();
        const pedir = (b: (typeof busquedas)[number]) => {
          const k = `${b.fuente}|${b.consulta}`;
          if (!caja.has(k)) caja.set(k, fetch("/api/video/buscar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ consulta: b.consulta, fuente: b.fuente }) }).then(async (r) => { const d = await r.json(); return r.ok ? d : { hallazgos: [], motivos: [d.error] }; }).catch((e) => ({ hallazgos: [], motivos: [String(e)] })));
          return caja.get(k)!;
        };
        const rs = await Promise.all(busquedas.map(pedir));
        busquedas.forEach((b, i) => {
          const { hallazgos, motivos: m } = rs[i];
          const dura = visuals[(b.n as number) - 1]?.durationSec ?? 4;
          const libres = hallazgos.filter((h) => !usados.has(h.videoUrl ?? h.imageUrl ?? ""));
          b.hallazgo = b.opcion ? hallazgos[b.opcion - 1] : libres.find((h) => !h.videoUrl || (h.clipDurationSec ?? 99) >= dura) ?? libres[0] ?? hallazgos[0];
          if (b.hallazgo) usados.add(b.hallazgo.videoUrl ?? b.hallazgo.imageUrl ?? ""); else motivos.push(...m);
          if (hallazgos.length > 1 && opciones.length < 4) opciones.push({ id: ids[(b.n as number) - 1], n: b.n as number, consulta: b.consulta, hallazgos: hallazgos.slice(0, 10) });
        });
      }
      if (ops.some((x) => x.op === "regenerar")) setPensando("Armando todos los visuales de nuevo…");
      const r = ops.length > 0 ? await aplicar(ops, ids) : { hechos: [], fallas: [] };
      historial.current = [...historial.current, { orden: o, respuesta, ops: ops.map((x) => ({ ...x, hallazgo: undefined })) }].slice(-4);
      const fallas = [...r.fallas, ...motivos, ...rechazos];
      decir({
        de: "bot", hechos: r.hechos, fallas: fallas.length ? fallas : undefined, opciones: opciones.length ? opciones : undefined, deshacer: r.hechos.length > 0,
        texto: r.hechos.length === 0 && ops.length > 0 ? "No pude hacerlo." : respuesta || (r.hechos.length ? "Listo." : "No entendí qué querés cambiar. Decime qué y en qué segmento."),
      });
    } catch (e) {
      decir({ de: "bot", texto: /Failed to fetch|NetworkError/i.test(String(e)) ? "Total Edit no me contesta. Fijate que siga abierta la ventana negra; si se cerró, doble clic en “Abrir Total Edit”. Tu video sigue acá: no recargues la página." : "Se cortó antes de terminar. No cambié nada.", fallas: [`AsistentePanel → ejecutar: ${String(e).slice(0, 160)}`] });
    } finally { setPensando(null); }
  }, [visuals, cabezal, armarPedido, aplicar, ponerOpcion, deshacer, rehacer, pensando, mensajes, decir]);

  const hablar = () => {
    if (oyendo) { rec.current?.stop(); return; }
    const R = reconocedor();
    if (!R) return;
    const r = new R();
    rec.current = r;
    r.lang = "es-AR"; r.interimResults = true; r.continuous = false;
    let final = "";
    r.onresult = (e) => { const t = Array.from(e.results).map((x) => x[0].transcript).join(" "); setTexto(t); if (e.results[e.results.length - 1].isFinal) final = t; };
    r.onerror = (e) => { if (e.error !== "aborted" && e.error !== "no-speech") decir({ de: "bot", texto: e.error === "not-allowed" ? "El navegador no me deja usar el micrófono. Permitilo en el candado de la barra de direcciones." : `No te pude escuchar (${e.error}). Escribímelo.` }); };
    r.onend = () => { setOyendo(false); if (final.trim()) void ejecutar(final); };
    setOyendo(true);
    r.start();
  };

  const chico: React.CSSProperties = { padding: "7px 10px", fontSize: 13, borderRadius: 8, border: `1px solid ${BRAND.colors.lightGray}`, background: BRAND.colors.white, color: BRAND.colors.dark, cursor: "pointer" };
  return (
    <section data-qa="bot" aria-label="Bot del editor" style={{ flex: "1 1 300px", minWidth: 0, height: 560, display: "flex", flexDirection: "column", borderRadius: 14, border: `2px solid ${BRAND.colors.primary}`, background: BRAND.colors.white, overflow: "hidden" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: `${BRAND.colors.primary}18` }}>
        <strong style={{ flex: 1, fontSize: 15, color: BRAND.colors.navy }}>Decime qué cambio</strong>
        <button type="button" onClick={() => deshacer()} disabled={!puede.deshacer} style={{ ...chico, opacity: puede.deshacer ? 1 : 0.45 }}>↶ Deshacer</button>
        <button type="button" onClick={() => rehacer()} disabled={!puede.rehacer} aria-label="Rehacer" style={{ ...chico, opacity: puede.rehacer ? 1 : 0.45 }}>↷</button>
      </header>
      <div ref={lista} role="log" aria-live="polite" style={{ flex: mensajes.length ? "1 1 0" : "0 0 auto", minHeight: 0, overflowY: "auto", padding: mensajes.length ? "12px 14px 4px" : 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {mensajes.map((m, i) => (
          <div key={i} style={{ alignSelf: m.de === "vos" ? "flex-end" : "stretch", maxWidth: m.de === "vos" ? "88%" : "100%", fontSize: 14, lineHeight: 1.45, color: BRAND.colors.dark, ...(m.de === "vos" ? { background: `${BRAND.colors.primary}26`, borderRadius: 12, padding: "7px 12px" } : {}) }}>
            {m.texto}
            {m.hechos && m.hechos.length > 0 && <ul style={{ margin: "4px 0 0 18px", listStyle: "disc", fontSize: 13, color: "#166534" }}>{m.hechos.slice(0, 8).map((h, k) => <li key={k}>{h}</li>)}{m.hechos.length > 8 && <li>y {m.hechos.length - 8} más</li>}</ul>}
            {m.fallas && <div style={{ marginTop: 4, fontSize: 13, color: "#b3261e" }}>{m.fallas.slice(0, 5).join(" · ")}</div>}
            {m.opciones?.map((o) => (
              <div key={o.id + o.consulta} style={{ marginTop: 8 }}>
                <div style={{ fontSize: 12, color: BRAND.colors.gray, marginBottom: 4 }}>Otras opciones para el {o.n}:</div>
                <Galeria hallazgos={o.hallazgos} actual={visuals.find((v) => v.id === o.id)} onElegir={(h) => ponerOpcion(o.id, h)} />
              </div>
            ))}
          </div>
        ))}
        {pensando && <div role="status" style={{ fontSize: 14, color: BRAND.colors.gray }}>⏳ {pensando}</div>}
      </div>
      {mensajes.length === 0 && (
        <div style={{ flex: 1, display: "flex", flexWrap: "wrap", alignContent: "flex-start", gap: 8, padding: "14px 14px 0" }}>
          <p style={{ width: "100%", fontSize: 14, lineHeight: 1.5, color: BRAND.colors.dark, marginBottom: 4 }}>Hablame o escribime y lo cambio en el video. “Acá” es donde está parado el preview. Por ejemplo:</p>
          {EJEMPLOS.map((e) => <button type="button" key={e} onClick={() => setTexto(e)} style={{ ...chico, borderRadius: 999 }}>{e}</button>)}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void ejecutar(texto); }} style={{ display: "flex", gap: 8, padding: 14, alignItems: "flex-end" }}>
        {hayVoz && (
          <button type="button" onClick={hablar} aria-label={oyendo ? "Dejar de escuchar" : "Hablar"} title="Chrome usa el servicio de voz de Google para pasar lo que decís a texto." style={{ flex: "none", width: 46, height: 46, borderRadius: "50%", border: "none", cursor: "pointer", fontSize: 20, background: oyendo ? "#d93025" : BRAND.colors.navy, color: "#fff" }}>{oyendo ? "■" : "🎤"}</button>
        )}
        <textarea
          value={texto} rows={1} aria-label="Qué querés cambiar"
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ejecutar(texto); } }}
          placeholder={oyendo ? "Te escucho…" : "Pedime un cambio"}
          style={{ flex: 1, minWidth: 0, minHeight: 46, maxHeight: 120, resize: "vertical", padding: "11px 12px", fontSize: 15, borderRadius: 10, border: `1px solid ${BRAND.colors.gray}`, color: BRAND.colors.dark, background: BRAND.colors.white }}
        />
        <button type="submit" disabled={!texto.trim() || !!pensando} style={{ flex: "none", height: 46, padding: "0 16px", borderRadius: 10, border: "none", fontWeight: 800, fontSize: 14, cursor: "pointer", color: "#fff", background: BRAND.colors.primaryDark, opacity: !texto.trim() || pensando ? 0.5 : 1 }}>Hacelo</button>
      </form>
    </section>
  );
}

/** Miniaturas para elegir. Los videos se mueven al pasar el mouse. */
export function Galeria({ hallazgos, actual, onElegir }: { hallazgos: Hallazgo[]; actual?: TopVisual; onElegir: (h: Hallazgo) => void }) {
  return (
    <div data-qa="galeria" style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6 }}>
      {hallazgos.map((h, i) => {
        const url = h.videoUrl ?? h.imageUrl;
        const puesto = !!url && (actual?.videoUrl === url || actual?.imageUrl === url);
        return (
          <button type="button" key={i} onClick={() => onElegir(h)} aria-label={`Opción ${i + 1}: ${h.titulo ?? h.query}`} aria-pressed={puesto} title={`${h.titulo ?? h.query} · ${h.credit}`}
            onMouseEnter={(e) => void e.currentTarget.querySelector("video")?.play().catch(() => {})} onMouseLeave={(e) => e.currentTarget.querySelector("video")?.pause()}
            style={{ position: "relative", flex: "none", width: 92, height: 92, padding: 0, borderRadius: 10, overflow: "hidden", cursor: "pointer", background: "#111", border: `3px solid ${puesto ? BRAND.colors.primary : "transparent"}` }}>
            {h.videoUrl
              ? <video src={h.videoUrl} poster={h.miniatura || undefined} muted loop playsInline preload={h.miniatura ? "none" : "metadata"} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src={h.miniatura || h.imageUrl} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
            <span style={{ position: "absolute", left: 4, bottom: 4, fontSize: 11, fontWeight: 700, color: "#fff", background: "rgba(0,0,0,.65)", borderRadius: 5, padding: "1px 5px" }}>{i + 1}{h.videoUrl ? ` · ${Math.round(h.clipDurationSec ?? 0)}s` : ""}</span>
          </button>
        );
      })}
    </div>
  );
}
