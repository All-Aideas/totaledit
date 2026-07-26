"use client";

import { AbsoluteFill, Img } from "remotion";
import { loadFont } from "@remotion/google-fonts/Montserrat";
import type { SlideWithStatus, ThemeId, BrandKit } from "../lib/types";
import { THEMES, DEFAULT_THEME } from "../lib/themes";

// Carga Montserrat para que renderice correctamente en preview y en server-side render (.mp4/.webm)
loadFont();

const SLIDE_W = 1080;
const SLIDE_H = 1080;

// Hex → rgba helper
function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

interface Props {
  slide: SlideWithStatus;
  index: number;
  total: number;
  themeId?: ThemeId;
  brandKit?: BrandKit;
  speakerName?: string;   // nombre visible en lower third (hook slide)
  speakerHandle?: string; // handle o cargo
  fontScale?: number;     // multiplicador de tamanio de fuente (0.6-1.4, default 1)
  imagePercent?: number;  // opacidad de la imagen de fondo (0-100, default 55)
  noEmoji?: boolean;      // si true, no renderiza el bloque emoji
  overlayOpacity?: number;  // opacidad del overlay degradado (0-100, default 70)
  overlayAngle?: number;    // angulo del gradiente (0-360, default 0 = abajo→arriba)
  overlayColor?: string;    // color custom hex; si undefined usa color del tema
  imagePosX?: number;       // posicion horizontal de la imagen (0-100, default 50 = centro)
  imagePosY?: number;       // posicion vertical de la imagen (0-100, default 50 = centro)
  imageZoom?: number;       // zoom de la imagen (1.0-2.5, default 1.0)
}

