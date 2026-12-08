import { setState } from "../state/state.js";

type TranslationDictionary = {
  [key: string]: string | TranslationDictionary;
};

export type LanguageLoadResult = {
  language: string;
  success: boolean;
  fallbackUsed: boolean;
  usedFallback: boolean;
};

type InterpolationVars = {
  count?: number;
  [key: string]: any;
};

let translations: TranslationDictionary = {};
let currentLang: string = "en";
let activeRequest: number = 0;
const cache = new Map<string, Promise<TranslationDictionary>>();
let cachedPluralRules: Intl.PluralRules | null = null;

const SUPPORTED_LANGS: readonly string[] = ["en", "es", "fr", "hi", "ar", "jp"];
const FALLBACK_LANG: string = "en";
const LEGACY_TRANSLATION_ALIASES: Record<string, readonly string[]> = {
  "nav.baitos": ["nav.baito"],
  "nav.baito": ["nav.baitos"],
  "nav.dash": ["nav.dashboard", "common.dashboard"],
  "nav.more": ["common.more"],
  "footer.copyright": ["common.copyright"],
  "footer.lang.en": ["common.lang.en"],
  "footer.lang.es": ["common.lang.es"],
  "footer.lang.fr": ["common.lang.fr"],
  "footer.lang.hi": ["common.lang.hi"],
  "footer.lang.ar": ["common.lang.ar"],
  "footer.lang.jp": ["common.lang.jp"],
};

function normalizeLanguageCode(lang: string): string {
  const raw = (lang || "").trim().toLowerCase();
  if (!raw) {
    return FALLBACK_LANG;
  }

  if (raw === "ja" || raw === "jp") {
    return "jp";
  }

  if (SUPPORTED_LANGS.includes(raw)) {
    return raw;
  }

  const base = raw.split("-")[0];
  if (base === "ja") {
    return "jp";
  }
  if (SUPPORTED_LANGS.includes(base)) {
    return base;
  }

  return FALLBACK_LANG;
}

function safeGetStoredLanguage(): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem("lang") : null;
  } catch (_error) {
    return null;
  }
}

function safeSetStoredLanguage(lang: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("lang", lang);
    }
  } catch (_error) {
    // Restricted storage modes should not prevent translation activation.
  }
}

function applyDocumentLanguage(lang: string): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === "ar" ? "rtl" : "ltr";
}

function isValidTranslationDictionary(value: unknown): value is TranslationDictionary {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  let hasLeaf = false;
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return false;
    }

    for (const child of Object.values(current as Record<string, unknown>)) {
      if (typeof child === "string") {
        hasLeaf = true;
      } else if (child && typeof child === "object" && !Array.isArray(child)) {
        stack.push(child);
      } else {
        return false;
      }
    }
  }

  return hasLeaf;
}

