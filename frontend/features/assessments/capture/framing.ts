import type { Landmark } from "@/vision/types";

const required = [
  "nose",
  "left_shoulder",
  "right_shoulder",
  "left_hip",
  "right_hip",
  "left_knee",
  "right_knee",
  "left_ankle",
  "right_ankle",
  "left_foot_index",
  "right_foot_index",
];

/** Orientação de enquadramento durante a câmera ao vivo. Não altera a análise. */
export function framingHint(landmarks: Landmark[]): string {
  const visible = landmarks.filter(
    (p) =>
      required.includes(p.name) &&
      p.visibility >= 0.65 &&
      p.x >= 0 &&
      p.x <= 1 &&
      p.y >= 0 &&
      p.y <= 1,
  );
  if (visible.length === required.length)
    return "Corpo detectado · confira enquadramento e plano";
  return landmarks.length
    ? "Inclua cabeça e pés; verifique obstruções."
    : "Nenhum corpo detectado. Centralize o paciente.";
}
