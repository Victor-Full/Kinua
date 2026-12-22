"use client";
import { labelOf, viewLabels } from "@/engines/domain/labels";
import { useEffect, useRef } from "react";
import type { Analysis } from "@/engines/api/types";
import { mediaUrl } from "@/engines/api/endpoints";
import { drawSkeleton } from "@/vision/draw";

export default function AnalysisImage({ analysis }: { analysis: Analysis }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current)
      drawSkeleton(
        canvas.current,
        analysis.frames[0]?.landmarks || [],
        analysis.media.width,
        analysis.media.height,
      );
  }, [analysis]);
  return (
    <div className="result-image">
      <img
        src={mediaUrl(analysis.media_id)}
        alt={"Captura: " + labelOf(viewLabels, analysis.media.view)}
      />
      <canvas ref={canvas} />
    </div>
  );
}
