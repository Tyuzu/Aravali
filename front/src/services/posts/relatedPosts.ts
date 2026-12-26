import { createElement, ElementAttributes } from "../../components/createElement.js";
import { navigate } from "../../routes/navigate.js";
import { fetchRelatedPosts } from "./postsAPI.js";

/* ---------------------- TYPES ---------------------- */
export interface PostSummary {
  postid: string | number;
  category?: string;
  subcategory?: string;
}

export interface RelatedPostItem {
  postid: string | number;
  title?: string;
  category?: string;
  subcategory?: string;
  tags?: string[] | null;
  createdAt?: string | null;
  createdBy?: string | null;
}

export interface RelatedPostsResponse {
  related?: RelatedPostItem[];
}

/* ---------------------- HELPERS ---------------------- */
function formatRelativeDate(isoDate?: string | null): string | null {
  if (!isoDate) return null;
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return null;

  const diffSeconds = Math.round((timestamp - Date.now()) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

  if (absSeconds < 60) return rtf.format(diffSeconds, "second");
  const diffMinutes = Math.round(diffSeconds / 60);
  if (Math.abs(diffMinutes) < 60) return rtf.format(diffMinutes, "minute");
  const diffHours = Math.round(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) return rtf.format(diffHours, "hour");
  const diffDays = Math.round(diffHours / 24);
  if (Math.abs(diffDays) < 30) return rtf.format(diffDays, "day");
  const diffMonths = Math.round(diffDays / 30);
  if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, "month");
  return rtf.format(Math.round(diffDays / 365), "year");
}

function isPlainLeftClick(e: MouseEvent): boolean {
  return (
    e.button === 0 &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    !e.altKey
  );
}

// --- Main Export ---
export async function renderRelatedPosts(post: PostSummary): Promise<HTMLElement> {
  const container = createElement("div", { class: "related-posts" }, [
    createElement("h4", {}, ["Related Posts"]),
  ]);

  try {
    const data: RelatedPostsResponse = await fetchRelatedPosts(
      post.postid,
      post.category,
      post.subcategory
    );

    const related = Array.isArray(data?.related) ? data.related : [];
    if (related.length === 0) {
      container.appendChild(createElement("p", { class: "related-empty" }, ["No related posts found."]));
      return container;
    }

    const list = createElement("div", { class: "related-list" });

    for (const rp of related) {
      const targetUrl = `/post/${encodeURIComponent(String(rp.postid))}`;

      const linkAttributes: ElementAttributes = {
        href: targetUrl,
        events: {
          click: ((e: MouseEvent) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            navigate(targetUrl);
          }) as EventListener,
        },
      };

      const metaParts = [
        `${rp.category || "Uncategorized"} › ${rp.subcategory || "General"}`,
      ];

      const relativeDate = formatRelativeDate(rp.createdAt);
      if (relativeDate) {
        metaParts.push(relativeDate);
      }
      if (rp.createdBy) {
        metaParts.push(`by ${rp.createdBy}`);
      }

      const itemChildren: HTMLElement[] = [
        createElement("a", linkAttributes, [rp.title?.trim() || "Untitled"]),
        createElement("p", { class: "related-meta" }, [metaParts.join(" • ")]),
      ];

      const tags = Array.isArray(rp.tags) ? rp.tags.filter(Boolean) : [];
      if (tags.length > 0) {
        const tagNodes = tags.map((tag) =>
          createElement("span", { class: "related-tag" }, [`#${tag.replace(/^#/, "")}`])
        );
        itemChildren.push(createElement("div", { class: "related-tags" }, tagNodes));
      }

      const item = createElement("article", { class: "related-item" }, itemChildren);
      list.appendChild(item);
    }

    container.appendChild(list);
  } catch (err) {
    console.error("Failed to load related posts:", err);
    container.appendChild(createElement("p", { class: "related-error" }, ["Error loading related posts."]));
  }

  return container;
}