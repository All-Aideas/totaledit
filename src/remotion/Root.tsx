import { Composition } from "remotion";
import { VideoComposition } from "./video/VideoComposition";
import type { VideoCompositionProps } from "./video/VideoComposition";
import { getDuracionFinal } from "../lib/video-trim";

const defaultProps: VideoCompositionProps = {
  videoUrl: "",
  transcription: { text: "", duration: 10, words: [], language: "es" },
  analysis: { title: "", caption: "", hashtags: [], effects: [] },
  form: {
    objective: "virality", tone: "conversational", format: "9:16",
    subtitleStyle: "word-by-word", effects: ["zoom", "bw", "highlight"],
  },
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Video"
        component={VideoComposition as unknown as React.FC<Record<string, unknown>>}
        durationInFrames={300}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={defaultProps as unknown as Record<string, unknown>}
        calculateMetadata={({ props }) => {
          const fps = 30;
          const p = props as unknown as VideoCompositionProps;
          // La duración sale de la ventana de trim menos los silencios cortados,
          // no del video completo: si el usuario pidió del segundo 20 al 50, el
          // render dura 30s (o menos, si además se quitan pausas).
          const { durationSec } = getDuracionFinal(
            // Pasar la transcripción ENTERA (incluye `silencios`): con menos datos
            // que la composición, la duración y los cortes no coincidirían.
            { duration: p.transcription?.duration ?? 10, words: p.transcription?.words ?? [], silencios: p.transcription?.silencios },
            p.form ?? {},
          );
          const isVertical = p.form?.format !== "16:9";
          return {
            durationInFrames: Math.max(30, Math.ceil(durationSec * fps)),
            width: isVertical ? 1080 : 1920,
            height: isVertical ? 1920 : 1080,
            fps,
          };
        }}
      />
    </>
  );
};