export function SlideComposition({ slide, index, total, themeId, brandKit, speakerName, speakerHandle, fontScale = 1, imagePercent = 55, noEmoji = false, overlayOpacity = 70, overlayAngle = 0, overlayColor, imagePosX = 50, imagePosY = 50, imageZoom = 1 }: Props) {
  const theme = THEMES[themeId ?? DEFAULT_THEME];

  // Brand kit sobreescribe colores del tema
  const accentColor = brandKit ? brandKit.primary : `#${theme.accent}`;
  const secondaryColor = brandKit ? brandKit.secondary : `#${theme.accentDark}`;
  const barGradient = brandKit
    ? `linear-gradient(90deg, ${brandKit.secondary}, ${brandKit.primary})`
    : theme.barGradient;
  const statColor = brandKit ? brandKit.primary : theme.statColor;
  const quoteMarkColor = brandKit ? brandKit.primary : theme.quoteMarkColor;

  // Overlay: color base del tema/brandkit, sobreescrito por overlayColor si está definido
  const overlayBaseHex = overlayColor
    ?? (brandKit ? brandKit.secondary : undefined);
  const overlayGradient = overlayBaseHex
    ? `linear-gradient(${overlayAngle}deg, ${hexToRgba(overlayBaseHex, overlayOpacity / 100)}, rgba(0,0,0,0))`
    : `linear-gradient(${overlayAngle}deg, rgba(0,0,0,${overlayOpacity / 100}), rgba(0,0,0,0))`;

  const watermark = brandKit?.name ?? "ALL AIDEAS";

  const isHook  = slide.type === "hook";
  const isStat  = slide.type === "stat";
  const isQuote = slide.type === "quote";

  return (
    <AbsoluteFill style={{ width: SLIDE_W, height: SLIDE_H, fontFamily: "Montserrat, sans-serif", overflow: "hidden" }}>

      {/* Background image or fallback gradient */}
      {slide.imageUrl ? (
        <Img
          src={slide.imageUrl}
          style={{
            position: "absolute", inset: 0,
            width: "100%", height: "100%",
            objectFit: "cover",
            objectPosition: `${imagePosX}% ${imagePosY}%`,
            transform: `scale(${imageZoom})`,
            transformOrigin: `${imagePosX}% ${imagePosY}%`,
            opacity: imagePercent / 100,
          }}
        />
      ) : (
        <div style={{ position: "absolute", inset: 0, background: theme.bgFallback }} />
      )}

      {/* Gradient overlay */}
      <div style={{ position: "absolute", inset: 0, background: overlayGradient }} />

      {/* Accent bar top */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 8, background: barGradient }} />

      {/* Content */}
      <AbsoluteFill style={{ padding: 80, display: "flex", flexDirection: "column", justifyContent: "center", color: "#FFFFFF" }}>

        {/* Slide number */}
        <div style={{ fontSize: 22, fontWeight: 700, opacity: 0.6, marginBottom: 32, letterSpacing: 2 }}>
          {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </div>

        {/* Emoji */}
        {!noEmoji && slide.emoji && (
          <div style={{ fontSize: Math.round((isHook ? 100 : 72) * fontScale), lineHeight: 1, marginBottom: 32 }}>
            {slide.emoji}
          </div>
        )}

        {/* STAT highlight */}
        {isStat && slide.highlight && (
          <div style={{ fontSize: Math.round(120 * fontScale), fontWeight: 900, lineHeight: 1, color: statColor, marginBottom: 16, textShadow: "0 4px 24px rgba(0,0,0,0.4)" }}>
            {slide.highlight}
          </div>
        )}

        {/* Title */}
        <div style={{
          fontSize: Math.round((isHook ? 80 : isStat ? 40 : 64) * fontScale),
          fontWeight: 900,
          lineHeight: 1.1,
          marginBottom: 32,
          textShadow: "0 2px 16px rgba(0,0,0,0.5)",
          fontStyle: isQuote ? "italic" : "normal",
        }}>
          {isQuote && <span style={{ color: quoteMarkColor, fontSize: "1.4em", lineHeight: 0.5 }}>{'"'}</span>}
          {slide.title}
          {isQuote && <span style={{ color: quoteMarkColor, fontSize: "1.4em", lineHeight: 0.5 }}>{'"'}</span>}
        </div>

        {/* Body */}
        <div style={{
          fontSize: Math.round((isHook ? 36 : 30) * fontScale),
          lineHeight: 1.5,
          opacity: 0.92,
          maxWidth: 800,
          textShadow: "0 1px 8px rgba(0,0,0,0.4)",
        }}>
          {slide.body}
        </div>
      </AbsoluteFill>

      {/* Logo brand kit */}
      {brandKit?.logoUrl && (
        <Img
          src={brandKit.logoUrl}
          style={{ position: "absolute", bottom: 32, right: 56, height: 48, width: "auto", objectFit: "contain", opacity: 0.85 }}
        />
      )}

      {/* Watermark */}
      {!brandKit?.logoUrl && (
        <div style={{ position: "absolute", bottom: 36, right: 60, fontSize: 22, fontWeight: 700, opacity: 0.5, letterSpacing: 3, color: "#FFFFFF" }}>
          {watermark}
        </div>
      )}

      {/* Lower third — nombre + handle del speaker (solo en hook slide o si speakerName presente) */}
      {speakerName && (slide.type === "hook" || index === 0) && (
        <div style={{
          position: "absolute", bottom: 52, left: 0,
          display: "flex", alignItems: "stretch",
        }}>
          <div style={{ width: 6, background: accentColor }} />
          <div style={{
            background: "rgba(0,0,0,0.72)",
            padding: "10px 24px 10px 16px",
          }}>
            <div style={{ fontSize: 28, fontWeight: 900, color: "#FFFFFF", letterSpacing: -0.5, lineHeight: 1.1 }}>
              {speakerName}
            </div>
            {speakerHandle && (
              <div style={{ fontSize: 20, fontWeight: 600, color: accentColor, marginTop: 3, letterSpacing: 0.3 }}>
                {speakerHandle}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom accent bar */}
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 6, background: barGradient }} />
    </AbsoluteFill>
  );
}

