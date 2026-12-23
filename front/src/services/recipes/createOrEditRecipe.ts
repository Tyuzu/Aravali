import { createElement } from "../../components/createElement.js";
import Button from "../../components/base/Button.js";
import { createFormGroup } from "../../components/form/createFormGroupEnhanced.js";
import { navigate } from "../../routes/navigate.js";
import { saveRecipeRequest } from "./api.js";
import { Recipe } from "./types/recipe.js";
import Modal from "../../components/ui/Modal.js";
import type { ModalResult } from "../../components/ui/Modal.js";
import { createIngredientRowsSection } from "./recipeIngredientRows.js";

type FormMode = "create" | "edit";

export function createRecipe(container: HTMLElement): void {
  renderRecipeForm(container, "create", null);
}

export function editRecipe(container: HTMLElement, recipe: Recipe): void {
  renderRecipeForm(container, "edit", recipe);
}

function showStatusModal(
  title: string,
  message: string,
  actionLabel: string,
  onAction: () => void
): void {
  const modalHolder: { ref?: ModalResult<unknown> } = {};
  const modalRef = Modal({
    title,
    content: createElement("div", {}, [createElement("p", {}, [message])]),
    size: "small",
    actions: () =>
      Button({
        title: actionLabel,
        type: "button",
        events: {
          click: () => {
            try {
              modalHolder.ref?.close();
            } catch (_error) {
              // The modal may already be closed.
            }
            onAction();
          },
        },
      }),
  });
  modalHolder.ref = modalRef;
}

function renderRecipeForm(
  container: HTMLElement,
  mode: FormMode = "create",
  recipe: Recipe | null = null
): void {
  container.replaceChildren();

  const form = createElement("form", {
    class: "create-section",
    enctype: "multipart/form-data",
  }) as HTMLFormElement;

  const titleGroup = createFormGroup({
    label: "Recipe Title",
    type: "text",
    id: "title",
    value: recipe?.title || "",
    placeholder: "Enter recipe title",
    required: true,
  });

  const descriptionGroup = createFormGroup({
    label: "Description",
    type: "textarea",
    id: "description",
    value: recipe?.description || "",
    placeholder: "Short summary of the dish",
    required: true,
    additionalProps: { rows: 3 },
  });

  const cuisineGroup = createFormGroup({
    label: "Cuisine",
    type: "text",
    id: "cuisine",
    value: recipe?.cuisine || "",
    placeholder: "e.g. Italian, Indian, Mexican",
  });

  const dietaryGroup = createFormGroup({
    label: "Dietary / Allergen Info (comma-separated)",
    type: "text",
    id: "dietary",
    value: (recipe?.dietary || []).join(", "),
    placeholder: "e.g. Vegan, Gluten-Free, Nut-Free",
  });

  const cookTimeGroup = createFormGroup({
    label: "Cook Time",
    type: "text",
    id: "cookTime",
    value: recipe?.cookTime || "",
    placeholder: "e.g. 30 mins",
  });

  const servingsGroup = createFormGroup({
    label: "Servings",
    type: "number",
    id: "servings",
    value: recipe?.servings !== undefined ? String(recipe.servings) : "",
    placeholder: "e.g. 4",
    additionalProps: { min: 1, step: 1 },
  });

  const portionGroup = createFormGroup({
    label: "Portion Size / Servings Scaling",
    type: "text",
    id: "portionSize",
    value: recipe?.portionSize || "",
    placeholder: "e.g. 1 cup per person",
  });

  const seasonGroup = createFormGroup({
    label: "Season / Occasion",
    type: "text",
    id: "season",
    value: recipe?.season || "",
    placeholder: "e.g. Winter, Christmas",
  });

  const tagsGroup = createFormGroup({
    label: "Tags (comma-separated)",
    type: "text",
    id: "tags",
    value: (recipe?.tags || []).join(", "),
    placeholder: "e.g. spicy, vegan, south indian",
  });

  const difficultyGroup = createFormGroup({
    label: "Difficulty",
    type: "select",
    id: "difficulty",
    value: recipe?.difficulty || "",
    options: [
      { value: "", label: "Select difficulty" },
      { value: "Easy", label: "Easy" },
      { value: "Medium", label: "Medium" },
      { value: "Hard", label: "Hard" },
    ],
  });

  const ingredientsSection = createIngredientRowsSection(recipe?.ingredients);

  const initialStepsText = (recipe?.steps || [])
    .map((step) => (typeof step === "object" ? step.text : step))
    .join("\n");

  const stepsGroup = createFormGroup({
    label: "Steps",
    type: "textarea",
    id: "steps",
    value: initialStepsText,
    placeholder: "Each step on a new line",
    required: true,
    additionalProps: { rows: 6 },
  });

  const videoGroup = createFormGroup({
    label: "Video URL / Cooking Tutorial",
    type: "url",
    id: "videoUrl",
    value: recipe?.videoUrl || "",
    placeholder: "e.g. https://www.youtube.com/...",
  });

  const notesGroup = createFormGroup({
    label: "Recipe Notes / Tips",
    type: "textarea",
    id: "notes",
    value: recipe?.notes || "",
    placeholder: "Extra tips, variations, or notes",
    additionalProps: { rows: 3 },
  });

  const submitBtn = Button({
    title: mode === "edit" ? "Update Recipe" : "Create Recipe",
    type: "submit",
  });

  form.addEventListener("submit", async (e: SubmitEvent) => {
    e.preventDefault();

    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    const formData = new FormData(form);
    const submitBtnEl = submitBtn as HTMLButtonElement;
    const originalText = submitBtnEl.textContent || "";
    let saved = false;

    try {
      submitBtnEl.disabled = true;
      form.setAttribute("aria-busy", "true");
      submitBtnEl.textContent = "Saving...";

      const result = await saveRecipeRequest(formData, mode, recipe?.recipeid);
      saved = true;

      if (mode === "create") {
        form.reset();
        ingredientsSection.resetToDefault();
      }

      const targetId = result?.recipeid ?? recipe?.recipeid;
      showStatusModal("Recipe Saved", "Recipe saved successfully!", "OK", () => {
        if (targetId) {
          navigate(`/recipe/${targetId}`);
        } else {
          navigate("/recipes");
        }
      });
    } catch (err) {
      console.error("Upload failed:", err);
      showStatusModal(
        "Save Failed",
        "Failed to save recipe. Please try again.",
        "Close",
        () => {}
      );
    } finally {
      if (!saved) {
        submitBtnEl.disabled = false;
        form.removeAttribute("aria-busy");
        submitBtnEl.textContent = originalText;
      }
    }
  });

  form.append(
    titleGroup,
    descriptionGroup,
    cuisineGroup,
    dietaryGroup,
    cookTimeGroup,
    servingsGroup,
    portionGroup,
    seasonGroup,
    tagsGroup,
    difficultyGroup,
    ingredientsSection.element,
    stepsGroup,
    videoGroup,
    notesGroup,
    submitBtn
  );

  form.prepend(createElement("h2", {}, "Create Recipe"));
  container.appendChild(form);
}