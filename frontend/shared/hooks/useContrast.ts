import { useEffect } from "react";
import { useStoredChoice } from "./useStoredChoice";

/** Alto contraste. Vale junto com o tema claro ou escuro. */
export function useContrast() {
  const [contrast, setContrast] = useStoredChoice("kinua-contrast", "normal");
  const high = contrast === "high";
  useEffect(() => {
    document.documentElement.dataset.contrast = high ? "high" : "normal";
  }, [high]);
  return { high, toggle: () => setContrast(high ? "normal" : "high") };
}
