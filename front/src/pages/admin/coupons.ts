import "../../../css/inistyles/adminpage.css";
import Notify from "../../components/ui/Notify.js";
import {
  createCoupon,
  deleteCoupon,
  listCoupons,
  updateCoupon,
  type Coupon,
} from "../../services/admin/couponManagement.js";

type RawCoupon = Coupon & {
  expiresat?: string | null;
  entityid?: string | null;
  entitytype?: Coupon["entityType"];
};

interface NormalizedCoupon {
  id: string;
  code: string;
  discount: number;
  active: boolean;
  entityType: Coupon["entityType"];
  entityId: string;
  expiresAt?: string;
}

const SCOPE_LABELS: Record<Coupon["entityType"], string> = {
  general: "General / all cart items",
  product: "Products & flour",
  merch: "Merchandise",
  crop: "Crops & farms",
};

function normalizeCoupon(raw: RawCoupon): NormalizedCoupon {
  return {
    id: raw.id || raw.code,
    code: raw.code,
    discount: raw.discount,
    active: Boolean(raw.active),
    entityType: raw.entityType ?? raw.entitytype ?? "general",
    entityId: raw.entityId ?? raw.entityid ?? "general",
    expiresAt: raw.expiresAt ?? raw.expiresat ?? undefined,
  };
}

function isExpired(expiresAt?: string): boolean {
  if (!expiresAt) return false;
  const ts = Date.parse(expiresAt);
  return Number.isFinite(ts) && ts <= Date.now();
}

