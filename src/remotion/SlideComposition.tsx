"use client";

import { AbsoluteFill, Img, staticFile } from "remotion";
import type { SlideWithStatus } from "@/lib/types";
import { BRAND } from "@/lib/brand";

const SLIDE_W = 1080;
const SLIDE_H = 1080;

// Overlay opacity per slide type
const OVERLAY: Record<string, string> = {
  hook:    "rgba(255,147,30,0.72)",
  content: "rgba(46,49,146,0.68)",
  stat:    "rgba(46,49,146,0.80)",
  quote:   "rgba(30,30,30,0.62)",
  cta:     "rgba(46,49,146,0.85)",
};

interface Props {
  slide: SlideWithStatus;
  index: number;
  total: number;
}

export function SlideComposition({ slide, index, total }: Props) {
  const overlay = OVERLAY[slide.type] ?? "rgba(0,0,0,0.6)";
  const isHook = slide.type === "hook";
  const isStat = slide.type === "stat";
  const isQuote = slide.type === "quote";

  return (
    <AbsoluteFill style={{ width: SLIDE_W, height: SLIDE_H, fontFamily: `${BRAND.fonts.body}, sans-serif`, overflow: "hidden" }}>

      {/* Background image */}
      {slide.imageUrl ? (
        <Img
          src={slide.imageUrl}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <div style={{ position: "absolute", inset: 0, background: isHook ? `linear-gradient(135deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})` : `linear-gradient(135deg, ${BRAND.colors.navy}, #1a1e5e)` }} />
      )}

      {/* Color overlay */}
      <div style={{ position: "absolute", inset: 0, background: overlay }} />

      {/* Orange accent bar (top) */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 8, background: `linear-gradient(90deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})` }} />

      {/* Content */}
      <AbsoluteFill style={{ padding: 80, display: "flex", flexDirection: "column", justifyContent: "center", color: BRAND.colors.white }}>

        {/* Slide number */}
        <div style={{ fontSize: 22, fontWeight: 700, opacity: 0.6, marginBottom: 32, letterSpacing: 2 }}>
          {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </div>

        {/* Emoji */}
        {slide.emoji && (
          <div style={{ fontSize: isHook ? 100 : 72, lineHeight: 1, marginBottom: 32 }}>
            {slide.emoji}
          </div>
        )}

        {/* STAT highlight */}
        {isStat && slide.highlight && (
          <div style={{ fontSize: 120, fontWeight: 900, lineHeight: 1, color: BRAND.colors.primary, marginBottom: 16, textShadow: "0 4px 24px rgba(0,0,0,0.4)" }}>
            {slide.highlight}
          </div>
        )}

        {/* Title */}
        <div style={{
          fontSize: isHook ? 80 : isStat ? 40 : 64,
          fontWeight: 900,
          lineHeight: 1.1,
          marginBottom: 32,
          textShadow: "0 2px 16px rgba(0,0,0,0.5)",
          fontStyle: isQuote ? "italic" : "normal",
        }}>
          {isQuote && <span style={{ color: BRAND.colors.primary, fontSize: "1.4em", lineHeight: 0.5 }}>"</span>}
          {slide.title}
          {isQuote && <span style={{ color: BRAND.colors.primary, fontSize: "1.4em", lineHeight: 0.5 }}>"</span>}
        </div>

        {/* Body */}
        <div style={{
          fontSize: isHook ? 36 : 30,
          lineHeight: 1.5,
          opacity: 0.92,
          maxWidth: 800,
          textShadow: "0 1px 8px rgba(0,0,0,0.4)",
        }}>
          {slide.body}
        </div>
      </AbsoluteFill>

      {/* Watermark */}
      <div style={{ position: "absolute", bottom: 36, right: 60, fontSize: 22, fontWeight: 700, opacity: 0.5, letterSpacing: 3, color: BRAND.colors.white }}>
        ALL AIDEAS
      </div>

      {/* Bottom accent bar */}
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 6, background: `linear-gradient(90deg, ${BRAND.colors.primary}, ${BRAND.colors.primaryDark})` }} />
    </AbsoluteFill>
  );
}
