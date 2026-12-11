import { getActiveDomainMetadata } from "../../config/domainFeatures.js";

export const themes = [
  "memphis",
  "y2k-aqua",
  "win95",
  "vaporwave",
  "geocities",
  "gameboy",
] as const;

export type Theme = (typeof themes)[number];

export type RetroMood = "light" | "dark";

const THEME_MOOD: Record<Theme, RetroMood> = {
  memphis: "light",
  "y2k-aqua": "light",
  win95: "light",
  gameboy: "light",
  vaporwave: "dark",
  geocities: "dark",
};

const STORAGE_KEY = "theme";
const DOMAIN_CLASS_PREFIX = "theme-";

const isTheme = (value: string): value is Theme => (themes as readonly string[]).includes(value);

const getDefaultRetroTheme = (prefersDark: boolean): Theme =>
  prefersDark ? "vaporwave" : "memphis";

const syncDomainThemeClass = (root: HTMLElement): void => {
  for (const cls of Array.from(root.classList)) {
    if (cls.startsWith(DOMAIN_CLASS_PREFIX)) {
      root.classList.remove(cls);
    }
  }

  const domainMeta = getActiveDomainMetadata() as { theme?: string } | undefined;
  const domainTheme = domainMeta?.theme?.trim();
  if (domainTheme) {
    const normalized = domainTheme.startsWith(DOMAIN_CLASS_PREFIX)
      ? domainTheme
      : `${DOMAIN_CLASS_PREFIX}${domainTheme}`;
    root.classList.add(normalized);
  }
};

const createThemeController = () => {
  let currentIndex = 0;

  const applyTheme = (theme: Theme, save: boolean = true): void => {
    if (!isTheme(theme)) {
      return;
    }

    const root = document.documentElement;
    root.dataset["theme"] = theme;
    root.dataset["retroMood"] = THEME_MOOD[theme];
    currentIndex = themes.indexOf(theme);

    syncDomainThemeClass(root);

    if (save) {
      try {
        localStorage.setItem(STORAGE_KEY, theme);
      } catch {
        // Ignore storage quota or privacy-mode write failures
      }
    }
  };

  const loadTheme = (): void => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch {
      saved = null;
    }

    if (saved && isTheme(saved)) {
      applyTheme(saved, false);
      return;
    }

    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(getDefaultRetroTheme(prefersDark), false);
  };

  const toggleTheme = (): void => {
    currentIndex = (currentIndex + 1) % themes.length;
    const nextTheme = themes[currentIndex] ?? "memphis";
    applyTheme(nextTheme, true);
  };

  const listenForSystemThemeChanges = (): (() => void) => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent): void => {
      let hasSavedOverride = false;
      try {
        hasSavedOverride = Boolean(localStorage.getItem(STORAGE_KEY));
      } catch {
        hasSavedOverride = false;
      }

      if (!hasSavedOverride) {
        applyTheme(getDefaultRetroTheme(e.matches), false);
      }
    };
    mediaQuery.addEventListener("change", onChange);
    return () => mediaQuery.removeEventListener("change", onChange);
  };

  return {
    applyTheme,
    loadTheme,
    toggleTheme,
    listenForSystemThemeChanges,
  };
};

const controller = createThemeController();

/**
 * Applies a 90s retro theme and syncs domain branding classes on `document.documentElement`.
 */
export const applyTheme = controller.applyTheme;

/**
 * Loads the saved theme from `localStorage` or falls back to OS dark/light preference.
 */
export const loadTheme = controller.loadTheme;

/**
 * Cycles to the next available 90s theme and persists the selection.
 */
export const toggleTheme = controller.toggleTheme;

/**
 * Listens for OS color-scheme changes when no explicit theme is saved.
 */
export const listenForSystemThemeChanges = controller.listenForSystemThemeChanges;
