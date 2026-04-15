"use client";

import { BRAND } from "@/lib/brand";
import type { Slide, SlideType } from "@/lib/types";

interface SlideRendererProps {
  slide: Slide;
  index: number;
  total: number;
  onClick?: () => void;
}

const typeStyles: Record<SlideType, { bg: string; titleColor: string; bodyColor: string }> = {
  hook: {
    bg: `linear-gradient(135deg, ${BRAND.colors.primaryDark} 0%, ${BRAND.colors.primary} 100%)`,
    titleColor: BRAND.colors.white,
    bodyColor: "rgba(255,255,255,0.9)",
  },
  content: {
    bg: BRAND.colors.white,
    titleColor: BRAND.colors.navy,
    bodyColor: BRAND.colors.dark,
  },
  stat: {
    bg: BRAND.colors.navy,
    titleColor: BRAND.colors.primary,
    bodyColor: BRAND.colors.white,
  },
  quote: {
    bg: BRAND.colors.lightGray,
    titleColor: BRAND.colors.navy,
    bodyColor: BRAND.colors.dark,
  },
  cta: {
    bg: `linear-gradient(135deg, ${BRAND.colors.navy} 0%, #1B1464 100%)`,
    titleColor: BRAND.colors.primary,
    bodyColor: BRAND.colors.white,
  },
};

export function SlideRenderer({ slide, index, total, onClick }: SlideRendererProps) {
  const styles = typeStyles[slide.type];

  return (
    <div
      onClick={onClick}
      className="relative cursor-pointer hover:scale-105 transition-transform duration-200"
      style={{
        width: 320,
        height: 320,
        background: styles.bg,
        borderRadius: BRAND.slide.borderRadius,
        padding: 32,
        display: "flex",
        flexDirection: "column",
        justifyContent: slide.type === "stat" ? "center" : "space-between",
        alignItems: slide.type === "stat" ? "center" : "flex-start",
        boxShadow: "0 4px 24px rgba(0,0,0,0.12)",
        fontFamily: `${BRAND.fonts.heading}, sans-serif`,
        overflow: "hidden",
      }}
    >
      {/* Slide number */}
      <div
        style={{
          position: "absolute",
          top: 12,
          right: 16,
          fontSize: 11,
          color: slide.type === "hook" || slide.type === "cta" || slide.type === "stat"
            ? "rgba(255,255,255,0.5)"
            : "rgba(0,0,0,0.3)",
          fontWeight: 400,
        }}
      >
        {index + 1}/{total}
      </div>

      {/* Orange accent bar (non-hook slides) */}
      {slide.type !== "hook" && slide.type !== "cta" && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: 6,
            height: "100%",
            background: `linear-gradient(180deg, ${BRAND.colors.primaryDark} 0%, ${BRAND.colors.primary} 100%)`,
            borderTopLeftRadius: BRAND.slide.borderRadius,
            borderBottomLeftRadius: BRAND.slide.borderRadius,
          }}
        />
      )}

      {/* Emoji */}
      {slide.emoji && (
        <div style={{ fontSize: slide.type === "stat" ? 40 : 32, marginBottom: 8 }}>
          {slide.emoji}
        </div>
      )}

      {/* Stat highlight */}
      {slide.type === "stat" && slide.highlight && (
        <div
          style={{
            fontSize: 64,
            fontWeight: 700,
            color: styles.titleColor,
            lineHeight: 1,
            marginBottom: 8,
            textAlign: "center",
          }}
        >
          {slide.highlight}
        </div>
      )}

      {/* Title */}
      <div
        style={{
          fontSize: slide.type === "hook" ? 28 : slide.type === "quote" ? 22 : 20,
          fontWeight: 700,
          color: styles.titleColor,
          lineHeight: 1.2,
          marginBottom: 12,
          marginLeft: slide.type !== "hook" && slide.type !== "cta" && slide.type !== "stat" ? 12 : 0,
        }}
      >
        {slide.title}
      </div>

      {/* Body */}
      {slide.body && (
        <div
          style={{
            fontSize: slide.type === "quote" ? 16 : 14,
            fontWeight: slide.type === "quote" ? 300 : 400,
            color: styles.bodyColor,
            lineHeight: 1.5,
            marginLeft: slide.type !== "hook" && slide.type !== "cta" && slide.type !== "stat" ? 12 : 0,
          }}
        >
          {slide.body}
        </div>
      )}

      {/* Logo bottom right */}
      <div
        style={{
          position: "absolute",
          bottom: 16,
          right: 16,
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: 1,
          color: slide.type === "hook" || slide.type === "cta" || slide.type === "stat"
            ? "rgba(255,255,255,0.4)"
            : `${BRAND.colors.primary}80`,
        }}
      >
        ALL AIDEAS
      </div>
    </div>
  );
}
