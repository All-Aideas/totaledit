"use client";

import { BRAND } from "@/lib/brand";
import type { Stage } from "@/lib/types";

const STAGE_API_LABELS: Record<string, string> = {
  parse_body:       "Leyendo formulario",
  validate:         "Validando formulario",
  build_prompt:     "Construyendo prompt",
  gemini_call:      "Generando con Gemini AI",
  parse_response:   "Procesando respuesta",
  process_hashtags: "Procesando hashtags",
};

interface StageProgressProps {
  stages: Stage[];
  apiFailedStage?: string;
  apiDetail?: string;
}

const icons: Record<string, string> = {
  pending: "○",
  running: "◌",
  done:    "✓",
  error:   "✕",
};

const colors: Record<string, string> = {
  pending: BRAND.colors.gray,
  running: BRAND.colors.primary,
  done:    "#22C55E",
  error:   "#EF4444",
};

export function StageProgress({ stages, apiFailedStage, apiDetail }: StageProgressProps) {
  return (
    <div
      style={{
        background: BRAND.colors.white,
        borderRadius: 12,
        padding: "16px 20px",
        marginBottom: 16,
        boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
        fontFamily: `${BRAND.fonts.body}, sans-serif`,
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: BRAND.colors.gray, letterSpacing: 1, textTransform: "uppercase", marginBottom: 12 }}>
        Progreso de generación
      </div>

      {stages.map((stage, i) => (
        <div
          key={stage.id}
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            marginBottom: i < stages.length - 1 ? 8 : 0,
            opacity: stage.status === "pending" ? 0.4 : 1,
          }}
        >
          {/* Icon */}
          <div
            style={{
              width: 20,
              height: 20,
              borderRadius: "50%",
              background: stage.status === "done"
                ? "#22C55E"
                : stage.status === "error"
                ? "#EF4444"
                : stage.status === "running"
                ? BRAND.colors.primary
                : BRAND.colors.lightGray,
              color: stage.status === "pending" ? BRAND.colors.gray : BRAND.colors.white,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 11,
              fontWeight: 700,
              flexShrink: 0,
              animation: stage.status === "running" ? "pulse 1s infinite" : undefined,
            }}
          >
            {icons[stage.status]}
          </div>

          {/* Label + error */}
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: stage.status === "running" ? 700 : 400, color: colors[stage.status] }}>
              {stage.label}
              {stage.status === "running" && (
                <span style={{ marginLeft: 6, animation: "ellipsis 1.5s infinite" }}>...</span>
              )}
            </div>
            {stage.status === "error" && stage.error && (
              <div style={{ fontSize: 12, color: "#EF4444", marginTop: 2 }}>{stage.error}</div>
            )}
          </div>
        </div>
      ))}

      {/* API stage breakdown on error */}
      {apiFailedStage && (
        <div
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: 8,
            background: "#FEF2F2",
            borderLeft: `3px solid #EF4444`,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "#EF4444", marginBottom: 4 }}>
            Error en etapa API: <code>{STAGE_API_LABELS[apiFailedStage] ?? apiFailedStage}</code>
          </div>
          {apiDetail && (
            <div style={{ fontSize: 11, color: "#7F1D1D", fontFamily: "monospace", wordBreak: "break-all" }}>
              {apiDetail}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
