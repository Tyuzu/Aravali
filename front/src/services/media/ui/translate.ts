import { createElement } from "../../../components/createElement.js";
import Notify from "../../../components/ui/Notify.js";
import { apiFetch } from "../../../api/api.js";

/* ------------------------------------------------------
    TRANSLATION HELPERS
------------------------------------------------------ */
interface TranslationResponse {
  translated?: string;
}

export async function translateText(text: string): Promise<string> {
  const target = localStorage.getItem("lang") || "en";
  const response = await apiFetch<TranslationResponse>(
    `/translate?from=auto&to=${encodeURIComponent(target)}`,
    "POST",
    { text },
    { notify: false }
  );

  const translated = response?.translated?.trim();
  if (!translated) {
    throw new Error("Translation unavailable");
  }
  return translated;
}

export async function handleTranslationToggle(
  toggle: HTMLElement,
  originalText: string,
  container: HTMLElement
): Promise<void> {
  const showing = toggle.dataset.state === "translated";

  if (showing) {
    container.style.display = "none";
    toggle.dataset.state = "original";
    if (toggle.firstChild) {
      toggle.firstChild.nodeValue = "See Translation";
    }
    return;
  }

  if (!container.firstChild) {
    if (toggle.firstChild) {
      toggle.firstChild.nodeValue = "Translating...";
    }
    try {
      const translated = await translateText(originalText);
      container.append(createElement("p", { class: "translated-text" }, [translated]));
    } catch {
      container.style.display = "none";
      toggle.dataset.state = "original";
      if (toggle.firstChild) {
        toggle.firstChild.nodeValue = "See Translation";
      }
      Notify("Translation failed", { type: "error" });
      return;
    }
  }

  container.style.display = "block";
  toggle.dataset.state = "translated";
  if (toggle.firstChild) {
    toggle.firstChild.nodeValue = "Hide Translation";
  }
}
