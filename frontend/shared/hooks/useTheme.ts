import { useEffect } from "react";
import { useStoredChoice } from "./useStoredChoice";

export function useTheme() {
  const [theme, setTheme] = useStoredChoice("kinua-theme", "light");
  const dark = theme === "dark";
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  return { dark, toggle: () => setTheme(dark ? "light" : "dark") };
}
