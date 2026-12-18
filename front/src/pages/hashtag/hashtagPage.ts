import "../../../css/inistyles/hashtags.css";
import { displayHashtag } from "../../services/hashtag/hashtagService.js";
import { navigate } from "../../routes/navigate.js";

export async function Hashtag(
  isLoggedIn: boolean,
  params: Record<string, string | undefined> | string | HTMLElement | undefined,
  contentContainer: HTMLElement
): Promise<void> {
  // The router invokes 3-argument renderers as (auth, container, context)
  // when a route has no params. Normalize that shape for /hashtags.
  if (params instanceof HTMLElement) {
    contentContainer = params;
    params = undefined;
  }

  const resolved =
    typeof params === "string" ? params : params?.tag || params?.id || params?.hashtag || "";

  contentContainer.replaceChildren();

  if (!resolved) {
    const page = document.createElement("div");
    page.className = "hashtag-page";

    const heading = document.createElement("h1");
    heading.className = "hashtag-title";
    heading.textContent = "Explore Hashtags";

    const form = document.createElement("form");
    form.className = "hashtag-search";

    const input = document.createElement("input");
    input.type = "search";
    input.name = "tag";
    input.placeholder = "Enter a hashtag";
    input.required = true;

    const button = document.createElement("button");
    button.type = "submit";
    button.textContent = "Explore";

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const tag = input.value.trim().replace(/^#+/, "");
      if (tag) navigate(`/hashtag/${encodeURIComponent(tag)}`);
    });

    form.append(input, button);
    page.append(heading, form);
    contentContainer.append(page);
    return;
  }

  await displayHashtag(contentContainer, String(resolved), isLoggedIn);
}
