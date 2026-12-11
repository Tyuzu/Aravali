import { createElement } from "../../components/createElement.js";
import {
  fetchMyStorefront,
  fetchUserStorefront,
  StorefrontItem,
  StorefrontKind,
} from "../../services/storefront/storefrontAPI.js";
import { getState } from "../../state/state.js";
import { navigate } from "../../routes/navigate.js";
import { openItemFormModal } from "../../services/products/createOrEdit.js";
import { deleteFarmItem } from "../../services/products/productsAPI.js";
import { deleteMerchItem } from "../../services/merch/merchAPI.js";
import { addToCart } from "../../services/cart/addToCart.js";
import { resolveImagePath, EntityType, PictureType } from "../../utils/imagePaths.js";
import "../../../css/subpages/storefront.css";

function formatPrice(value: number): string {
  return `₹${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function priceAfterDiscount(item: StorefrontItem): number {
  const discount = Number(item.discount || 0);
  if (discount <= 0) {
    return item.price;
  }
  const percent = discount > 100 ? discount / 100 : discount;
  return item.price * (1 - Math.min(percent, 100) / 100);
}

export async function Storefront(
  isLoggedIn: boolean,
  paramsOrContent: Record<string, string | undefined> | string | HTMLElement | undefined,
  maybeContent?: HTMLElement
): Promise<void> {
  const content =
    paramsOrContent instanceof HTMLElement ? paramsOrContent : (maybeContent as HTMLElement);
  content.replaceChildren();

  const params =
    typeof paramsOrContent === "string" ||
    (typeof paramsOrContent === "object" && !(paramsOrContent instanceof HTMLElement))
      ? (paramsOrContent as Record<string, string | undefined> | string)
      : undefined;
  const publicUserId = typeof params === "string" ? params : params?.id;
  const ownerId = publicUserId ? String(publicUserId) : "";
  const stateUser = getState("user") as { userid?: string; id?: string } | string | null;
  const authState = getState("auth") as {
    isAuthenticated?: boolean;
    accessToken?: string | null;
  } | null;
  const effectiveIsLoggedIn = Boolean(
    isLoggedIn ||
      getState("isLoggedIn") ||
      authState?.isAuthenticated ||
      authState?.accessToken ||
      getState("token")
  );
  const currentUserId =
    typeof stateUser === "string"
      ? stateUser
      : String(stateUser?.userid ?? stateUser?.id ?? getState("userid") ?? "");
  const isOwner = !ownerId || Boolean(effectiveIsLoggedIn && currentUserId && ownerId === currentUserId);

  const page = createElement("div", { class: "storefront-page" });
  content.appendChild(page);

  const header = createElement("header", { class: "storefront-header" }, [
    createElement("div", {}, [
      createElement("p", { class: "storefront-eyebrow" }, [
        isOwner ? "My Storefront" : "Storefront",
      ]),
      createElement("h1", {}, [isOwner ? "Unified Store" : "Shop this storefront"]),
    ]),
  ]);

  if (isOwner) {
    const actions = createElement("div", { class: "storefront-owner-actions" });
    actions.append(
      createElement(
        "button",
        {
          class: "storefront-action",
          events: { click: () => openItemFormModal("create", null, "product", () => void load()) },
        },
        ["Add Product"]
      ),
      createElement(
        "button",
        {
          class: "storefront-action",
          events: { click: () => openItemFormModal("create", null, "tool", () => void load()) },
        },
        ["Add Tool"]
      )
    );
    header.appendChild(actions);
  }
  page.appendChild(header);

  const controls = createElement("div", { class: "storefront-controls" });
  const tabs = createElement("div", { class: "storefront-tabs" });
  const search = createElement("input", {
    class: "storefront-search",
    type: "search",
    placeholder: "Search storefront",
  }) as HTMLInputElement;
  const sort = createElement("select", { class: "storefront-sort" }, [
    createElement("option", { value: "newest" }, ["Newest"]),
    createElement("option", { value: "name" }, ["Name"]),
    createElement("option", { value: "price_asc" }, ["Price: low to high"]),
    createElement("option", { value: "price_desc" }, ["Price: high to low"]),
  ]) as HTMLSelectElement;
  controls.append(search, sort);
  page.append(tabs, controls);

  const grid = createElement("div", { class: "storefront-grid" });
  page.appendChild(grid);

  let kind: StorefrontKind = "all";
  let searchTimer: number | undefined;

  const createParams = new URLSearchParams(window.location.search);
  const createType = createParams.get("type");
  const shouldCreate = createParams.get("action") === "create";
  if (shouldCreate && (createType === "product" || createType === "tool")) {
    kind = createType;
  }

  function tab(label: string, value: StorefrontKind): HTMLButtonElement {
    const button = createElement(
      "button",
      {
        class: value === kind ? "storefront-tab active" : "storefront-tab",
        events: {
          click: () => {
            kind = value;
            tabs
              .querySelectorAll("button")
              .forEach((tabButton) => tabButton.classList.remove("active"));
            button.classList.add("active");
            void load();
          },
        },
      },
      [label]
    ) as HTMLButtonElement;
    return button;
  }

  tabs.append(
    tab("All", "all"),
    tab("Merchandise", "merch"),
    tab("Products", "product"),
    tab("Tools", "tool")
  );

  search.addEventListener("input", () => {
    if (searchTimer) {
      window.clearTimeout(searchTimer);
    }
    searchTimer = window.setTimeout(() => void load(), 300);
  });
  sort.addEventListener("change", () => void load());

  async function load(): Promise<void> {
    grid.replaceChildren(
      createElement("p", { class: "storefront-loading" }, ["Loading storefront..."])
    );
    try {
      const response = ownerId
        ? await fetchUserStorefront(ownerId, {
            kind,
            search: search.value,
            sort: sort.value,
            limit: 100,
          })
        : await fetchMyStorefront({ kind, search: search.value, sort: sort.value, limit: 100 });

      grid.replaceChildren();
      if (!response.items?.length) {
        grid.appendChild(
          createElement("div", { class: "storefront-empty" }, [
            createElement("h2", {}, ["No items found"]),
            createElement("p", {}, [
              isOwner
                ? "Add products or tools to start your storefront."
                : "This storefront has no items yet.",
            ]),
          ])
        );
        return;
      }

      response.items.forEach((item) => grid.appendChild(renderCard(item)));
    } catch (error) {
      grid.replaceChildren(
        createElement("p", { class: "storefront-error" }, ["Unable to load this storefront."])
      );
      console.error(error);
    }
  }

  function renderCard(item: StorefrontItem): HTMLElement {
    const entityType = item.kind === "merch" ? EntityType.MERCH : EntityType.PRODUCT;
    const imageSrc = resolveImagePath(
      entityType,
      PictureType.THUMB,
      item.image || item.images?.[0],
      "/assets/fallbacks.png"
    );
    const stock = Number(item.stock || 0);
    const hasDiscount = Number(item.discount || 0) > 0;

    const image = createElement("img", {
      class: "storefront-card-image",
      src: imageSrc,
      alt: item.name,
      loading: "lazy",
    }) as HTMLImageElement;
    const details = createElement("div", { class: "storefront-card-details" }, [
      createElement("span", { class: "storefront-kind" }, [
        item.kind === "merch" ? "Merchandise" : item.kind === "tool" ? "Tool" : "Product",
      ]),
      createElement("h2", {}, [item.name]),
      createElement("p", { class: "storefront-price" }, [
        hasDiscount
          ? `${formatPrice(priceAfterDiscount(item))} (was ${formatPrice(item.price)})`
          : formatPrice(item.price),
      ]),
      createElement("p", { class: "storefront-stock" }, [
        stock > 0 ? `${stock} available` : "Sold out",
      ]),
    ]);

    const actions = createElement("div", { class: "storefront-card-actions" });
    if (isOwner) {
      const edit = createElement(
        "button",
        {
          class: "storefront-action",
          events: {
            click: () => {
              if (item.source === "product") {
                openItemFormModal(
                  "edit",
                  item as unknown as never,
                  item.kind === "tool" ? "tool" : "product",
                  () => void load()
                );
              }
            },
          },
        },
        ["Edit"]
      );
      const deleteButton = createElement(
        "button",
        {
          class: "storefront-action",
          events: {
            click: async () => {
              const confirmed = confirm("Are you sure you want to delete this item?");
              if (confirmed) {
                try {
                  if (item.kind === "merch") {
                    await deleteMerchItem(
                      item.sourceEntityType || "artist",
                      item.sourceEntityId || "",
                      item.id
                    );
                  } else {
                    await deleteFarmItem(item.kind, item.id);
                  }
                  void load();
                } catch (error) {
                  console.error("Error deleting item:", error);
                }
              }
            },
          },
        },
        ["Delete"]
      );
      actions.append(edit, deleteButton);
    } else if (effectiveIsLoggedIn && stock > 0) {
      const buy = createElement(
        "button",
        {
          class: "storefront-action primary",
          events: {
            click: async () => {
              await addToCart({
                itemId: item.id,
                itemType: item.kind === "merch" ? "merch" : item.kind,
                quantity: 1,
                isLoggedIn: true,
                category: item.category,
                entityId: item.sourceEntityId,
                entityType: item.sourceEntityType,
              });
            },
          },
        },
        ["Add to cart"]
      );
      actions.appendChild(buy);
    } else if (!effectiveIsLoggedIn) {
      const signInButton = createElement(
        "button",
        {
          class: "storefront-action primary",
          events: {
            click: () => {
              navigate("/login");
            },
          },
        },
        ["Sign in"]
      );
      actions.appendChild(signInButton);
    }

    return createElement("article", { class: "storefront-card" }, [image, details, actions]);
  }

  await load();

  if (isOwner && shouldCreate && (createType === "product" || createType === "tool")) {
    openItemFormModal(
      "create",
      null,
      createType,
      () => void load()
    );
  }
}