function fetchTranslations(lang: string): Promise<TranslationDictionary> {
  return fetch(`/i18n/${lang}.json`, { cache: "force-cache" })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Failed to load ${lang}: ${res.status}`);
      }
      const data = (await res.json()) as unknown;
      if (!isValidTranslationDictionary(data)) {
        throw new Error(`Invalid translation schema for ${lang}`);
      }
      return data;
    })
    .catch((err) => {
      cache.delete(lang);
      throw err;
    });
}

function getCachedTranslations(lang: string): Promise<TranslationDictionary> {
  if (!cache.has(lang)) {
    cache.set(lang, fetchTranslations(lang));
  }
  return cache.get(lang) as Promise<TranslationDictionary>;
}

export async function preloadFallbackLanguage(): Promise<TranslationDictionary> {
  return getCachedTranslations(FALLBACK_LANG);
}

async function loadTranslations(lang: string): Promise<LanguageLoadResult> {
  const requestId = ++activeRequest;
  const targetLang = normalizeLanguageCode(lang);

  // Warm the fallback independently so it is ready if the requested locale fails.
  if (targetLang !== FALLBACK_LANG) {
    void preloadFallbackLanguage().catch(() => {
      // The fallback is retried in the normal fallback path below.
    });
  }

  try {
    const data = await getCachedTranslations(targetLang);
    if (requestId !== activeRequest) {
      return { language: currentLang, success: true, fallbackUsed: false, usedFallback: false };
    }

    if (!isValidTranslationDictionary(data)) {
      throw new Error(`Invalid translation schema for ${targetLang}`);
    }

    translations = data;
    currentLang = targetLang;
    cachedPluralRules = null;
    safeSetStoredLanguage(targetLang);
    applyDocumentLanguage(targetLang);
    setState("lang", targetLang);
    return {
      language: targetLang,
      success: true,
      fallbackUsed: targetLang === FALLBACK_LANG && targetLang !== normalizeLanguageCode(lang),
      usedFallback: targetLang === FALLBACK_LANG && targetLang !== normalizeLanguageCode(lang),
    };
  } catch (err) {
    cache.delete(targetLang);
    if (requestId !== activeRequest) {
      return { language: currentLang, success: false, fallbackUsed: false, usedFallback: false };
    }

    console.error(`Failed to load translations for "${targetLang}"`, err);
    if (targetLang !== FALLBACK_LANG) {
      try {
        const fallbackData = await getCachedTranslations(FALLBACK_LANG);
        if (requestId !== activeRequest) {
          return {
            language: currentLang,
            success: false,
            fallbackUsed: false,
            usedFallback: false,
          };
        }
        if (!isValidTranslationDictionary(fallbackData)) {
          throw new Error(`Invalid translation schema for ${FALLBACK_LANG}`);
        }

        translations = fallbackData;
        currentLang = FALLBACK_LANG;
        cachedPluralRules = null;
        safeSetStoredLanguage(FALLBACK_LANG);
        applyDocumentLanguage(FALLBACK_LANG);
        setState("lang", FALLBACK_LANG);
        return { language: FALLBACK_LANG, success: true, fallbackUsed: true, usedFallback: true };
      } catch (fallbackErr) {
        if (requestId !== activeRequest) {
          return {
            language: currentLang,
            success: false,
            fallbackUsed: false,
            usedFallback: false,
          };
        }
        cache.delete(FALLBACK_LANG);
        console.error(`Failed to load fallback translations for "${FALLBACK_LANG}"`, fallbackErr);
      }
    }

    // Keep the current dictionary and language intact if no valid request can be applied.
    return {
      language: currentLang,
      success: false,
      fallbackUsed: currentLang === FALLBACK_LANG && targetLang !== FALLBACK_LANG,
      usedFallback: currentLang === FALLBACK_LANG && targetLang !== FALLBACK_LANG,
    };
  }
}

export async function setLanguage(lang: string): Promise<LanguageLoadResult> {
  return loadTranslations(lang);
}

export function detectLanguage(): string {
  const saved = safeGetStoredLanguage();
  if (saved) {
    return normalizeLanguageCode(saved);
  }

  if (typeof navigator !== "undefined") {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const language of langs) {
      if (!language) {
        continue;
      }
      const normalized = normalizeLanguageCode(language);
      if (SUPPORTED_LANGS.includes(normalized)) {
        return normalized;
      }
    }
  }
  return FALLBACK_LANG;
}

export const getCurrentLanguage = (): string => currentLang;

function getNested(obj: TranslationDictionary, path: string): unknown {
  if (!obj || typeof obj !== "object") {
    return undefined;
  }

  const segments = path.split(".");
  let current: unknown = obj;

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }

    const record = current as Record<string, unknown>;
    const exactMatch = record[segment];
    if (Object.prototype.hasOwnProperty.call(record, segment)) {
      current = exactMatch;
      continue;
    }

    const remainder = segments.slice(index).join(".");
    if (Object.prototype.hasOwnProperty.call(record, remainder)) {
      return record[remainder];
    }

    return undefined;
  }

  return current;
}

function resolveTranslation(key: string): unknown {
  const direct = getNested(translations, key);
  if (typeof direct === "string") {
    return direct;
  }

  const aliases = LEGACY_TRANSLATION_ALIASES[key] ?? [];
  for (const alias of aliases) {
    const value = getNested(translations, alias);
    if (typeof value === "string") {
      return value;
    }
  }

  return direct;
}

export function t(key: string, vars: InterpolationVars = {}, fallback: string = ""): string {
  const isDev = (import.meta as any).env?.DEV;

  if (typeof key !== "string" || !key.trim()) {
    if (isDev) {
      console.warn("Missing or non-string translation key:", key);
    }
    return fallback || "";
  }

  let template: unknown = resolveTranslation(key);

  if (typeof vars.count === "number") {
    if (!cachedPluralRules) {
      cachedPluralRules = new Intl.PluralRules(currentLang);
    }
    const rule = cachedPluralRules.select(vars.count);
    const pluralKey = `${key}.${rule}`;
    const plural = getNested(translations, pluralKey);
    if (typeof plural === "string") {
      template = plural;
    }
  }

  if (typeof template !== "string") {
    const hasLoadedTranslations = Object.keys(translations || {}).length > 0;
    if (isDev && hasLoadedTranslations && !fallback) {
      console.warn(`Missing or non-string translation key: ${key}`, {
        language: currentLang,
        value: template,
        availableRootKeys: Object.keys(translations || {}),
      });
    }
    template = fallback || key;
  }

  return (template as string).replace(/\{(\w+)\}/g, (_, variable: string) => {
    return Object.prototype.hasOwnProperty.call(vars, variable)
      ? String(vars[variable])
      : `{${variable}}`;
  });
}

export async function initI18n(): Promise<LanguageLoadResult> {
  await preloadFallbackLanguage().catch(() => undefined);
  return setLanguage(detectLanguage());
}
