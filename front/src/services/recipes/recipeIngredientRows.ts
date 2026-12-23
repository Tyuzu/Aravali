import { createElement } from "../../components/createElement.js";
import Button from "../../components/base/Button.js";
import { Ingredient, IngredientAlternative } from "./types/recipe.js";
import {
  getLinkedItem,
  openIngredientPickerModal,
  type LinkedItemType,
} from "./ingredientPickerModal.js";

export interface IngredientRowsController {
  element: HTMLElement;
  resetToDefault: () => void;
}

export function createIngredientRowsSection(
  initialIngredients?: Ingredient[]
): IngredientRowsController {
  const ingredientsGroup = createElement("div", { class: "form-group" });
  ingredientsGroup.appendChild(createElement("label", {}, ["Ingredients"]));

  const ingredientsList = createElement("div", { id: "ingredients-list" });
  ingredientsGroup.appendChild(ingredientsList);

  function addIngredientRow(
    name: string = "",
    quantity: number | string = "",
    unit: string = "",
    alternatives: IngredientAlternative[] = [],
    linkedItemId: string | null = null,
    linkedItemType: LinkedItemType | null = null
  ): void {
    const altStr = alternatives
      .map((a) => [a.name, a.itemId, a.type].join("|"))
      .join(",");

    const removeBtn = Button({
      title: "−",
      classes: "remove-btn",
      type: "button",
      attributes: { "aria-label": "Remove ingredient" },
      events: {
        click: (e: Event) => {
          e.preventDefault();
          row.remove();
        },
      },
    });

    const hiddenItemId = createElement("input", {
      type: "hidden",
      name: "ingredientItemId[]",
      value: linkedItemId || "",
    }) as HTMLInputElement;

    const hiddenItemType = createElement("input", {
      type: "hidden",
      name: "ingredientType[]",
      value: linkedItemType || "",
    }) as HTMLInputElement;

    const linkedLabel = createElement("span", { class: "linked-item" }, [
      linkedItemId
        ? `Linked${linkedItemType ? ` (${linkedItemType})` : ""}: ${linkedItemId}`
        : "Not linked",
    ]);

    const unlinkBtn = Button({
      title: "Unlink",
      type: "button",
      classes: "small-button secondary",
      attributes: { "aria-label": "Unlink item" },
      events: {
        click: (e: Event) => {
          e.preventDefault();
          hiddenItemId.value = "";
          hiddenItemType.value = "";
          linkedLabel.replaceChildren("Not linked");
        },
      },
    });

    const linkBtn = Button({
      title: "Link Item",
      type: "button",
      classes: "small-button",
      attributes: { "aria-label": "Link product or crop" },
      events: {
        click: async (e: Event) => {
          e.preventDefault();
          const currentType =
            hiddenItemType.value === "crop" || hiddenItemType.value === "product"
              ? hiddenItemType.value
              : null;

          await openIngredientPickerModal(currentType, (selection) => {
            hiddenItemId.value = selection.id;
            hiddenItemType.value = selection.type;
            linkedLabel.replaceChildren(selection.label);
          });
        },
      },
    }) as HTMLButtonElement;

    const row = createElement("div", { class: "ingredient-row hvflex" }, [
      createElement("input", {
        type: "text",
        name: "ingredientName[]",
        placeholder: "Name",
        value: name,
        required: true,
      }),
      createElement("input", {
        type: "number",
        name: "ingredientQuantity[]",
        placeholder: "Qty",
        step: "any",
        inputMode: "decimal",
        value: quantity !== "" ? String(quantity) : "",
        required: true,
      }),
      createElement("input", {
        type: "text",
        name: "ingredientUnit[]",
        placeholder: "Unit",
        value: unit,
        required: true,
      }),
      createElement("input", {
        type: "text",
        name: "ingredientAlternatives[]",
        placeholder: "Alternatives (name|itemId|type, ...)",
        value: altStr,
      }),
      hiddenItemId,
      hiddenItemType,
      linkedLabel,
      linkBtn,
      unlinkBtn,
      removeBtn,
    ]);

    ingredientsList.appendChild(row);
  }

  const resetToDefault = (): void => {
    ingredientsList.replaceChildren();
    addIngredientRow();
  };

  if (initialIngredients?.length) {
    initialIngredients.forEach((ing) => {
      const linked = getLinkedItem(ing);
      addIngredientRow(
        ing.name,
        ing.quantity,
        ing.unit,
        ing.alternatives || [],
        linked.id,
        linked.type
      );
    });
  } else {
    resetToDefault();
  }

  const addIngredientBtn = Button({
    title: "Add Ingredient",
    type: "button",
    events: {
      click: (e: Event) => {
        e.preventDefault();
        addIngredientRow();
      },
    },
  });

  ingredientsGroup.appendChild(addIngredientBtn);

  return {
    element: ingredientsGroup,
    resetToDefault,
  };
}