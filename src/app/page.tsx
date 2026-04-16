import Link from "next/link";
import { BRAND } from "@/lib/brand";

export default function Home() {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center"
      style={{ background: BRAND.colors.lightGray, fontFamily: `${BRAND.fonts.body}, sans-serif` }}
    >
      {/* Logo area */}
      <div style={{ textAlign: "center", marginBottom: 48 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginBottom: 8 }}>
          <div
            style={{
              width: 12,
              height: 48,
              background: `linear-gradient(180deg, ${BRAND.colors.primaryDark} 0%, ${BRAND.colors.primary} 100%)`,
              borderRadius: 6,
            }}
          />
          <h1 style={{ fontSize: 36, fontWeight: 700, color: BRAND.colors.navy, margin: 0 }}>
            Total Edit
          </h1>
        </div>
        <p style={{ color: BRAND.colors.gray, fontSize: 15 }}>Content Studio · All Aideas</p>
      </div>

      {/* Feature cards */}
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", justifyContent: "center" }}>
        {/* Feature 1 */}
        <Link href="/post/new" style={{ textDecoration: "none" }}>
          <div
            style={{
              width: 280,
              padding: 32,
              borderRadius: 20,
              background: BRAND.colors.white,
              boxShadow: "0 4px 24px rgba(0,0,0,0.08)",
              cursor: "pointer",
              borderTop: `4px solid ${BRAND.colors.primary}`,
              transition: "transform 0.2s",
            }}
          >
            <div style={{ fontSize: 40, marginBottom: 16 }}>📸</div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 8 }}>
              Crear publicación
            </h2>
            <p style={{ fontSize: 14, color: BRAND.colors.gray, lineHeight: 1.6, marginBottom: 16 }}>
              Texto → Carrusel Instagram + PDF LinkedIn. IA genera los slides respetando el brand de All Aideas.
            </p>
            <div
              style={{
                display: "inline-block",
                padding: "8px 16px",
                borderRadius: 8,
                background: `linear-gradient(135deg, ${BRAND.colors.primaryDark} 0%, ${BRAND.colors.primary} 100%)`,
                color: BRAND.colors.white,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              Nueva publicación →
            </div>
          </div>
        </Link>

        {/* Feature 2 — Video */}
        <Link href="/video/new" style={{ textDecoration: "none" }}>
          <div
            style={{
              width: 280,
              padding: 32,
              borderRadius: 20,
              background: BRAND.colors.white,
              boxShadow: "0 4px 24px rgba(0,0,0,0.08)",
              cursor: "pointer",
              borderTop: `4px solid ${BRAND.colors.navy}`,
              transition: "transform 0.2s",
            }}
          >
            <div style={{ fontSize: 40, marginBottom: 16 }}>🎬</div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: BRAND.colors.navy, marginBottom: 8 }}>
              Editar video
            </h2>
            <p style={{ fontSize: 14, color: BRAND.colors.gray, lineHeight: 1.6, marginBottom: 16 }}>
              Subtítulos automáticos con Whisper, split-screen, zoom dinámico y efectos visuales con Remotion.
            </p>
            <div
              style={{
                display: "inline-block",
                padding: "8px 16px",
                borderRadius: 8,
                background: `linear-gradient(135deg, ${BRAND.colors.navy} 0%, #1a1e5e 100%)`,
                color: BRAND.colors.white,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              Nuevo video →
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}