function formatExpiry(expiresAt?: string): string {
  if (!expiresAt) return "No expiry";
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function createField(labelText: string, control: HTMLElement): HTMLLabelElement {
  const label = document.createElement("label");
  label.className = "admin-field";
  const span = document.createElement("span");
  span.textContent = labelText;
  label.append(span, control);
  return label;
}

export async function CouponsPage(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();

  if (!isLoggedIn) {
    const notice = document.createElement("div");
    notice.className = "empty-state";
    notice.textContent = "Please log in to manage coupons.";
    contentContainer.replaceChildren(notice);
    return;
  }

  let renderToken = 0;

  const panel = document.createElement("div");
  panel.className = "admin-panel";

  const heading = document.createElement("h2");
  heading.textContent = "Coupon Management";

  const form = document.createElement("form");
  form.className = "admin-coupon-form";

  const codeInput = document.createElement("input");
  codeInput.name = "code";
  codeInput.placeholder = "e.g. SAVE20";
  codeInput.required = true;
  codeInput.maxLength = 32;

  const discountInput = document.createElement("input");
  discountInput.name = "discount";
  discountInput.type = "number";
  discountInput.min = "1";
  discountInput.max = "100";
  discountInput.placeholder = "1–100";
  discountInput.required = true;

  const scopeSelect = document.createElement("select");
  scopeSelect.name = "entityType";
  for (const [value, text] of Object.entries(SCOPE_LABELS) as [Coupon["entityType"], string][]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    scopeSelect.appendChild(option);
  }

  const entityInput = document.createElement("input");
  entityInput.name = "entityId";
  entityInput.placeholder = "Optional entity ID (defaults to general)";

  const expiryInput = document.createElement("input");
  expiryInput.name = "expiresAt";
  expiryInput.type = "datetime-local";

  const activeInput = document.createElement("input");
  activeInput.name = "active";
  activeInput.type = "checkbox";
  activeInput.checked = true;

  const activeLabel = document.createElement("label");
  activeLabel.className = "admin-checkbox";
  activeLabel.append(activeInput, " Active");

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "Create Coupon";

  form.append(
    createField("Coupon Code", codeInput),
    createField("Discount (%)", discountInput),
    createField("Scope", scopeSelect),
    createField("Entity ID", entityInput),
    createField("Expires At", expiryInput),
    activeLabel,
    submit
  );

  const list = document.createElement("div");
  list.className = "admin-list";

  panel.append(heading, form, list);
  contentContainer.appendChild(panel);

  function renderCouponCard(raw: RawCoupon): HTMLElement {
    const coupon = normalizeCoupon(raw);
    const expired = isExpired(coupon.expiresAt);

    const card = document.createElement("div");
    card.className = "card";
    if (!coupon.active || expired) card.classList.add("is-muted");

    const header = document.createElement("div");
    header.className = "card-header";

    const title = document.createElement("h3");
    title.textContent = coupon.code;

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = expired ? "Expired" : coupon.active ? "Active" : "Inactive";

    header.append(title, badge);

    const meta = document.createElement("p");
    const scopeLabel = SCOPE_LABELS[coupon.entityType] ?? coupon.entityType;
    const entityPart =
      coupon.entityId && coupon.entityId !== "general" ? ` (${coupon.entityId})` : "";
    meta.textContent = `${coupon.discount}% off · ${scopeLabel}${entityPart} · Expires: ${formatExpiry(coupon.expiresAt)}`;

    const actions = document.createElement("div");
    actions.className = "card-actions";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.textContent = coupon.active ? "Deactivate" : "Activate";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.textContent = "Delete";

    const setBusy = (busy: boolean) => {
      toggle.disabled = busy;
      remove.disabled = busy;
    };

    toggle.addEventListener("click", async () => {
      setBusy(true);
      try {
        await updateCoupon(coupon.id, { active: !coupon.active });
        Notify(`Coupon ${coupon.active ? "deactivated" : "activated"}`, {
          type: "success",
          duration: 2500,
        });
        await render();
      } catch (error) {
        Notify(error instanceof Error ? error.message : "Failed to update coupon", {
          type: "error",
          duration: 4000,
        });
      } finally {
        setBusy(false);
      }
    });

    remove.addEventListener("click", async () => {
      if (!window.confirm(`Delete coupon "${coupon.code}"?`)) return;
      setBusy(true);
      try {
        await deleteCoupon(coupon.id);
        Notify("Coupon deleted", { type: "success", duration: 3000 });
        await render();
      } catch (error) {
        Notify(error instanceof Error ? error.message : "Failed to delete coupon", {
          type: "error",
          duration: 4000,
        });
      } finally {
        setBusy(false);
      }
    });

    actions.append(toggle, remove);
    card.append(header, meta, actions);
    return card;
  }

  async function render(): Promise<void> {
    const token = ++renderToken;
    list.textContent = "Loading...";

    try {
      const coupons = (await listCoupons()) as RawCoupon[];
      if (token !== renderToken) return;

      if (!coupons.length) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "No coupons found.";
        list.replaceChildren(empty);
        return;
      }

      const fragment = document.createDocumentFragment();
      for (const coupon of coupons) {
        fragment.appendChild(renderCouponCard(coupon));
      }
      list.replaceChildren(fragment);
    } catch (error) {
      if (token !== renderToken) return;
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "Failed to load coupons.";
      list.replaceChildren(empty);
      Notify(error instanceof Error ? error.message : "Failed to load coupons", {
        type: "error",
        duration: 4000,
      });
    }
  }

  form.addEventListener("submit", async (event: SubmitEvent) => {
    event.preventDefault();

    const code = codeInput.value.trim().toUpperCase();
    const discount = Number(discountInput.value);
    if (!code || !Number.isFinite(discount) || discount < 1 || discount > 100) {
      Notify("Enter a valid code and discount between 1 and 100.", {
        type: "error",
        duration: 3500,
      });
      return;
    }

    submit.disabled = true;
    try {
      const expiresAt = expiryInput.value ? new Date(expiryInput.value).toISOString() : undefined;

      await createCoupon({
        code,
        discount,
        expiresAt,
        active: activeInput.checked,
        entityId: entityInput.value.trim() || "general",
        entityType: scopeSelect.value as Coupon["entityType"],
      });

      form.reset();
      activeInput.checked = true;
      await render();
      Notify("Coupon created", { type: "success", duration: 3000 });
    } catch (error) {
      Notify(error instanceof Error ? error.message : "Failed to create coupon", {
        type: "error",
        duration: 4000,
      });
    } finally {
      submit.disabled = false;
    }
  });

  await render();
}