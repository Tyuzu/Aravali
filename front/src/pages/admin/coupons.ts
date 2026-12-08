import "../../../css/inistyles/adminpage.css";
import Notify from "../../components/ui/Notify.js";
import {
  createCoupon,
  deleteCoupon,
  listCoupons,
  updateCoupon,
  type Coupon,
} from "../../services/admin/couponManagement.js";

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

  const panel = document.createElement("div");
  panel.className = "admin-panel";
  panel.appendChild(
    Object.assign(document.createElement("h2"), { textContent: "Coupon Management" })
  );

  const form = document.createElement("form");
  form.className = "admin-coupon-form";

  const codeInput = document.createElement("input");
  codeInput.name = "code";
  codeInput.placeholder = "Coupon code";
  codeInput.required = true;

  const discountInput = document.createElement("input");
  discountInput.name = "discount";
  discountInput.type = "number";
  discountInput.min = "1";
  discountInput.max = "100";
  discountInput.placeholder = "Discount %";
  discountInput.required = true;

  const scopeSelect = document.createElement("select");
  scopeSelect.name = "entityType";
  for (const scope of [
    ["general", "General / all cart items"],
    ["product", "Products & flour"],
    ["merch", "Merchandise"],
    ["crop", "Crops & farms"],
  ] as const) {
    const option = document.createElement("option");
    option.value = scope[0];
    option.textContent = scope[1];
    scopeSelect.appendChild(option);
  }

  const entityInput = document.createElement("input");
  entityInput.name = "entityId";
  entityInput.placeholder = "Entity ID (optional; general for whole scope)";

  const expiryInput = document.createElement("input");
  expiryInput.name = "expiresAt";
  expiryInput.type = "datetime-local";

  const activeInput = document.createElement("input");
  activeInput.name = "active";
  activeInput.type = "checkbox";
  activeInput.checked = true;

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "Create Coupon";

  form.append(codeInput, discountInput, scopeSelect, entityInput, expiryInput);
  const activeLabel = document.createElement("label");
  activeLabel.append(activeInput, " Active");
  form.append(activeLabel, submit);

  const list = document.createElement("div");
  list.className = "admin-list";

  panel.append(form, list);
  contentContainer.appendChild(panel);

  async function render(): Promise<void> {
    list.textContent = "Loading...";
    try {
      const coupons = await listCoupons();
      list.replaceChildren();

      if (!coupons.length) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "No coupons found.";
        list.replaceChildren(empty);
        return;
      }

      coupons.forEach((coupon: Coupon) => {
        const card = document.createElement("div");
        card.className = "card";

        const title = document.createElement("h3");
        title.textContent = coupon.code;

        const details = document.createElement("p");
        details.textContent = `${coupon.discount}% · ${coupon.entityType} · ${coupon.entityId || "general"} · ${coupon.active ? "Active" : "Inactive"}`;

        const actions = document.createElement("div");
        actions.style.display = "flex";
        actions.style.gap = "8px";

        const toggle = document.createElement("button");
        toggle.textContent = coupon.active ? "Deactivate" : "Activate";
        toggle.type = "button";
        toggle.addEventListener("click", async () => {
          try {
            await updateCoupon(coupon.id || coupon.code, { active: !coupon.active });
            await render();
          } catch (error) {
            Notify(error instanceof Error ? error.message : "Failed to update coupon", {
              type: "error",
              duration: 4000,
            });
          }
        });

        const remove = document.createElement("button");
        remove.textContent = "Delete";
        remove.type = "button";
        remove.addEventListener("click", async () => {
          try {
            await deleteCoupon(coupon.id || coupon.code);
            await render();
            Notify("Coupon deleted", { type: "success", duration: 3000 });
          } catch (error) {
            Notify(error instanceof Error ? error.message : "Failed to delete coupon", {
              type: "error",
              duration: 4000,
            });
          }
        });

        actions.append(toggle, remove);
        card.append(title, details, actions);
        list.appendChild(card);
      });
    } catch (error) {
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
    submit.disabled = true;

    try {
      const expiresAt = expiryInput.value ? new Date(expiryInput.value).toISOString() : undefined;

      await createCoupon({
        code: codeInput.value,
        discount: Number(discountInput.value),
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
