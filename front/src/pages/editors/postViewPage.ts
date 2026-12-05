import "../../../css/editors/viewPost.css";
import { displayPostView } from "../../services/editors/viewPost.js";

export async function PostViewer(
  isLoggedIn: boolean,
  params: Record<string, string | undefined> | string | undefined,
  contentContainer: HTMLElement
): Promise<void> {
  let postId = "";
  let slug = "";

  if (typeof params === "string") {
    postId = params;
  } else if (params && typeof params === "object") {
    postId = params.id || "";
    slug = params.slug || "";
  }

  contentContainer.innerHTML = "";
  const content = document.createElement("div");
  content.className = "placepage";
  contentContainer.appendChild(content);

  // Pass the resolved post ID (and you can optionally fetch post details using id and slug here)
  displayPostView(isLoggedIn, String(postId), content);
}