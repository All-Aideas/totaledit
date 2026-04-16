"use client";

import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  Video,
  interpolate,
  spring,
  Sequence,
} from "remotion";
import { BRAND } from "@/lib/brand";
import type { TranscriptionResult, VideoAnalysis, VideoForm } from "@/lib/video-types";

// ─── Props ────────────────────────────────────────────────────────────────────

export interface VideoCompositionProps {
  videoUrl: string;
  transcription: TranscriptionResult;
  analysis: VideoAnalysis;
  form: VideoForm;
}

// ─── Subtitle word ────────────────────────────────────────────────────────────

function SubtitleWord({
  word, startFrame, endFrame, isActive,
}: { word: string; startFrame: number; endFrame: number; isActive: boolean }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const opacity = interpolate(frame, [startFrame, startFrame + 3], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const scale = spring({ frame: frame - startFrame, fps, config: { damping: 12, stiffness: 200 } });

  return (
    <span style={{
      display: "inline-block",
      opacity,
      transform: `scale(${interpolate(scale, [0, 1], [0.8, 1])})`,
      color: isActive ? BRAND.colors.primary : BRAND.colors.white,
      fontWeight: isActive ? 900 : 700,
      fontSize: isActive ? 52 : 46,
      textShadow: "0 2px 12px rgba(0,0,0,0.8)",
      margin: "0 6px",
      transition: "color 0.1s",
    }}>
      {word}
    </span>
  );
}

// ─── Subtitles layer ──────────────────────────────────────────────────────────

function SubtitlesLayer({ transcription }: { transcription: TranscriptionResult }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  // Find active word index
  const activeIdx = transcription.words.findIndex(
    (w) => currentSec >= w.start && currentSec <= w.end
  );

  // Show a window of ±3 words around active
  const windowStart = Math.max(0, activeIdx - 2);
  const windowEnd = Math.min(transcription.words.length - 1, activeIdx + 4);
  const visibleWords = transcription.words.slice(windowStart, windowEnd + 1);

  if (activeIdx < 0 && currentSec > 0.5) return null;

  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 120, pointerEvents: "none" }}>
      <div style={{
        maxWidth: "85%",
        textAlign: "center",
        lineHeight: 1.3,
        background: "rgba(0,0,0,0.35)",
        borderRadius: 16,
        padding: "12px 24px",
      }}>
        {visibleWords.map((w, i) => (
          <SubtitleWord
            key={windowStart + i}
            word={w.word}
            startFrame={Math.round(w.start * fps)}
            endFrame={Math.round(w.end * fps)}
            isActive={windowStart + i === activeIdx}
          />
        ))}
      </div>
    </AbsoluteFill>
  );
}

// ─── B&W + Zoom effect ────────────────────────────────────────────────────────

function EffectsLayer({ analysis, fps }: { analysis: VideoAnalysis; fps: number }) {
  const frame = useCurrentFrame();
  const currentSec = frame / fps;

  const activeEffects = analysis.effects.filter(
    (e) => currentSec >= e.startSec && currentSec <= e.endSec
  );

  const hasBW = activeEffects.some((e) => e.type === "bw");
  const hasZoom = activeEffects.some((e) => e.type === "zoom");

  const zoomScale = hasZoom
    ? interpolate(frame % 30, [0, 15, 30], [1, 1.08, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 1;

  return (
    <AbsoluteFill style={{
      filter: hasBW ? "grayscale(100%) contrast(1.1)" : undefined,
      transform: `scale(${zoomScale})`,
      pointerEvents: "none",
    }} />
  );
}

// ─── Highlight flash ──────────────────────────────────────────────────────────

function HighlightLayer({ analysis, fps }: { analysis: VideoAnalysis; fps: number }) {
  const frame = useCurrentFrame();
  const currentSec = frame / fps;

  const isHighlight = analysis.effects.some(
    (e) => e.type === "highlight" && currentSec >= e.startSec && currentSec <= e.startSec + 0.3
  );

  if (!isHighlight) return null;

  const flashOpacity = interpolate(
    (currentSec % 0.3) / 0.3,
    [0, 0.1, 0.5, 1],
    [0, 0.4, 0.2, 0]
  );

  return (
    <AbsoluteFill style={{
      background: `rgba(255, 147, 30, ${flashOpacity})`,
      pointerEvents: "none",
    }} />
  );
}

// ─── Branding overlay ─────────────────────────────────────────────────────────

function BrandingLayer({ title }: { title: string }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 20], [0, 1], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* Top bar */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, height: 6,
        background: `linear-gradient(90deg, ${BRAND.colors.primaryDark}, ${BRAND.colors.primary})`,
        opacity,
      }} />
      {/* Watermark */}
      <div style={{
        position: "absolute", top: 24, right: 24,
        fontSize: 20, fontWeight: 900, color: BRAND.colors.white,
        opacity: opacity * 0.6, letterSpacing: 3,
        textShadow: "0 1px 6px rgba(0,0,0,0.6)",
      }}>
        ALL AIDEAS
      </div>
    </AbsoluteFill>
  );
}

// ─── Main composition ─────────────────────────────────────────────────────────

export function VideoComposition({ videoUrl, transcription, analysis, form }: VideoCompositionProps) {
  const { fps, width, height } = useVideoConfig();

  return (
    <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
      {/* Base video */}
      <Video src={videoUrl} style={{ width: "100%", height: "100%", objectFit: "cover" }} />

      {/* Effects (BW / zoom) — applied as CSS filters on overlay */}
      <EffectsLayer analysis={analysis} fps={fps} />

      {/* Highlight flash */}
      <HighlightLayer analysis={analysis} fps={fps} />

      {/* Subtitles */}
      {form.subtitleStyle !== "none" && (
        <SubtitlesLayer transcription={transcription} />
      )}

      {/* Branding */}
      <BrandingLayer title={analysis.title} />
    </AbsoluteFill>
  );
}
