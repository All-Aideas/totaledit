import type { SlideType } from "./types";

export type ThemeId = "allaideas" | "dark" | "light" | "bold" | "minimal";

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  emoji: string;
  description: string;
  // Accent colors (hex, without #)
  accent: string;
  accentDark: string;
  // Overlay per slide type (rgba string)
  overlays: Record<SlideType, string>;
  // Background gradient when there's no image
  bgFallback: string;
  // Accent bars (CSS background value)
  barGradient: string;
  // Stat highlight number color (hex with #)
  statColor: string;
  // Quote mark color (hex with #)
  quoteMarkColor: string;
  // Preview gradient for the theme selector card
  previewGradient: string;
}

export const THEMES: Record<ThemeId, ThemeConfig> = {

  allaideas: {
    id: "allaideas",
    name: "All Aideas",
    emoji: "🟠",
    description: "Brand original — naranja y navy",
    accent: "FF931E",
    accentDark: "F15A24",
    overlays: {
      hook:    "rgba(255,147,30,0.72)",
      content: "rgba(46,49,146,0.68)",
      stat:    "rgba(46,49,146,0.80)",
      quote:   "rgba(30,30,30,0.62)",
      cta:     "rgba(46,49,146,0.85)",
    },
    bgFallback: "linear-gradient(135deg, #2E3192, #1a1e5e)",
    barGradient: "linear-gradient(90deg, #F15A24, #FF931E)",
    statColor: "#FF931E",
    quoteMarkColor: "#FF931E",
    previewGradient: "linear-gradient(135deg, #2E3192 0%, #FF931E 100%)",
  },

  dark: {
    id: "dark",
    name: "Dark",
    emoji: "🟣",
    description: "Oscuro premium — violeta y negro",
    accent: "A78BFA",
    accentDark: "7C3AED",
    overlays: {
      hook:    "rgba(88,28,135,0.82)",
      content: "rgba(15,10,30,0.85)",
      stat:    "rgba(15,10,30,0.88)",
      quote:   "rgba(30,15,60,0.78)",
      cta:     "rgba(88,28,135,0.88)",
    },
    bgFallback: "linear-gradient(135deg, #0D0D1A, #1A0533)",
    barGradient: "linear-gradient(90deg, #7C3AED, #A78BFA)",
    statColor: "#A78BFA",
    quoteMarkColor: "#A78BFA",
    previewGradient: "linear-gradient(135deg, #0D0D1A 0%, #7C3AED 100%)",
  },

  light: {
    id: "light",
    name: "Light",
    emoji: "🔵",
    description: "Clean profesional — azul cielo",
    accent: "0EA5E9",
    accentDark: "0284C7",
    overlays: {
      hook:    "rgba(14,165,233,0.80)",
      content: "rgba(2,132,199,0.72)",
      stat:    "rgba(3,105,161,0.80)",
      quote:   "rgba(15,23,42,0.65)",
      cta:     "rgba(14,165,233,0.85)",
    },
    bgFallback: "linear-gradient(135deg, #0369A1, #0EA5E9)",
    barGradient: "linear-gradient(90deg, #0284C7, #38BDF8)",
    statColor: "#7DD3FC",
    quoteMarkColor: "#7DD3FC",
    previewGradient: "linear-gradient(135deg, #0369A1 0%, #38BDF8 100%)",
  },

  bold: {
    id: "bold",
    name: "Bold",
    emoji: "🟢",
    description: "Vibrante y atrevido — verde esmeralda",
    accent: "10B981",
    accentDark: "059669",
    overlays: {
      hook:    "rgba(16,185,129,0.78)",
      content: "rgba(6,78,59,0.82)",
      stat:    "rgba(6,78,59,0.88)",
      quote:   "rgba(5,46,37,0.75)",
      cta:     "rgba(16,185,129,0.85)",
    },
    bgFallback: "linear-gradient(135deg, #064E3B, #10B981)",
    barGradient: "linear-gradient(90deg, #059669, #34D399)",
    statColor: "#6EE7B7",
    quoteMarkColor: "#34D399",
    previewGradient: "linear-gradient(135deg, #064E3B 0%, #10B981 100%)",
  },

  minimal: {
    id: "minimal",
    name: "Minimal",
    emoji: "⚫",
    description: "Ultra limpio — blanco y negro",
    accent: "FFFFFF",
    accentDark: "D1D5DB",
    overlays: {
      hook:    "rgba(0,0,0,0.78)",
      content: "rgba(15,15,15,0.82)",
      stat:    "rgba(15,15,15,0.88)",
      quote:   "rgba(0,0,0,0.70)",
      cta:     "rgba(0,0,0,0.85)",
    },
    bgFallback: "linear-gradient(135deg, #0a0a0a, #1f1f1f)",
    barGradient: "linear-gradient(90deg, #6B7280, #FFFFFF)",
    statColor: "#FFFFFF",
    quoteMarkColor: "#D1D5DB",
    previewGradient: "linear-gradient(135deg, #0a0a0a 0%, #4B5563 100%)",
  },
};

export const THEME_LIST = Object.values(THEMES);
export const DEFAULT_THEME: ThemeId = "allaideas";
