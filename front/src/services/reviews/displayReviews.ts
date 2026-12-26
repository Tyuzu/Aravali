import "../../../css/subpages/reviews.css";
import { Button } from "../../components/base/Button.js";
import { createElement } from "../../components/createElement.js";
import { fetchReviews } from "./api.js";
import { handleAddReview, handleEditReview, handleDeleteReview } from "./createReview.js";
import { fetchUserMeta } from "../../utils/usersMeta.js";
import Datex from "../../components/base/Datex.js";
import type { Review, UserMetaMap } from "./reviewTypes.js";

type SortOption = "newest" | "highest" | "lowest";

function clearElement(el: HTMLElement): void {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function renderStars(rating: number): HTMLElement {
  const clamped = Math.max(0, Math.min(5, Math.round(rating)));
  const filled = "★".repeat(clamped);
  const empty = "☆".repeat(5 - clamped);

  return createElement(
    "span",
    {
      class: "review-stars",
      role: "img",
      "aria-label": `${rating} out of 5 stars`,
    },
    [
      createElement("span", { class: "stars-filled", "aria-hidden": "true" }, [filled]),
      createElement("span", { class: "stars-empty", "aria-hidden": "true" }, [empty]),
    ]
  );
}

function buildSummaryCard(reviews: Review[]): HTMLElement {
  const total = reviews.length;
  const avg = total > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / total : 0;
  const counts = [5, 4, 3, 2, 1].map((star) => ({
    star,
    count: reviews.filter((r) => Math.round(r.rating) === star).length,
  }));

  const breakdownRows = counts.map(({ star, count }) => {
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    const fill = createElement("div", { class: "rating-bar-fill" });
    fill.style.width = `${pct}%`;

    return createElement("div", { class: "rating-breakdown-row" }, [
      createElement("span", { class: "rating-label" }, [`${star} ★`]),
      createElement("div", { class: "rating-bar-track", "aria-hidden": "true" }, [fill]),
      createElement("span", { class: "rating-count" }, [`${count}`]),
    ]);
  });

  return createElement("div", { class: "reviews-summary" }, [
    createElement("div", { class: "reviews-summary-score" }, [
      createElement("span", { class: "reviews-avg" }, [avg.toFixed(1)]),
      renderStars(avg),
      createElement("span", { class: "reviews-total" }, [
        `${total} ${total === 1 ? "review" : "reviews"}`,
      ]),
    ]),
    createElement("div", { class: "reviews-breakdown" }, breakdownRows),
  ]);
}

function buildLoadingSkeleton(): HTMLElement {
  return createElement(
    "div",
    { class: "reviews-skeleton-list", "aria-busy": "true", "aria-label": "Loading reviews" },
    [0, 1, 2].map(() =>
      createElement("div", { class: "review-item review-skeleton" }, [
        createElement("div", { class: "skeleton-line skeleton-title" }),
        createElement("div", { class: "skeleton-line skeleton-body" }),
      ])
    )
  );
}

function sortReviews(reviews: Review[], sortBy: SortOption): Review[] {
  const copy = [...reviews];
  switch (sortBy) {
    case "highest":
      return copy.sort((a, b) => b.rating - a.rating);
    case "lowest":
      return copy.sort((a, b) => a.rating - b.rating);
    case "newest":
    default:
      return copy.sort(
        (a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()
      );
  }
}

function ReviewItem(
  isCreator: boolean,
  review: Review,
  reviewerName: string,
  onEdit: () => void,
  onDelete: () => void
): HTMLElement {
  const currentUser = localStorage.getItem("user");
  const isAuthor = review.userid === currentUser;
  const displayName = reviewerName || "Anonymous";

  let actions: HTMLElement | null = null;
  if (!isCreator && isAuthor) {
    actions = createElement("div", { class: "review-actions" }, [
      Button({ title: "Edit", classes: "btn-secondary", events: { click: onEdit } }),
      Button({ title: "Delete", classes: "btn-danger", events: { click: onDelete } }),
    ]);
  }

  return createElement("article", { class: "review-item" }, [
    createElement("div", { class: "review-header" }, [
      createElement("div", { class: "reviewer-meta" }, [
        createElement("span", { class: "review-avatar", "aria-hidden": "true" }, [
          getInitials(displayName),
        ]),
        createElement("div", { class: "reviewer-identity" }, [
          createElement("strong", { class: "reviewer-name" }, [displayName]),
          createElement("span", { class: "review-date" }, [
            review.createdAt ? Datex(review.createdAt) : "",
          ]),
        ]),
      ]),
      renderStars(review.rating),
    ]),
    createElement("p", { class: "review-comment" }, [review.comment]),
    ...(actions ? [actions] : []),
  ]);
}

async function displayReviews(
  reviewsContainer: HTMLElement,
  isCreator: boolean,
  isLoggedIn: boolean,
  entityType: string,
  entityId: string | number,
  sortBy: SortOption = "newest",
  ratingFilter: number | null = null
): Promise<void> {
  clearElement(reviewsContainer);
  reviewsContainer.classList.add("reviews-section");

  const reload = (nextSort = sortBy, nextFilter = ratingFilter) =>
    displayReviews(reviewsContainer, isCreator, isLoggedIn, entityType, entityId, nextSort, nextFilter);

  const actionContainer = createElement("div", { class: "review-action-container" });

  const headerBar = createElement("div", { class: "reviews-topbar" }, [
    createElement("h2", { class: "reviews-title" }, ["Reviews"]),
    ...(!isCreator && isLoggedIn
      ? [
          Button({
            title: "Add Review",
            classes: "buttonx",
            events: {
              click: () =>
                handleAddReview(actionContainer, entityType, entityId, () => reload()),
            },
          }),
        ]
      : []),
  ]);

  reviewsContainer.append(headerBar, actionContainer);

  const skeleton = buildLoadingSkeleton();
  reviewsContainer.append(skeleton);

  let reviews: Review[];
  try {
    reviews = await fetchReviews(entityType, entityId);
  } catch {
    skeleton.remove();
    const errorBox = createElement("div", { class: "reviews-error", role: "alert" }, [
      createElement("p", { class: "error-message" }, ["Failed to load reviews."]),
      Button({
        title: "Retry",
        classes: "btn-secondary",
        events: { click: () => reload() },
      }),
    ]);
    reviewsContainer.append(errorBox);
    return;
  }

  skeleton.remove();

  if (!Array.isArray(reviews) || reviews.length === 0) {
    reviewsContainer.append(
      createElement("div", { class: "no-reviews-card" }, [
        createElement("p", { class: "no-reviews" }, ["No reviews yet."]),
        createElement("span", { class: "no-reviews-sub" }, [
          isCreator
            ? "Reviews from users will appear here."
            : "Be the first to share your experience.",
        ]),
      ])
    );
    return;
  }

  const userIds = [...new Set(reviews.map((r) => r.userid))];
  let userMeta: UserMetaMap = {};
  try {
    userMeta = await fetchUserMeta(userIds);
  } catch {
    userMeta = {};
  }

  reviewsContainer.append(buildSummaryCard(reviews));

  // Controls: sort + star filter chips
  const sortSelect = createElement("select", {
    class: "reviews-sort",
    "aria-label": "Sort reviews",
  }) as HTMLSelectElement;

  (
    [
      ["newest", "Most recent"],
      ["highest", "Highest rated"],
      ["lowest", "Lowest rated"],
    ] as const
  ).forEach(([value, label]) => {
    const opt = createElement("option", { value }, [label]) as HTMLOptionElement;
    if (value === sortBy) opt.selected = true;
    sortSelect.append(opt);
  });
  sortSelect.addEventListener("change", () => reload(sortSelect.value as SortOption, ratingFilter));

  const filterChips = createElement("div", { class: "reviews-filters", role: "group", "aria-label": "Filter by rating" }, [
    Button({
      title: "All",
      classes: `filter-chip ${ratingFilter === null ? "is-active" : ""}`,
      events: { click: () => reload(sortBy, null) },
    }),
    ...[5, 4, 3, 2, 1].map((star) =>
      Button({
        title: `${star}★`,
        classes: `filter-chip ${ratingFilter === star ? "is-active" : ""}`,
        events: { click: () => reload(sortBy, ratingFilter === star ? null : star) },
      })
    ),
  ]);

  reviewsContainer.append(
    createElement("div", { class: "reviews-controls" }, [filterChips, sortSelect])
  );

  const filtered = sortReviews(
    ratingFilter === null
      ? reviews
      : reviews.filter((r) => Math.round(r.rating) === ratingFilter),
    sortBy
  );

  if (filtered.length === 0) {
    reviewsContainer.append(
      createElement("p", { class: "no-reviews" }, [
        `No ${ratingFilter}-star reviews match this filter.`,
      ])
    );
    return;
  }

  const listEl = createElement("div", { class: "reviews-list", role: "list" });

  filtered.forEach((review) => {
    const reviewerName = userMeta[review.userid]?.username || "Anonymous";
    listEl.append(
      ReviewItem(
        isCreator,
        review,
        reviewerName,
        () =>
          handleEditReview(review, entityType, entityId, () => reload()),
        () =>
          handleDeleteReview(review.reviewid, entityType, entityId, () => reload())
      )
    );
  });

  reviewsContainer.append(listEl);
}

export { displayReviews };