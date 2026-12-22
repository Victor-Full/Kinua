import { viewLabels } from "@/engines/domain/labels";

/** Vistas na ordem da captura guiada. */
export const views = Object.entries(viewLabels).map(([key, label]) => ({
  key,
  label,
}));

export const nextView = (key: string): string | undefined =>
  views[views.findIndex((view) => view.key === key) + 1]?.key;
